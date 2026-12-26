const USER_AGENT = 'radar-vagas (+https://github.com/felipebossolani/radar-vagas)';
const TIMEOUT_MS = 10_000;

export class HttpError extends Error {
  constructor(
    readonly status: number,
    readonly url: string,
  ) {
    super(`HTTP ${status} for ${url}`);
  }

  /** Worth retrying later: rate limited or the server failed. */
  get retryable() {
    return this.status === 429 || this.status >= 500;
  }
}

/** GET with a timeout and an honest User-Agent. Returns null on 404. */
async function get(url: string, fetcher: typeof fetch, headers: Record<string, string>): Promise<Response | null> {
  const res = await fetcher(url, {
    headers: { 'user-agent': USER_AGENT, ...headers },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (res.status === 404) return null;
  if (!res.ok) throw new HttpError(res.status, url);
  return res;
}

export async function getJson<T>(url: string, fetcher: typeof fetch, headers: Record<string, string> = {}): Promise<T | null> {
  const res = await get(url, fetcher, { accept: 'application/json', ...headers });
  return res && ((await res.json()) as T);
}

/** For HTML pages and sitemaps. */
export async function getText(url: string, fetcher: typeof fetch): Promise<string | null> {
  const res = await get(url, fetcher, { accept: 'text/html,application/xml;q=0.9' });
  return res && res.text();
}

/** HTML from a job board to plain text. Good enough for search and, later, for the LLM. */
export function htmlToText(html: string): string {
  return decodeEntities(
    decodeEntities(html)
      .replace(/<(br|\/p|\/li|\/h\d|\/div)[^>]*>/gi, '\n')
      .replace(/<[^>]+>/g, ''),
  )
    .replace(/[ \t]+/g, ' ')
    .replace(/\n\s*\n+/g, '\n\n')
    .trim();
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ndash: '–', mdash: '—', bull: '•', hellip: '…', lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”', ordf: 'ª', ordm: 'º' };
// &ccedil; is c plus a cedilla: composing the pair covers every accented letter without a table of them.
const ACCENTS: Record<string, string> = { acute: '\u0301', grave: '\u0300', circ: '\u0302', tilde: '\u0303', uml: '\u0308', cedil: '\u0327' };

export function decodeEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (match, code: string) => {
    if (code[0] === '#') {
      const n = code[1].toLowerCase() === 'x' ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
      return Number.isFinite(n) ? String.fromCodePoint(n) : match;
    }
    const accent = ACCENTS[code.slice(1).toLowerCase()];
    return accent ? (code[0] + accent).normalize('NFC') : (ENTITIES[code.toLowerCase()] ?? match);
  });
}

/** Any date string to UTC ISO, so dates from different sources sort correctly as text. */
export function toUtc(date: string | undefined): string | undefined {
  if (!date) return undefined;
  const parsed = new Date(date);
  return Number.isNaN(parsed.getTime()) ? undefined : parsed.toISOString();
}

/** FNV-1a: a cheap, stable fingerprint for change detection. Not for security. */
export function fingerprint(text: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16);
}
