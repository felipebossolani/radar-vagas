// Career sites on Eightfold, through the JSON the site itself uses. The board is the company's subdomain.
// Undocumented. The robots.txt of the sites we read allows /api/pcsx; check it before adding another company.
import { fingerprint, getJson, htmlToText } from '../http';
import type { Listing, Source, Workplace } from './types';

interface Position {
  id: number;
  name: string;
  locations?: string[];
  department?: string | null;
  postedTs?: number;
  workLocationOption?: string;
  jobDescription?: string;
}

const MAX_PAGES = 45; // the free plan allows 50 fetches per invocation
// `onsite` is left out: Mercado Livre has it on jobs whose text says hybrid. The LLM reads the text instead.
const WORKPLACE: Record<string, Workplace> = { remote_local: 'remote', remote: 'remote', hybrid: 'hybrid' };
const api = (board: string, path: string) => `https://${board}.eightfold.ai/api/pcsx/${path}&domain=${board}.com`;

function toListing(board: string, p: Position): Listing {
  const location = p.locations?.join('; ').replace(/,(?=\S)/g, ', ') || undefined;
  return {
    externalId: String(p.id),
    title: p.name.trim(),
    url: `https://${board}.eightfold.ai/careers/job/${p.id}?domain=${board}.com`,
    department: p.department ?? undefined,
    location,
    workplace: p.workLocationOption ? WORKPLACE[p.workLocationOption] : undefined,
    publishedAt: p.postedTs ? new Date(p.postedTs * 1000).toISOString() : undefined,
    description: p.jobDescription ? htmlToText(p.jobDescription) : undefined,
    version: fingerprint([p.name, location, p.workLocationOption, p.postedTs].join('\u0000')),
  };
}

export const eightfold: Source = {
  name: 'eightfold',
  techInBrazilOnly: true,

  async list(board, fetcher) {
    const found = new Map<number, Position>();
    let total = 0;
    let read = 0;
    for (let page = 0; page < MAX_PAGES && (page === 0 || read < total); page++) {
      // Sorted by date: the default order repeats and skips jobs between pages.
      const res = await getJson<{ data: { count: number; positions: Position[] } }>(
        api(board, `search?query=&location=Brazil&sort_by=timestamp&start=${read}`),
        fetcher,
      );
      const positions = res?.data.positions ?? [];
      if (!positions.length) break;
      total = res!.data.count;
      read += positions.length;
      for (const p of positions) found.set(p.id, p);
    }
    if (found.size < total * 0.9) throw new Error(`read ${found.size} of ${total} jobs on ${board}`);
    return [...found.values()].map((p) => toListing(board, p));
  },

  async detail(board, externalId, fetcher) {
    const res = await getJson<{ data?: Position }>(api(board, `position_details?position_id=${externalId}`), fetcher);
    return res?.data?.name ? toListing(board, res.data) : null;
  },
};
