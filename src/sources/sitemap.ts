// Career sites that list their jobs in a sitemap and mark each page up as a schema.org JobPosting.
// The board is the sitemap address, such as `jobs.experian.com/vacanciessitemap.xml`.
// Only works for sites whose job address names the country, as that is all a sitemap says about a job.
import { decodeEntities, fingerprint, getText } from '../http';
import { parseJobPosting } from './jobposting';
import type { Listing, Source } from './types';

export const sitemap: Source = {
  name: 'sitemap',
  techInBrazilOnly: true,
  jobsPerMessage: 1,

  async list(board, fetcher) {
    const xml = (await getText(`https://${board}`, fetcher)) ?? '';
    const found: Listing[] = [];
    for (const entry of xml.split('<url>').slice(1)) {
      const url = decodeEntities(entry.match(/<loc>([^<]+)/)?.[1] ?? '').trim();
      if (!/bra[sz]il/i.test(url)) continue;
      const slug = new URL(url).pathname.split('/').filter(Boolean).at(-1) ?? '';
      const title = decodeURIComponent(slug).replace(/-/g, ' ');
      found.push({ externalId: url, title, location: 'Brazil', url, version: entry.match(/<lastmod>([^<]+)/)?.[1] ?? fingerprint(url) });
    }
    return found;
  },

  async detail(board, externalId, fetcher) {
    if (new URL(externalId).host !== board.split('/')[0]) return null;
    const html = await getText(externalId, fetcher);
    const job = html && parseJobPosting(html);
    return job ? { ...job, externalId, url: externalId, version: '' } : null;
  },
};
