import { env, exports } from 'cloudflare:workers';
import { beforeAll, describe, expect, it } from 'vitest';
import { boards } from '../src/boards';
import { upsertJob } from '../src/db';

const nubank = boards.find((b) => b.board === 'nubank')!;
const vtex = boards.find((b) => b.board === 'vtex')!;

const get = (path: string) => exports.default.fetch(new Request(`https://radar.test${path}`));

beforeAll(async () => {
  const now = '2026-12-10T00:00:00Z';
  await env.DB.batch([
    upsertJob(env.DB, nubank, { externalId: 'n1', title: 'Backend Engineer', url: 'https://x/n1', workplace: 'hybrid', publishedAt: '2026-12-03', version: '1', description: 'Go e Kotlin' }, now),
    upsertJob(env.DB, nubank, { externalId: 'n2', title: '100% Remote Data Engineer', url: 'https://x/n2', workplace: 'remote', publishedAt: '2026-12-02', version: '1' }, now),
    upsertJob(env.DB, vtex, { externalId: 'v1', title: 'Frontend Engineer', url: 'https://x/v1', publishedAt: '2026-12-01', version: '1' }, now),
    env.DB.prepare("INSERT INTO jobs (id, source, board, external_id, company, title, url, version, first_seen_at, updated_at, closed_at) VALUES ('ashby:nubank:old', 'ashby', 'nubank', 'old', 'Nubank', 'Closed Engineer', 'https://x/old', '1', ?1, ?1, ?1)").bind(now),
  ]);
});

describe('GET /api/jobs', () => {
  it('Should_ListOnlyOpenJobsNewestFirst', async () => {
    const res = await get('/api/jobs');
    const body = await res.json<{ jobs: { title: string }[]; next_offset: number | null }>();

    expect(res.status).toBe(200);
    expect(body.jobs.map((j) => j.title)).toEqual(['Backend Engineer', '100% Remote Data Engineer', 'Frontend Engineer']);
    expect(body.next_offset).toBeNull();
    expect(res.headers.get('cache-control')).toContain('max-age');
  });

  it('Should_MatchTitleLiterally_When_QueryHasWildcards', async () => {
    const body = await (await get(`/api/jobs?q=${encodeURIComponent('100%')}`)).json<{ jobs: { title: string }[] }>();
    expect(body.jobs.map((j) => j.title)).toEqual(['100% Remote Data Engineer']);
  });

  it('Should_FilterByCompanyAndWorkplace', async () => {
    const body = await (await get('/api/jobs?company=Nubank&workplace=hybrid')).json<{ jobs: { title: string }[] }>();
    expect(body.jobs.map((j) => j.title)).toEqual(['Backend Engineer']);
  });

  it('Should_ReturnNextOffset_When_ThereAreMoreJobs', async () => {
    const body = await (await get('/api/jobs?limit=2')).json<{ jobs: unknown[]; next_offset: number | null }>();
    expect(body.jobs).toHaveLength(2);
    expect(body.next_offset).toBe(2);
  });

  it('Should_Return400_When_ParametersAreInvalid', async () => {
    const res = await get('/api/jobs?limit=500&company=Acme');
    const body = await res.json<{ errors: string[] }>();

    expect(res.status).toBe(400);
    expect(body.errors).toHaveLength(2);
  });
});

describe('GET /api/jobs/:id', () => {
  it('Should_ReturnJobWithDescription', async () => {
    const body = await (await get('/api/jobs/ashby:nubank:n1')).json<{ description: string }>();
    expect(body.description).toBe('Go e Kotlin');
  });

  it('Should_Return404_When_JobDoesNotExist', async () => {
    expect((await get('/api/jobs/nope')).status).toBe(404);
  });
});
