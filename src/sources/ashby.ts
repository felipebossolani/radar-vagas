// Ashby public job posting API: returns every open job with its description in one call.
// https://developers.ashbyhq.com/docs/public-job-posting-api
import { fingerprint, getJson, toUtc } from '../http';
import type { Listing, Source, Workplace } from './types';

interface AshbyJob {
  id: string;
  title: string;
  jobUrl: string;
  department?: string;
  location?: string;
  workplaceType?: string;
  isRemote?: boolean;
  isListed?: boolean;
  publishedAt?: string;
  descriptionPlain?: string;
}

const WORKPLACE: Record<string, Workplace> = { Remote: 'remote', Hybrid: 'hybrid', OnSite: 'onsite' };

export const ashby: Source = {
  name: 'ashby',

  async list(board, fetcher) {
    const data = await getJson<{ jobs: AshbyJob[] }>(`https://api.ashbyhq.com/posting-api/job-board/${board}`, fetcher);
    return (data?.jobs ?? [])
      .filter((job) => job.isListed !== false)
      .map((job) => {
        const description = job.descriptionPlain?.trim();
        return {
          externalId: job.id,
          title: job.title.trim(),
          url: job.jobUrl,
          department: job.department,
          location: job.location,
          workplace: (job.workplaceType ? WORKPLACE[job.workplaceType] : undefined) ?? (job.isRemote ? 'remote' : undefined),
          publishedAt: toUtc(job.publishedAt),
          description,
          // Ashby has no updated_at, so the version is a fingerprint of what we store.
          version: fingerprint([job.title, job.location, job.workplaceType, description].join('\u0000')),
        } satisfies Listing;
      });
  },
};
