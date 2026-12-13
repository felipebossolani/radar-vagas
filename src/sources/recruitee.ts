// Recruitee Careers Site API: public, made for building a company's own careers page.
// https://docs.recruitee.com/reference/offers
import { getJson, htmlToText, toUtc } from '../http';
import type { Listing, Source, Workplace } from './types';

interface RecruiteeOffer {
  id: number;
  title: string;
  careers_url: string;
  department?: string | null;
  location?: string | null;
  remote?: boolean;
  hybrid?: boolean;
  on_site?: boolean;
  published_at?: string;
  updated_at: string;
  description?: string;
  requirements?: string;
}

function workplace(offer: RecruiteeOffer): Workplace | undefined {
  if (offer.remote) return 'remote';
  if (offer.hybrid) return 'hybrid';
  if (offer.on_site) return 'onsite';
  return undefined;
}

export const recruitee: Source = {
  name: 'recruitee',

  async list(board, fetcher) {
    const data = await getJson<{ offers: RecruiteeOffer[] }>(`https://${board}.recruitee.com/api/offers/`, fetcher);
    return (data?.offers ?? []).map((offer) => {
      const text = [offer.description, offer.requirements].filter(Boolean).map((h) => htmlToText(h!)).join('\n\n');
      return {
        externalId: String(offer.id),
        title: offer.title.trim(),
        url: offer.careers_url,
        department: offer.department ?? undefined,
        location: offer.location ?? undefined,
        workplace: workplace(offer),
        publishedAt: toUtc(offer.published_at),
        description: text || undefined,
        // Recruitee bumps updated_at on every edit, so it is the version.
        version: offer.updated_at,
      } satisfies Listing;
    });
  },
};
