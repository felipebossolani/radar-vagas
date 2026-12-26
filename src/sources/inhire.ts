// InHire career pages, through the JSON the page itself uses. The board is the company's tenant.
// Undocumented. Its robots.txt allows search with links back to the source, but not AI training
// (Content-Signal: search=yes, ai-train=no, use=reference). Free models may keep what they read, so the
// description is never stored, and a job without a description is never sent to the LLM.
import { fingerprint, getJson, toUtc } from '../http';
import type { Listing, Source, Workplace } from './types';

interface InhireJob {
  jobId: string;
  displayName: string;
  status?: string;
  location?: string;
  workplaceType?: string;
  publishedAt?: string;
}

const API = 'https://api.inhire.app/job-posts/public/pages';
const WORKPLACE: Record<string, Workplace> = { Remote: 'remote', Hybrid: 'hybrid', 'On-site': 'onsite' };

// The page only opens with something after the id. Same slug the site builds.
const slug = (title: string) =>
  title.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9\s-]/g, '').trim().replace(/[\s-]+/g, '-') || 'vaga';

const toListing = (board: string, job: InhireJob): Listing => ({
  externalId: job.jobId,
  title: job.displayName.trim(),
  url: `https://${board}.inhire.app/vagas/${job.jobId}/${slug(job.displayName)}`,
  location: job.location?.trim() || undefined,
  workplace: job.workplaceType ? WORKPLACE[job.workplaceType] : undefined,
  publishedAt: toUtc(job.publishedAt),
  version: fingerprint([job.displayName, job.location, job.workplaceType].join('\u0000')),
});

export const inhire: Source = {
  name: 'inhire',
  techInBrazilOnly: true,

  async list(board, fetcher) {
    const data = await getJson<{ jobsPage?: InhireJob[] }>(API, fetcher, { 'x-tenant': board });
    return (data?.jobsPage ?? []).filter((job) => job.status !== 'closed').map((job) => toListing(board, job));
  },

  // Only for the publication date, which the list leaves out.
  async detail(board, externalId, fetcher) {
    const job = await getJson<InhireJob>(`${API}/${externalId}`, fetcher, { 'x-tenant': board });
    return job?.displayName ? toListing(board, job) : null;
  },
};
