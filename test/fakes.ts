import type { CrawlMessage } from '../src/crawl';

/** Fake of the job board APIs: answers each URL from a table, 404 for anything else. */
export function fakeFetch(routes: Record<string, unknown | Response>): typeof fetch & { calls: string[] } {
  const calls: string[] = [];
  const fn = async (input: RequestInfo | URL) => {
    const url = String(input instanceof Request ? input.url : input);
    calls.push(url);
    const route = routes[url];
    if (route instanceof Response) return route;
    if (route === undefined) return new Response('not found', { status: 404 });
    return Response.json(route);
  };
  return Object.assign(fn as typeof fetch, { calls });
}

/** Fake queue that records what was sent. */
export function fakeQueue() {
  const sent: CrawlMessage[] = [];
  return {
    sent,
    async send(body: CrawlMessage) {
      sent.push(body);
    },
    async sendBatch(messages: Iterable<{ body: CrawlMessage }>) {
      for (const m of messages) sent.push(m.body);
    },
  } as unknown as Queue<CrawlMessage> & { sent: CrawlMessage[] };
}

/** Fake queue message that records whether it was acked or retried. */
export function fakeMessage(body: CrawlMessage, attempts = 1) {
  const state = { acked: false, retriedWith: undefined as number | undefined };
  const msg = {
    id: crypto.randomUUID(),
    timestamp: new Date(),
    body,
    attempts,
    ack: () => void (state.acked = true),
    retry: (opts?: { delaySeconds?: number }) => void (state.retriedWith = opts?.delaySeconds ?? 0),
  } as unknown as Message<CrawlMessage>;
  return { msg, state };
}

export const greenhouseList = (board: string) => `https://boards-api.greenhouse.io/v1/boards/${board}/jobs`;
export const greenhouseJob = (board: string, id: number | string) => `https://boards-api.greenhouse.io/v1/boards/${board}/jobs/${id}`;
export const ashbyList = (board: string) => `https://api.ashbyhq.com/posting-api/job-board/${board}`;

export const ghJob = (id: number, title: string, updated_at = '2026-12-01T10:00:00Z') => ({
  id,
  title,
  absolute_url: `https://job-boards.greenhouse.io/vtex/jobs/${id}`,
  updated_at,
  first_published: '2026-11-01T10:00:00Z',
  location: { name: 'Brazil' },
  departments: [{ name: 'Engineering' }],
});

export const ashbyJob = (id: string, title: string, extra: Record<string, unknown> = {}) => ({
  id,
  title,
  jobUrl: `https://jobs.ashbyhq.com/nubank/${id}`,
  department: 'Engineering',
  location: 'São Paulo',
  workplaceType: 'Hybrid',
  isListed: true,
  publishedAt: '2026-12-01T10:00:00Z',
  descriptionPlain: `Description of ${title}`,
  ...extra,
});
