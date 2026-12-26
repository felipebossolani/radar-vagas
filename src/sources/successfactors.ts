// Career sites on SAP SuccessFactors. The board is the site address, such as `careers.ey.com/ey`.
// The search page lists the jobs, and each job page carries schema.org JobPosting microdata.
import { decodeEntities, fingerprint, getText, htmlToText } from '../http';
import { parseJobPosting } from './jobposting';
import type { Listing, Source } from './types';

const PAGE = 25;
const MAX_PAGES = 20;
const origin = (board: string) => `https://${board.split('/')[0]}`;

export const successfactors: Source = {
  name: 'successfactors',
  techInBrazilOnly: true,
  jobsPerMessage: 1,

  async list(board, fetcher) {
    const found = new Map<string, Listing>();
    let total = 0;
    for (let page = 0; page < MAX_PAGES && (page === 0 || page * PAGE < total); page++) {
      const html = await getText(`https://${board}/search/?q=&locationsearch=Brazil&startrow=${page * PAGE}`, fetcher);
      if (html === null) break;
      total = Number(html.match(/paginationLabel"[\s\S]{0,120}?<\/b>[^<]*<b>(\d+)<\/b>/)?.[1] ?? 0);
      for (const row of html.split('<tr class="data-row').slice(1)) {
        const link = row.match(/<a href="([^"]+)" class="jobTitle-link">([^<]*)/);
        if (!link) continue;
        const externalId = decodeEntities(link[1]);
        const title = decodeEntities(link[2]).trim();
        const location = htmlToText(row.match(/class="jobLocation">([\s\S]*?)(?:<small|<\/span>)/)?.[1] ?? '').trim() || undefined;
        // The list has no update date, so an edit that keeps title and location goes unnoticed.
        found.set(externalId, { externalId, title, location, url: origin(board) + externalId, version: fingerprint(`${title}\u0000${location}`) });
      }
    }
    // Closing the jobs of a page we failed to read would be worse than trying again.
    if (found.size < total * 0.9) throw new Error(`read ${found.size} of ${total} jobs on ${board}`);
    return [...found.values()];
  },

  async detail(board, externalId, fetcher) {
    const url = origin(board) + externalId;
    const html = await getText(url, fetcher);
    const job = html && parseJobPosting(html);
    return job ? { ...job, externalId, url, version: '' } : null;
  },
};
