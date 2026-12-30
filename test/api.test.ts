import { env, exports } from 'cloudflare:workers';
import { beforeAll, describe, expect, it } from 'vitest';
import type { Board } from '../src/boards';
import { upsertJob } from '../src/db';

const nubank: Board = { source: 'ashby', board: 'nubank', company: 'Nubank' };
const vtex: Board = { source: 'greenhouse', board: 'vtex', company: 'VTEX' };

const get = (path: string) => exports.default.fetch(new Request(`https://radar.test${path}`));

beforeAll(async () => {
  const now = '2026-12-10T00:00:00Z';
  await env.DB.batch([
    upsertJob(env.DB, nubank, { externalId: 'n1', title: 'Backend Engineer', url: 'https://x/n1', workplace: 'hybrid', publishedAt: '2026-12-03', version: '1', description: 'Go e Kotlin' }, now),
    upsertJob(env.DB, nubank, { externalId: 'n2', title: '100% Remote Data Engineer', url: 'https://x/n2', workplace: 'remote', publishedAt: '2026-12-02', version: '1' }, now),
    upsertJob(env.DB, vtex, { externalId: 'v1', title: 'Frontend Engineer', url: 'https://x/v1', location: 'London', publishedAt: '2026-12-01', version: '1' }, now),
    upsertJob(env.DB, vtex, { externalId: 'v2', title: 'Account Executive', url: 'https://x/v2', location: 'São Paulo', publishedAt: '2026-11-30', version: '1' }, now),
    env.DB.prepare("INSERT INTO jobs (id, source, board, external_id, company, title, url, version, first_seen_at, updated_at, closed_at) VALUES ('ashby:nubank:old', 'ashby', 'nubank', 'old', 'Nubank', 'Closed Engineer', 'https://x/old', '1', ?1, ?1, ?1)").bind(now),
  ]);
});

describe('GET /api/jobs', () => {
  it('Should_ListOnlyOpenJobsNewestFirst', async () => {
    const res = await get('/api/jobs');
    const body = await res.json<{ jobs: { title: string }[]; next_offset: number | null }>();

    expect(res.status).toBe(200);
    expect(body.jobs.map((j) => j.title)).toEqual(['Backend Engineer', '100% Remote Data Engineer', 'Frontend Engineer', 'Account Executive']);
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

  it('Should_ListOnlyTechJobsInBrazil_When_BothFiltersAreOn', async () => {
    const body = await (await get('/api/jobs?brazil=1&tech=1')).json<{ jobs: { title: string }[] }>();
    expect(body.jobs.map((j) => j.title)).toEqual([]);

    const brazil = await (await get('/api/jobs?brazil=1')).json<{ jobs: { title: string }[] }>();
    expect(brazil.jobs.map((j) => j.title)).toEqual(['Account Executive']);

    const tech = await (await get('/api/jobs?tech=1')).json<{ jobs: { title: string }[] }>();
    expect(tech.jobs.map((j) => j.title)).toEqual(['Backend Engineer', '100% Remote Data Engineer', 'Frontend Engineer']);
  });

  it('Should_ReturnNextOffset_When_ThereAreMoreJobs', async () => {
    const body = await (await get('/api/jobs?limit=2')).json<{ jobs: unknown[]; next_offset: number | null }>();
    expect(body.jobs).toHaveLength(2);
    expect(body.next_offset).toBe(2);
  });

  it('Should_Return400_When_ParametersAreInvalid', async () => {
    const res = await get(`/api/jobs?limit=500&q=${'x'.repeat(101)}`);
    const body = await res.json<{ errors: string[] }>();

    expect(res.status).toBe(400);
    expect(body.errors).toHaveLength(2);
  });
});

describe('jobs read by the LLM', () => {
  beforeAll(async () => {
    const add = (id: string, area: string, workplace: string | null, stack: string) =>
      env.DB.prepare("INSERT INTO extractions (job_id, version, area, seniority, workplace, stack, extracted_at) VALUES (?, '1', ?, 'senior', ?, ?, '2026-12-10')").bind(id, area, workplace, stack);
    await env.DB.batch([add('ashby:nubank:n1', 'not_tech', 'remote', '["Kotlin","Go","AWS"]'), add('greenhouse:vtex:v1', 'not_tech', 'remote', '["Office"]')]);
  });
  const titles = async (qs: string) => (await (await get(`/api/jobs?${qs}`)).json<{ jobs: { title: string }[] }>()).jobs.map((j) => j.title);

  it('Should_FindJobByTechnology', async () => {
    expect(await titles('q=kotlin&tech=1')).toEqual(['Backend Engineer']);
  });

  it('Should_HideNonTechJob_Only_When_ItNamesFewTechnologies', async () => {
    const tech = await titles('tech=1');
    expect(tech).not.toContain('Frontend Engineer');
    expect(tech).toContain('Backend Engineer');
  });

  it('Should_PreferTheSourceWorkplace_Over_TheLlm', async () => {
    expect(await titles('workplace=remote')).toEqual(['100% Remote Data Engineer', 'Frontend Engineer']);
  });

  it('Should_FilterBySeniorityAndReturnStackAsList', async () => {
    const body = await (await get('/api/jobs?seniority=senior&company=Nubank')).json<{ jobs: { stack: string[] }[] }>();
    expect(body.jobs.map((j) => j.stack)).toEqual([['Kotlin', 'Go', 'AWS']]);
    expect((await get('/api/jobs?seniority=wizard')).status).toBe(400);
  });

  it('Should_ListJobsWithoutSeniority_When_FilteringByUnknown', async () => {
    const all = await titles('limit=50');
    const senior = await titles('seniority=senior&limit=50');
    const unread = await titles('seniority=unknown&limit=50');
    expect(unread.length).toBeGreaterThan(0);
    expect([...senior, ...unread].sort()).toEqual([...all].sort());

    await env.DB.prepare("UPDATE extractions SET seniority = 'unknown' WHERE job_id = 'ashby:nubank:n1'").run();
    expect(await titles('seniority=unknown&limit=50')).toContain('Backend Engineer');
  });
});

describe('level read from the title', () => {
  it('Should_PreferTheTitle_Over_TheLlm', async () => {
    const now = '2026-12-10T00:00:00Z';
    const add = (id: string) => upsertJob(env.DB, { ...vtex, company: 'Levels' }, { externalId: id, title: id === 'untitled' ? 'Backend Engineer untitled' : `Senior Engineer ${id}`, url: 'https://x', version: '1' }, now);
    const read = (id: string, level: string) =>
      env.DB.prepare("INSERT INTO extractions (job_id, version, area, seniority, stack) VALUES (?, '1', 'backend', ?, '[]')").bind(`greenhouse:vtex:${id}`, level);
    await env.DB.batch([add('unread'), add('missed'), add('wrong'), add('untitled'), read('missed', 'unknown'), read('wrong', 'junior'), read('untitled', 'staff')]);

    const jobs = async (qs: string) => (await (await get(`/api/jobs?company=Levels${qs}`)).json<{ jobs: { title: string; seniority: string }[] }>()).jobs;
    expect(Object.fromEntries((await jobs('')).map((j) => [j.title.split(' ')[2], j.seniority]))).toEqual({ unread: 'senior', missed: 'senior', wrong: 'senior', untitled: 'staff' });
    expect(await jobs('&seniority=senior')).toHaveLength(3);
    expect(await jobs('&seniority=junior')).toEqual([]);
    expect(await jobs('&seniority=unknown')).toEqual([]);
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
