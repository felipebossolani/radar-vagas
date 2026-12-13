import { ashby } from './sources/ashby';
import { greenhouse } from './sources/greenhouse';
import { lever } from './sources/lever';
import { recruitee } from './sources/recruitee';
import { workable } from './sources/workable';
import type { Source, SourceName } from './sources/types';

export const sources: Record<SourceName, Source> = { greenhouse, ashby, lever, workable, recruitee };

export interface Board {
  source: SourceName;
  board: string;
  company: string;
}

const isSource = (name: string): name is SourceName => Object.hasOwn(sources, name);

/**
 * Companies to crawl live in the `boards` table, so adding one needs no deploy.
 * A row whose source has no adapter is skipped rather than failing the whole run.
 */
export async function loadBoards(db: D1Database): Promise<Board[]> {
  const { results } = await db
    .prepare('SELECT source, board, company FROM boards WHERE enabled = 1 ORDER BY company')
    .all<{ source: string; board: string; company: string }>();
  return results.filter((b): b is Board => isSource(b.source));
}
