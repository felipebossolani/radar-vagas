// Lever Postings API: public and meant for building custom job sites; returns full postings in one call.
// https://github.com/lever/postings-api
import { fingerprint, getJson, htmlToText, toUtc } from '../http';
import type { Listing, Source, Workplace } from './types';

interface LeverJob {
  id: string;
  text: string;
  hostedUrl: string;
  createdAt?: number;
  workplaceType?: string;
  categories?: { location?: string; team?: string; department?: string };
  descriptionPlain?: string;
  lists?: { text: string; content: string }[];
  additionalPlain?: string;
}

const WORKPLACE: Record<string, Workplace> = { remote: 'remote', hybrid: 'hybrid', onsite: 'onsite' };

function description(job: LeverJob): string | undefined {
  const parts = [
    job.descriptionPlain,
    ...(job.lists ?? []).map((l) => `${l.text}\n${htmlToText(l.content)}`),
    job.additionalPlain,
  ].filter((p): p is string => Boolean(p?.trim()));
  return parts.length ? parts.join('\n\n').trim() : undefined;
}

export const lever: Source = {
  name: 'lever',

  async list(board, fetcher) {
    const data = await getJson<LeverJob[]>(`https://api.lever.co/v0/postings/${board}?mode=json`, fetcher);
    return (data ?? []).map((job) => {
      const text = description(job);
      return {
        externalId: job.id,
        title: job.text.trim(),
        url: job.hostedUrl,
        department: job.categories?.department ?? job.categories?.team,
        location: job.categories?.location,
        workplace: job.workplaceType ? WORKPLACE[job.workplaceType] : undefined,
        publishedAt: job.createdAt ? toUtc(new Date(job.createdAt).toISOString()) : undefined,
        description: text,
        // Lever has no updated_at, so the version is a fingerprint of what we store.
        version: fingerprint([job.text, job.categories?.location, job.workplaceType, text].join('\u0000')),
      } satisfies Listing;
    });
  },
};
