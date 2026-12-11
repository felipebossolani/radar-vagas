import { boards, sources, type Board } from './boards';
import { closeJob, recordCrawl, storedVersions, upsertJob } from './db';
import { HttpError } from './http';
import type { SourceName } from './sources/types';

/** Two kinds of work: read a whole board, or fetch one posting whose list entry changed. */
export type CrawlMessage =
  | { kind: 'board'; source: SourceName; board: string }
  | { kind: 'job'; source: SourceName; board: string; externalId: string };

export interface CrawlEnv {
  DB: D1Database;
  CRAWL_QUEUE: Queue<CrawlMessage>;
}

const QUEUE_BATCH = 100; // Queues accepts at most 100 messages per sendBatch
const DB_BATCH = 50;

const log = (event: string, data: Record<string, unknown>) => console.log(JSON.stringify({ event, ...data }));

const findBoard = (source: SourceName, board: string) => boards.find((b) => b.source === source && b.board === board);

function chunks<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

/** Cron entry point: one message per board, so each board fails and retries on its own. */
export async function enqueueBoards(env: CrawlEnv) {
  await env.CRAWL_QUEUE.sendBatch(boards.map((b) => ({ body: { kind: 'board', source: b.source, board: b.board } })));
  log('crawl.scheduled', { boards: boards.length });
}

export async function crawlBoard(env: CrawlEnv, b: Board, fetcher: typeof fetch, now = new Date().toISOString()) {
  const source = sources[b.source];
  const [listings, stored] = await Promise.all([source.list(b.board, fetcher), storedVersions(env.DB, b)]);
  const openStored = [...stored.values()].filter((s) => !s.closed_at);

  // An empty board that used to have jobs is more likely an API hiccup than a hiring freeze: keep what we have.
  if (listings.length === 0 && openStored.length > 0) {
    await recordCrawl(env.DB, b, 'empty list, kept stored jobs', openStored.length, now).run();
    log('crawl.board.empty', { board: `${b.source}:${b.board}`, kept: openStored.length });
    return { listed: 0, changed: 0, closed: 0 };
  }

  const changed = listings.filter((l) => {
    const s = stored.get(l.externalId);
    return !s || s.version !== l.version || s.closed_at !== null;
  });

  if (source.detail) {
    for (const part of chunks(changed, QUEUE_BATCH)) {
      await env.CRAWL_QUEUE.sendBatch(
        part.map((l) => ({ body: { kind: 'job', source: b.source, board: b.board, externalId: l.externalId } })),
      );
    }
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

export async function crawlJob(env: CrawlEnv, b: Board, externalId: string, fetcher: typeof fetch, now = new Date().toISOString()) {
  const job = await sources[b.source].detail!(b.board, externalId, fetcher);
  if (job) await upsertJob(env.DB, b, job, now).run();
  else await closeJob(env.DB, b, externalId, now).run();
}

/** Exponential backoff with jitter: 30s, 60s, 120s... up to 15 min. */
export const retryDelay = (attempts: number) => Math.min(30 * 2 ** (attempts - 1), 900) * (1 + Math.random() * 0.3);

export async function handleBatch(batch: Pick<MessageBatch<CrawlMessage>, 'messages'>, env: CrawlEnv, fetcher: typeof fetch) {
  for (const msg of batch.messages) {
    const body = msg.body;
    const b = findBoard(body.source, body.board);
    if (!b) {
      // The board was removed from the config after the message was sent.
      log('crawl.unknown_board', { message: body });
      msg.ack();
      continue;
    }
    try {
      if (body.kind === 'board') await crawlBoard(env, b, fetcher);
      else await crawlJob(env, b, body.externalId, fetcher);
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
