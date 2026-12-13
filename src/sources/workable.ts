// Workable job widget API: public, made for embedding a company's open jobs on its own site.
// https://help.workable.com/hc/en-us/articles/115012771647
import { fingerprint, getJson, htmlToText, toUtc } from '../http';
import type { Listing, Source } from './types';

interface WorkableJob {
  shortcode: string;
  title: string;
  url: string;
  department?: string;
  city?: string;
  state?: string;
  country?: string;
  telecommuting?: boolean;
  published_on?: string;
  created_at?: string;
  description?: string;
}

const place = (job: WorkableJob) => [job.city, job.state, job.country].filter(Boolean).join(', ') || undefined;

export const workable: Source = {
  name: 'workable',

  async list(board, fetcher) {
    const data = await getJson<{ jobs: WorkableJob[] }>(
      `https://apply.workable.com/api/v1/widget/accounts/${board}?details=true`,
      fetcher,
    );
    return (data?.jobs ?? []).map((job) => {
      const description = job.description ? htmlToText(job.description) : undefined;
      const location = place(job);
      return {
        externalId: job.shortcode,
        title: job.title.trim(),
        url: job.url,
        department: job.department || undefined,
        location,
        // The widget only says whether a job is remote; hybrid and on-site look the same.
        workplace: job.telecommuting ? 'remote' : undefined,
        publishedAt: toUtc(job.published_on ?? job.created_at),
        description,
        version: fingerprint([job.title, location, job.telecommuting, description].join('\u0000')),
      } satisfies Listing;
    });
  },
};
