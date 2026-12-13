import { Hono } from 'hono';

const WORKPLACES = ['remote', 'hybrid', 'onsite'] as const;
// Data changes every 6 hours; a few minutes of staleness is fine and saves D1 reads.
const CACHE = 'public, max-age=300';

export const api = new Hono<{ Bindings: { DB: D1Database } }>().basePath('/api');

api.get('/health', (c) => c.json({ ok: true }));

api.get('/jobs', async (c) => {
  const q = c.req.query('q')?.trim() ?? '';
  const company = c.req.query('company') ?? '';
  const workplace = c.req.query('workplace') ?? '';
  const brazil = c.req.query('brazil') ?? '';
  const tech = c.req.query('tech') ?? '';
  const limit = Number(c.req.query('limit') ?? 20);
  const offset = Number(c.req.query('offset') ?? 0);

  const errors: string[] = [];
  if (q.length > 100) errors.push('q: at most 100 characters');
  if (company.length > 100) errors.push('company: at most 100 characters');
  if (workplace && !(WORKPLACES as readonly string[]).includes(workplace)) errors.push(`workplace: one of ${WORKPLACES.join(', ')}`);
  if (brazil && brazil !== '1') errors.push('brazil: 1 or absent');
  if (tech && tech !== '1') errors.push('tech: 1 or absent');
  if (!Number.isInteger(limit) || limit < 1 || limit > 50) errors.push('limit: integer from 1 to 50');
  if (!Number.isInteger(offset) || offset < 0 || offset > 1000) errors.push('offset: integer from 0 to 1000');
  if (errors.length) return c.json({ errors }, 400);

  const where = ['closed_at IS NULL'];
  const params: (string | number)[] = [];
  if (q) {
    // Escape LIKE wildcards so the user's text is matched literally.
    where.push("title LIKE ? ESCAPE '\\'");
    params.push(`%${q.replace(/[\\%_]/g, (ch) => `\\${ch}`)}%`);
  }
  if (company) {
    where.push('company = ?');
    params.push(company);
  }
  if (workplace) {
    where.push('workplace = ?');
    params.push(workplace);
  }
  if (brazil) where.push('brazil = 1');
  if (tech) where.push('tech = 1');

  const { results } = await c.env.DB.prepare(
    `SELECT id, company, title, department, location, workplace, url, published_at FROM jobs
     WHERE ${where.join(' AND ')} ORDER BY published_at DESC, id LIMIT ? OFFSET ?`,
  )
    .bind(...params, limit + 1, offset)
    .all();

  const hasMore = results.length > limit;
  c.header('cache-control', CACHE);
  return c.json({ jobs: results.slice(0, limit), next_offset: hasMore ? offset + limit : null });
});

api.get('/jobs/:id', async (c) => {
  const job = await c.env.DB.prepare(
    `SELECT id, company, title, department, location, workplace, url, description, published_at, closed_at
     FROM jobs WHERE id = ?`,
  )
    .bind(c.req.param('id'))
    .first();
  if (!job) return c.json({ error: 'not found' }, 404);
  c.header('cache-control', CACHE);
  return c.json(job);
});

api.get('/stats', async (c) => {
  const { results } = await c.env.DB.prepare(
    'SELECT company, source, open_jobs, last_crawled_at, last_status FROM boards WHERE enabled = 1 ORDER BY company',
  ).all();
  c.header('cache-control', CACHE);
  return c.json({ boards: results });
});

api.notFound((c) => c.json({ error: 'not found' }, 404));

api.onError((err, c) => {
  console.error(JSON.stringify({ event: 'api.error', path: c.req.path, error: String(err) }));
  return c.json({ error: 'internal error' }, 500);
});
