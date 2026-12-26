import { loadBoards, sources, type Board } from './boards';
import { isBrazil, isTech } from './classify';
import { closeJob, recordCrawl, storedVersions, upsertJob } from './db';
import { extractNext } from './extract';
import { HttpError } from './http';
import { llmFrom, type LlmEnv } from './llm';
import type { SourceName } from './sources/types';

/** Read a whole board, fetch the postings whose list entries changed, or send the next postings to the LLM. */
export type CrawlMessage =
  | { kind: 'board'; source: SourceName; board: string }
  | { kind: 'jobs'; source: SourceName; board: string; externalIds: string[]; versions: string[] }
  | { kind: 'extract'; callsLeft: number };

export interface CrawlEnv extends LlmEnv {
  LLM_CALLS_PER_RUN?: string;
  DB: D1Database;
  CRAWL_QUEUE: Queue<CrawlMessage>;
}

const QUEUE_BATCH = 100; // Queues accepts at most 100 messages per sendBatch
const DB_BATCH = 50;
const EMPTY_SINCE = 'empty since ';
const EMPTY_GRACE_MS = 24 * 3_600_000;
// The free plan allows 10k queue operations a day (3 per message) and 50 fetches per invocation.
// Grouping postings keeps both in check: 10 messages per batch x 4 postings = 40 fetches.
export const JOBS_PER_MESSAGE = 4;
// A new company can list hundreds of jobs. The rest are picked up by the next runs, as they are still unstored.
export const MAX_DETAILS_PER_CRAWL = 200;

const log = (event: string, data: Record<string, unknown>) => console.log(JSON.stringify({ event, ...data }));

function chunks<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

/** Cron entry point: one message per board, so each board fails and retries on its own. */
export async function enqueueBoards(env: CrawlEnv) {
  const boards = await loadBoards(env.DB);
  for (const part of chunks(boards, QUEUE_BATCH)) {
    await env.CRAWL_QUEUE.sendBatch(part.map((b) => ({ body: { kind: 'board', source: b.source, board: b.board } })));
  }
  log('crawl.scheduled', { boards: boards.length });
}

/**
 * Extraction runs as a chain: each message makes one LLM request and sends the next message. So requests
 * never overlap, two consumers never pick the same postings, and the run stops at a fixed budget.
 * The delay lets the crawl of this same run store the new postings first.
 */
export async function enqueueExtraction(env: CrawlEnv) {
  const callsLeft = Number(env.LLM_CALLS_PER_RUN ?? 0);
  if (llmFrom(env) && callsLeft > 0) await env.CRAWL_QUEUE.send({ kind: 'extract', callsLeft }, { delaySeconds: 600 });
}

async function runExtraction(env: CrawlEnv, callsLeft: number, fetcher: typeof fetch) {
  const llm = llmFrom(env);
  if (!llm) return;
  const done = await extractNext(env.DB, llm, fetcher);
  if (done && callsLeft > 1) await env.CRAWL_QUEUE.send({ kind: 'extract', callsLeft: callsLeft - 1 }, { delaySeconds: 10 });
}

export async function crawlBoard(env: CrawlEnv, b: Board, fetcher: typeof fetch, now = new Date().toISOString()) {
  const source = sources[b.source];
  const [all, stored] = await Promise.all([source.list(b.board, fetcher), storedVersions(env.DB, b)]);
  const openStored = [...stored.values()].filter((s) => !s.closed_at);

  // An empty board that used to have jobs is more likely an API hiccup than a hiring freeze: keep what we have.
  // After a day of empty answers, believe it and close the jobs.
  if (all.length === 0 && openStored.length > 0) {
    const row = await env.DB.prepare('SELECT last_status FROM boards WHERE source = ? AND board = ?').bind(b.source, b.board).first<{ last_status: string | null }>();
    const since = row?.last_status?.startsWith(EMPTY_SINCE) ? row.last_status.slice(EMPTY_SINCE.length) : now;
    if (Date.parse(now) - Date.parse(since) < EMPTY_GRACE_MS) {
      await recordCrawl(env.DB, b, EMPTY_SINCE + since, openStored.length, now).run();
      log('crawl.board.empty', { board: `${b.source}:${b.board}`, kept: openStored.length, since });
      return { listed: 0, changed: 0, closed: 0 };
    }
  }

  const listings = source.techInBrazilOnly ? all.filter((l) => isTech(l.title, l.department) && isBrazil(l.location)) : all;
  const changed = listings.filter((l) => {
    const s = stored.get(l.externalId);
    return !s || s.version !== l.version || s.closed_at !== null;
  });

  if (source.detail) {
    const messages = chunks(changed.slice(0, MAX_DETAILS_PER_CRAWL), source.jobsPerMessage ?? JOBS_PER_MESSAGE).map((part) => ({
      body: { kind: 'jobs', source: b.source, board: b.board, externalIds: part.map((l) => l.externalId), versions: part.map((l) => l.version) } as const,
    }));
    for (const part of chunks(messages, QUEUE_BATCH)) await env.CRAWL_QUEUE.sendBatch(part);
  } else {
    for (const part of chunks(changed, DB_BATCH)) await env.DB.batch(part.map((l) => upsertJob(env.DB, b, l, now)));
  }

  const listed = new Set(listings.map((l) => l.externalId));
  const gone = openStored.filter((s) => !listed.has(s.external_id));
  for (const part of chunks(gone, DB_BATCH)) await env.DB.batch(part.map((s) => closeJob(env.DB, b, s.external_id, now)));

  await recordCrawl(env.DB, b, 'ok', listings.length, now).run();
  log('crawl.board', { board: `${b.source}:${b.board}`, listed: listings.length, changed: changed.length, closed: gone.length });
  return { listed: listings.length, changed: changed.length, closed: gone.length };
}

/** Stores the version seen in the list, because that is what the next crawl compares with. */
export async function crawlJob(env: CrawlEnv, b: Board, externalId: string, version: string, fetcher: typeof fetch, now = new Date().toISOString()) {
  const job = await sources[b.source].detail!(b.board, externalId, fetcher);
  if (job) await upsertJob(env.DB, b, { ...job, version }, now).run();
  else await closeJob(env.DB, b, externalId, now).run();
}

/** Exponential backoff with jitter: 30s, 60s, 120s... up to 15 min. */
export const retryDelay = (attempts: number) => Math.min(30 * 2 ** (attempts - 1), 900) * (1 + Math.random() * 0.3);

export async function handleBatch(batch: Pick<MessageBatch<CrawlMessage>, 'messages'>, env: CrawlEnv, fetcher: typeof fetch) {
  const boards = await loadBoards(env.DB);
  for (const msg of batch.messages) {
    const body = msg.body;
    const b = body.kind === 'extract' ? undefined : boards.find((x) => x.source === body.source && x.board === body.board);
    if (!b && body.kind !== 'extract') {
      // The board was disabled or removed after the message was sent.
      log('crawl.unknown_board', { message: body });
      msg.ack();
      continue;
    }
    try {
      if (body.kind === 'extract') await runExtraction(env, body.callsLeft, fetcher);
      else if (body.kind === 'board') await crawlBoard(env, b!, fetcher);
      // Upserts are idempotent, so a retry may safely fetch the postings that already succeeded.
      else for (const [i, id] of body.externalIds.entries()) await crawlJob(env, b!, id, body.versions[i], fetcher);
      msg.ack();
    } catch (err) {
      const retryable = !(err instanceof HttpError) || err.retryable;
      log('crawl.error', { message: body, attempts: msg.attempts, retryable, error: String(err) });
      // A 4xx will not fix itself; anything else gets another try. After max_retries, the message goes to the DLQ.
      if (retryable) msg.retry({ delaySeconds: Math.round(retryDelay(msg.attempts)) });
      else msg.ack();
    }
  }
}
