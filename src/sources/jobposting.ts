// Many career sites mark each job up as a schema.org JobPosting, so that search engines can read it.
// https://schema.org/JobPosting. It comes as JSON-LD in a <script>, or as microdata in the tags themselves.
import { decodeEntities, htmlToText, toUtc } from '../http';
import type { Workplace } from './types';

export interface JobPosting {
  title: string;
  location?: string;
  workplace?: Workplace;
  publishedAt?: string;
  description?: string;
}

type Json = Record<string, unknown>;
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : v === undefined || v === null ? [] : [v]);
const text = (v: unknown) => (typeof v === 'string' && v.trim() ? decodeEntities(v).trim() : undefined);
const join = (parts: (string | undefined)[], by: string) => [...new Set(parts.filter(Boolean))].join(by) || undefined;

function place(location: unknown): string | undefined {
  const address = (location as Json | null)?.address;
  if (typeof address !== 'object' || address === null) return text(address);
  const a = address as Json;
  const country = typeof a.addressCountry === 'object' ? (a.addressCountry as Json | null)?.name : a.addressCountry;
  return join([text(a.addressLocality), text(a.addressRegion), text(country)], ', ');
}

function fromJsonLd(html: string): JobPosting | null {
  for (const [, body] of html.matchAll(/<script[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) {
    let data: unknown;
    try {
      data = JSON.parse(body);
    } catch {
      continue; // one broken block must not hide the others
    }
    const nodes = list(data).flatMap((n) => [n, ...list((n as Json | null)?.['@graph'])]) as Json[];
    const job = nodes.find((n) => list(n?.['@type']).includes('JobPosting'));
    const title = text(job?.title);
    if (!job || !title) continue;
    return {
      title,
      location: join(list(job.jobLocation).map(place), '; '),
      workplace: job.jobLocationType === 'TELECOMMUTE' ? 'remote' : undefined,
      publishedAt: toUtc(text(job.datePosted)),
      description: typeof job.description === 'string' ? htmlToText(job.description) : undefined,
    };
  }
  return null;
}

function fromMicrodata(html: string): JobPosting | null {
  const meta = (name: string) => text(html.match(new RegExp(`itemprop="${name}"[^>]*?content="([^"]*)"`))?.[1]);
  const title = text(html.match(/itemprop="title"[^>]*>([^<]*)/)?.[1]);
  if (!title) return null;

  const start = html.search(/itemprop="description"/);
  let description: string | undefined;
  if (start >= 0) {
    const from = html.indexOf('>', start) + 1;
    // SuccessFactors wraps the text in two spans inside a div.
    const size = html.slice(from).search(/<\/span>\s*<\/span>\s*<\/div>/);
    description = htmlToText(html.slice(from, size >= 0 ? from + size : from + 20_000));
  }
  return {
    title,
    location: join([meta('addressLocality'), meta('addressRegion'), meta('addressCountry')], ', ') ?? meta('streetAddress'),
    publishedAt: toUtc(meta('datePosted')),
    description,
  };
}

/** The job described in a page, or null when the page has no JobPosting. */
export const parseJobPosting = (html: string) => fromJsonLd(html) ?? fromMicrodata(html);
