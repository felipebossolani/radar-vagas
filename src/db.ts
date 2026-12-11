import type { Board } from './boards';
import type { Listing } from './sources/types';

export const jobId = (b: Pick<Board, 'source' | 'board'>, externalId: string) => `${b.source}:${b.board}:${externalId}`;

/** external_id -> version, for the open and closed jobs already stored for a board. */
export async function storedVersions(db: D1Database, b: Board) {
  const { results } = await db
    .prepare('SELECT external_id, version, closed_at FROM jobs WHERE source = ? AND board = ?')
    .bind(b.source, b.board)
    .all<{ external_id: string; version: string; closed_at: string | null }>();
  return new Map(results.map((r) => [r.external_id, r]));
}

export function upsertJob(db: D1Database, b: Board, job: Listing, now: string) {
  return db
    .prepare(
      `INSERT INTO jobs (id, source, board, external_id, company, title, department, location, workplace, url,
                         description, version, published_at, first_seen_at, updated_at, closed_at)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?14, NULL)
       ON CONFLICT (id) DO UPDATE SET
         company = excluded.company, title = excluded.title, department = excluded.department,
         location = excluded.location, workplace = excluded.workplace, url = excluded.url,
         description = excluded.description, version = excluded.version,
         published_at = excluded.published_at, updated_at = excluded.updated_at, closed_at = NULL`,
    )
    .bind(
      jobId(b, job.externalId),
      b.source,
      b.board,
      job.externalId,
      b.company,
      job.title,
      job.department ?? null,
      job.location ?? null,
      job.workplace ?? null,
      job.url,
      job.description ?? null,
      job.version,
      job.publishedAt ?? null,
      now,
    );
}

export function closeJob(db: D1Database, b: Board, externalId: string, now: string) {
  return db.prepare('UPDATE jobs SET closed_at = ? WHERE id = ? AND closed_at IS NULL').bind(now, jobId(b, externalId));
}

export function recordCrawl(db: D1Database, b: Board, status: string, openJobs: number, now: string) {
  return db
    .prepare(
      `INSERT INTO boards (source, board, company, last_crawled_at, last_status, open_jobs) VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT (source, board) DO UPDATE SET company = excluded.company, last_crawled_at = excluded.last_crawled_at,
         last_status = excluded.last_status, open_jobs = excluded.open_jobs`,
    )
    .bind(b.source, b.board, b.company, now, status, openJobs);
}
