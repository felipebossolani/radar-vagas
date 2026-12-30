import type { Board } from './boards';
import { isBrazil, isTech, titleSeniority } from './classify';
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
                         description, version, published_at, first_seen_at, updated_at, closed_at, brazil, tech, title_seniority)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?14, NULL, ?15, ?16, ?17)
       ON CONFLICT (id) DO UPDATE SET
         company = excluded.company, title = excluded.title, department = excluded.department,
         location = excluded.location, workplace = excluded.workplace, url = excluded.url,
         description = excluded.description, version = excluded.version,
         published_at = excluded.published_at, updated_at = excluded.updated_at, closed_at = NULL,
         brazil = excluded.brazil, tech = excluded.tech, title_seniority = excluded.title_seniority`,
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
      isBrazil(job.location) ? 1 : 0,
      isTech(job.title, job.department) ? 1 : 0,
      titleSeniority(job.title),
    );
}

export function closeJob(db: D1Database, b: Board, externalId: string, now: string) {
  return db.prepare('UPDATE jobs SET closed_at = ? WHERE id = ? AND closed_at IS NULL').bind(now, jobId(b, externalId));
}

/** Last crawl result of a board, for the stats endpoint and debugging. */
export function recordCrawl(db: D1Database, b: Board, status: string, openJobs: number, now: string) {
  return db
    .prepare('UPDATE boards SET last_crawled_at = ?, last_status = ?, open_jobs = ? WHERE source = ? AND board = ?')
    .bind(now, status, openJobs, b.source, b.board);
}
