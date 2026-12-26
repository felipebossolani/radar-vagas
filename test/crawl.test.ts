import { env } from 'cloudflare:workers';
import { beforeEach, describe, expect, it } from 'vitest';
import type { Board } from '../src/boards';
import { crawlBoard, crawlJob, enqueueBoards, handleBatch, MAX_DETAILS_PER_CRAWL, type CrawlEnv } from '../src/crawl';
import { ashbyJob, ashbyList, fakeFetch, fakeMessage, fakeQueue, ghJob, greenhouseJob, greenhouseList } from './fakes';

const nubank: Board = { source: 'ashby', board: 'nubank', company: 'Nubank' };
const vtex: Board = { source: 'greenhouse', board: 'vtex', company: 'VTEX' };

let queue: ReturnType<typeof fakeQueue>;
let crawlEnv: CrawlEnv;

const openJobs = async () =>
  (await env.DB.prepare('SELECT external_id, title, description, closed_at FROM jobs ORDER BY external_id').all()).results;

beforeEach(async () => {
  await env.DB.batch([
    env.DB.prepare('DELETE FROM extractions'),
    env.DB.prepare('DELETE FROM jobs'),
    env.DB.prepare('DELETE FROM boards'),
    env.DB.prepare(
      "INSERT INTO boards (source, board, company) VALUES ('ashby', 'nubank', 'Nubank'), ('greenhouse', 'vtex', 'VTEX')",
    ),
  ]);
  queue = fakeQueue();
  crawlEnv = { DB: env.DB, CRAWL_QUEUE: queue };
});

describe('scheduled crawl', () => {
  it('Should_EnqueueOneMessagePerEnabledBoard_When_CronFires', async () => {
    await env.DB.prepare(
      "INSERT INTO boards (source, board, company, enabled) VALUES ('lever', 'paused', 'Paused', 0), ('smartrecruiters', 'x', 'No adapter', 1)",
    ).run();

    await enqueueBoards(crawlEnv);

    expect(queue.sent).toEqual([
      { kind: 'board', source: 'ashby', board: 'nubank' },
      { kind: 'board', source: 'greenhouse', board: 'vtex' },
    ]);
  });
});

describe('board with full postings (Ashby)', () => {
  it('Should_StoreEveryJobWithDescription_When_BoardIsCrawledTheFirstTime', async () => {
    const fetcher = fakeFetch({ [ashbyList('nubank')]: { jobs: [ashbyJob('a1', 'Backend Engineer'), ashbyJob('a2', 'Data Scientist')] } });

    const result = await crawlBoard(crawlEnv, nubank, fetcher);

    expect(result).toEqual({ listed: 2, changed: 2, closed: 0 });
    const jobs = await openJobs();
    expect(jobs.map((j) => j.title)).toEqual(['Backend Engineer', 'Data Scientist']);
    expect(jobs[0].description).toBe('Description of Backend Engineer');
    expect(queue.sent).toHaveLength(0);
  });

  it('Should_WriteOnlyChangedJobs_When_BoardIsCrawledAgain', async () => {
    const first = fakeFetch({ [ashbyList('nubank')]: { jobs: [ashbyJob('a1', 'Backend Engineer'), ashbyJob('a2', 'Data Scientist')] } });
    await crawlBoard(crawlEnv, nubank, first);

    const second = fakeFetch({
      [ashbyList('nubank')]: { jobs: [ashbyJob('a1', 'Backend Engineer'), ashbyJob('a2', 'Senior Data Scientist')] },
    });
    const result = await crawlBoard(crawlEnv, nubank, second);

    expect(result.changed).toBe(1);
    expect((await openJobs()).map((j) => j.title)).toContain('Senior Data Scientist');
  });

  it('Should_CloseJobs_When_TheyDisappearFromTheBoard', async () => {
    await crawlBoard(crawlEnv, nubank, fakeFetch({ [ashbyList('nubank')]: { jobs: [ashbyJob('a1', 'A'), ashbyJob('a2', 'B')] } }));

    const result = await crawlBoard(crawlEnv, nubank, fakeFetch({ [ashbyList('nubank')]: { jobs: [ashbyJob('a1', 'A')] } }));

    expect(result.closed).toBe(1);
    const jobs = await openJobs();
    expect(jobs.find((j) => j.external_id === 'a2')?.closed_at).not.toBeNull();
    expect(jobs.find((j) => j.external_id === 'a1')?.closed_at).toBeNull();
  });

  it('Should_KeepStoredJobs_When_BoardSuddenlyComesBackEmpty', async () => {
    await crawlBoard(crawlEnv, nubank, fakeFetch({ [ashbyList('nubank')]: { jobs: [ashbyJob('a1', 'A')] } }));

    const result = await crawlBoard(crawlEnv, nubank, fakeFetch({ [ashbyList('nubank')]: { jobs: [] } }));

    expect(result.closed).toBe(0);
    expect((await openJobs())[0].closed_at).toBeNull();
  });

  it('Should_CloseJobs_When_BoardStaysEmptyForADay', async () => {
    const empty = () => fakeFetch({ [ashbyList('nubank')]: { jobs: [] } });
    await crawlBoard(crawlEnv, nubank, fakeFetch({ [ashbyList('nubank')]: { jobs: [ashbyJob('a1', 'A')] } }), '2026-12-01T00:00:00.000Z');

    expect((await crawlBoard(crawlEnv, nubank, empty(), '2026-12-01T06:00:00.000Z')).closed).toBe(0);
    expect((await crawlBoard(crawlEnv, nubank, empty(), '2026-12-02T00:00:00.000Z')).closed).toBe(0);
    expect((await crawlBoard(crawlEnv, nubank, empty(), '2026-12-02T06:00:00.000Z')).closed).toBe(1);
  });
});

describe('board with a light list (Greenhouse)', () => {
  it('Should_EnqueueOnlyNewOrUpdatedJobs_When_ListChanges', async () => {
    await crawlBoard(crawlEnv, vtex, fakeFetch({ [greenhouseList('vtex')]: { jobs: [ghJob(1, 'A'), ghJob(2, 'B')] } }));
    await crawlJob(crawlEnv, vtex, '1', '2026-12-01T10:00:00Z', fakeFetch({ [greenhouseJob('vtex', 1)]: ghJob(1, 'A') }));
    await crawlJob(crawlEnv, vtex, '2', '2026-12-01T10:00:00Z', fakeFetch({ [greenhouseJob('vtex', 2)]: ghJob(2, 'B') }));
    queue.sent.length = 0;

    await crawlBoard(
      crawlEnv,
      vtex,
      fakeFetch({ [greenhouseList('vtex')]: { jobs: [ghJob(1, 'A'), ghJob(2, 'B', '2026-12-05T10:00:00Z'), ghJob(3, 'C')] } }),
    );

    expect(queue.sent).toEqual([{ kind: 'jobs', source: 'greenhouse', board: 'vtex', externalIds: ['2', '3'], versions: ['2026-12-05T10:00:00Z', '2026-12-01T10:00:00Z'] }]);
  });

  it('Should_GroupPostingsAndCapTheRun_When_BoardIsNew', async () => {
    const jobs = Array.from({ length: MAX_DETAILS_PER_CRAWL + 10 }, (_, i) => ghJob(i + 1, `Job ${i + 1}`));

    await crawlBoard(crawlEnv, vtex, fakeFetch({ [greenhouseList('vtex')]: { jobs } }));

    const ids = queue.sent.flatMap((m) => (m.kind === 'jobs' ? m.externalIds : []));
    expect(ids).toHaveLength(MAX_DETAILS_PER_CRAWL);
    expect(queue.sent.length).toBeLessThan(ids.length);
  });

  it('Should_StorePlainTextDescription_When_JobDetailIsFetched', async () => {
    const content = '&lt;p&gt;&lt;strong&gt;About&lt;/strong&gt; the role&lt;/p&gt;&lt;ul&gt;&lt;li&gt;TypeScript &amp;amp; Go&lt;/li&gt;&lt;/ul&gt;';
    await crawlJob(crawlEnv, vtex, '7', '2026-12-01T10:00:00Z', fakeFetch({ [greenhouseJob('vtex', 7)]: { ...ghJob(7, 'Engineer'), content } }));

    expect((await openJobs())[0].description).toBe('About the role\nTypeScript & Go');
  });

  it('Should_StorePublishedDateInUtc_When_SourceUsesAnotherTimezone', async () => {
    const job = { ...ghJob(8, 'Engineer'), first_published: '2026-12-10T09:51:33-05:00' };
    await crawlJob(crawlEnv, vtex, '8', '2026-12-01T10:00:00Z', fakeFetch({ [greenhouseJob('vtex', 8)]: job }));

    const row = await env.DB.prepare('SELECT published_at FROM jobs').first<{ published_at: string }>();
    expect(row?.published_at).toBe('2026-12-10T14:51:33.000Z');
  });

  it('Should_CloseJob_When_DetailReturns404', async () => {
    await crawlJob(crawlEnv, vtex, '9', '2026-12-01T10:00:00Z', fakeFetch({ [greenhouseJob('vtex', 9)]: ghJob(9, 'Engineer') }));

    await crawlJob(crawlEnv, vtex, '9', '2026-12-01T10:00:00Z', fakeFetch({}));

    expect((await openJobs())[0].closed_at).not.toBeNull();
  });
});

describe('source that costs a page per job (InHire)', () => {
  const dock: Board = { source: 'inhire', board: 'dock', company: 'Dock' };
  const api = 'https://api.inhire.app/job-posts/public/pages';
  const job = (jobId: string, displayName: string, location = 'Barueri, SP, BR') => ({ jobId, displayName, location, workplaceType: 'Hybrid' });
  const page = { jobsPage: [job('i1', 'Data Engineer'), job('i2', 'Analista Contábil'), job('i3', 'Data Engineer', 'Bogotá, CO')] };

  it('Should_FetchOnlyTechJobsInBrazil_And_OnlyOnce', async () => {
    const first = await crawlBoard(crawlEnv, dock, fakeFetch({ [api]: page }));
    expect(first).toEqual({ listed: 1, changed: 1, closed: 0 });
    const [msg] = queue.sent;
    if (msg.kind !== 'jobs') throw new Error('expected a jobs message');
    expect(msg.externalIds).toEqual(['i1']);

    await crawlJob(crawlEnv, dock, 'i1', msg.versions[0], fakeFetch({ [`${api}/i1`]: { ...job('i1', 'Data Engineer'), location: 'Barueri' } }));
    expect((await crawlBoard(crawlEnv, dock, fakeFetch({ [api]: page }))).changed).toBe(0);
  });
});

describe('queue consumer', () => {
  it('Should_RetryWithBackoff_When_SourceFailsWith5xx', async () => {
    const { msg, state } = fakeMessage({ kind: 'board', source: 'ashby', board: 'nubank' }, 3);
    const fetcher = fakeFetch({ [ashbyList('nubank')]: new Response('down', { status: 503 }) });

    await handleBatch({ messages: [msg] }, crawlEnv, fetcher);

    expect(state.acked).toBe(false);
    expect(state.retriedWith).toBeGreaterThanOrEqual(120);
  });

  it('Should_AckWithoutRetry_When_SourceFailsWith4xx', async () => {
    const { msg, state } = fakeMessage({ kind: 'board', source: 'ashby', board: 'nubank' });
    const fetcher = fakeFetch({ [ashbyList('nubank')]: new Response('forbidden', { status: 403 }) });

    await handleBatch({ messages: [msg] }, crawlEnv, fetcher);

    expect(state).toEqual({ acked: true, retriedWith: undefined });
  });

  it('Should_FetchEveryPostingInTheMessage_When_JobsMessageArrives', async () => {
    const { msg, state } = fakeMessage({ kind: 'jobs', source: 'greenhouse', board: 'vtex', externalIds: ['1', '2'], versions: ['v1', 'v2'] });
    const fetcher = fakeFetch({ [greenhouseJob('vtex', 1)]: ghJob(1, 'A'), [greenhouseJob('vtex', 2)]: ghJob(2, 'B') });

    await handleBatch({ messages: [msg] }, crawlEnv, fetcher);

    expect(state.acked).toBe(true);
    expect((await openJobs()).map((j) => j.title)).toEqual(['A', 'B']);
  });

  it('Should_AckAndSkip_When_BoardIsNoLongerConfigured', async () => {
    const { msg, state } = fakeMessage({ kind: 'board', source: 'ashby', board: 'gone' });

    await handleBatch({ messages: [msg] }, crawlEnv, fakeFetch({}));

    expect(state.acked).toBe(true);
  });
});
