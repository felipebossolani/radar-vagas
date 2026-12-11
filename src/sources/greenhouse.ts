// Greenhouse Job Board API: public and meant for embedding job boards.
// https://developers.greenhouse.io/job-board.html
import { getJson, htmlToText, toUtc } from '../http';
import type { Listing, Source } from './types';

interface GreenhouseJob {
  id: number;
  title: string;
  absolute_url: string;
  updated_at: string;
  first_published?: string;
  location?: { name?: string };
  departments?: { name: string }[];
  content?: string;
}

const API = 'https://boards-api.greenhouse.io/v1/boards';

function toListing(job: GreenhouseJob): Listing {
  return {
    externalId: String(job.id),
    title: job.title.trim(),
    url: job.absolute_url,
    department: job.departments?.[0]?.name,
    location: job.location?.name,
    publishedAt: toUtc(job.first_published),
    description: job.content ? htmlToText(job.content) : undefined,
    // Greenhouse bumps updated_at on every edit, so it is the version.
    version: job.updated_at,
  };
}

export const greenhouse: Source = {
  name: 'greenhouse',

  // The list without content is small; descriptions are fetched per job, only when they changed.
  async list(board, fetcher) {
    const data = await getJson<{ jobs: GreenhouseJob[] }>(`${API}/${board}/jobs`, fetcher);
    return (data?.jobs ?? []).map((job) => toListing(job));
  },

  async detail(board, externalId, fetcher) {
    const job = await getJson<GreenhouseJob>(`${API}/${board}/jobs/${externalId}`, fetcher);
    return job ? toListing(job) : null;
  },
};
