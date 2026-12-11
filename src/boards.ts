import { ashby } from './sources/ashby';
import { greenhouse } from './sources/greenhouse';
import type { Source, SourceName } from './sources/types';

export const sources: Record<SourceName, Source> = { greenhouse, ashby };

export interface Board {
  source: SourceName;
  board: string;
  company: string;
}

/**
 * Companies crawled. Only public job board APIs, made to be read by other sites.
 * To add one, check that https://boards-api.greenhouse.io/v1/boards/<slug>/jobs
 * or https://api.ashbyhq.com/posting-api/job-board/<slug> answers with jobs.
 */
export const boards: Board[] = [
  { source: 'ashby', board: 'nubank', company: 'Nubank' },
  { source: 'greenhouse', board: 'stone', company: 'Stone' },
  { source: 'greenhouse', board: 'quintoandar', company: 'QuintoAndar' },
  { source: 'greenhouse', board: 'vtex', company: 'VTEX' },
  { source: 'greenhouse', board: 'wildlifestudios', company: 'Wildlife Studios' },
];
