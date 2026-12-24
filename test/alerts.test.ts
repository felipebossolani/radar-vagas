import { env } from 'cloudflare:workers';
import { beforeEach, describe, expect, it } from 'vitest';
import { checkAlerts } from '../src/alerts';

const NOW = '2026-12-20T12:00:00.000Z';
let mails: { to: string; subject: string; text: string }[];
let status: number;
const fetcher = (async (_url: string, init: RequestInit) => {
  mails.push(JSON.parse(init.body as string));
  return new Response('{}', { status });
}) as unknown as typeof fetch;

const check = (over = {}, llmOn = false) => checkAlerts({ DB: env.DB, RESEND_API_KEY: 'k', ALERT_EMAIL: 'dev@example.com', ...over }, llmOn, fetcher, NOW);
const crawledAt = (at: string) => env.DB.prepare('UPDATE boards SET last_crawled_at = ?').bind(at).run();

beforeEach(async () => {
  mails = [];
  status = 200;
  await env.DB.batch([
    ...['alerts', 'extractions', 'jobs', 'boards'].map((t) => env.DB.prepare(`DELETE FROM ${t}`)),
    env.DB.prepare("INSERT INTO boards (source, board, company, last_crawled_at) VALUES ('ashby', 'nubank', 'Nubank', '2026-12-20T06:00:00.000Z')"),
  ]);
});

describe('alerts', () => {
  it('Should_StaySilent_When_EveryBoardIsFresh', async () => {
    await check();
    expect(mails).toEqual([]);
  });

  it('Should_EmailOnceWhenItStartsAndOnceWhenItEnds_When_ABoardStopsBeingCrawled', async () => {
    await crawledAt('2026-12-19T18:00:00.000Z');
    await check();
    await check();
    expect(mails).toHaveLength(1);
    expect(mails[0].to).toBe('dev@example.com');
    expect(mails[0].text).toContain('Nubank');

    await crawledAt(NOW);
    await check();
    expect(mails).toHaveLength(2);
    expect(mails[1].subject).toContain('resolvido');
  });

  it('Should_TryAgainOnTheNextRun_When_TheEmailFails', async () => {
    await crawledAt('2026-12-19T18:00:00.000Z');
    status = 500;
    await expect(check()).rejects.toThrow('500');
    status = 200;
    await check();
    expect(mails).toHaveLength(2);
  });

  it('Should_Report_When_ExtractionStopsWithJobsWaiting', async () => {
    const insert = (id: string) =>
      env.DB.prepare("INSERT INTO jobs (id, source, board, external_id, company, title, url, description, version, first_seen_at, updated_at, brazil, tech) VALUES (?1, 'ashby', 'nubank', ?1, 'Nubank', 'Dev', 'https://x', 'd', '1', ?2, ?2, 1, 1)").bind(id, NOW);
    await env.DB.batch([insert('a'), insert('b'), env.DB.prepare("INSERT INTO extractions (job_id, version, extracted_at) VALUES ('a', '1', '2026-12-18T00:00:00.000Z')")]);
    await check({}, false);
    expect(mails).toEqual([]);
    await check({}, true);
    expect(mails[0].text).toContain('Extração');
  });
});
