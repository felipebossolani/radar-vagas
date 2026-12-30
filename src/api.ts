import { Hono } from 'hono';
import { SENIORITIES } from './extract';

const WORKPLACES = ['remote', 'hybrid', 'onsite'] as const;
// Data changes every 6 hours; a few minutes of staleness is fine and saves D1 reads.
const CACHE = 'public, max-age=300';

// A level written in the title is a fact, so it wins. In 443 postings with both, the LLM disagreed in 6 and was clearly wrong in at least 4.
const SENIORITY = "COALESCE(j.title_seniority, e.seniority, 'unknown')";
// The source's own workplace wins; the LLM only fills the gap.
const FIELDS = `j.id, j.company, j.title, j.department, j.location, COALESCE(j.workplace, e.workplace) AS workplace, j.url, j.published_at,
  e.area, ${SENIORITY} AS seniority, e.stack, e.salary_min, e.salary_max, e.salary_currency, e.salary_period`;
const FROM = 'FROM jobs j LEFT JOIN extractions e ON e.job_id = j.id';
const toJob = (row: Record<string, unknown>) => ({ ...row, stack: row.stack ? (JSON.parse(row.stack as string) as string[]) : [] });

export const api = new Hono<{ Bindings: { DB: D1Database } }>().basePath('/api');

api.get('/health', (c) => c.json({ ok: true }));

api.get('/jobs', async (c) => {
  const q = c.req.query('q')?.trim() ?? '';
  const company = c.req.query('company') ?? '';
  const workplace = c.req.query('workplace') ?? '';
  const seniority = c.req.query('seniority') ?? '';
  const brazil = c.req.query('brazil') ?? '';
  const tech = c.req.query('tech') ?? '';
  const limit = Number(c.req.query('limit') ?? 20);
  const offset = Number(c.req.query('offset') ?? 0);

  const errors: string[] = [];
  if (q.length > 100) errors.push('q: at most 100 characters');
  if (company.length > 100) errors.push('company: at most 100 characters');
  if (workplace && !(WORKPLACES as readonly string[]).includes(workplace)) errors.push(`workplace: one of ${WORKPLACES.join(', ')}`);
  if (seniority && !(SENIORITIES as readonly string[]).includes(seniority)) errors.push(`seniority: one of ${SENIORITIES.join(', ')}`);
  if (brazil && brazil !== '1') errors.push('brazil: 1 or absent');
  if (tech && tech !== '1') errors.push('tech: 1 or absent');
  if (!Number.isInteger(limit) || limit < 1 || limit > 50) errors.push('limit: integer from 1 to 50');
  if (!Number.isInteger(offset) || offset < 0 || offset > 1000) errors.push('offset: integer from 0 to 1000');
  if (errors.length) return c.json({ errors }, 400);

  const where = ['j.closed_at IS NULL'];
  const params: (string | number)[] = [];
  if (q) {
    // Escape LIKE wildcards so the user's text is matched literally.
    where.push("(j.title LIKE ? ESCAPE '\\' OR e.stack LIKE ? ESCAPE '\\')");
    const like = `%${q.replace(/[\\%_]/g, (ch) => `\\${ch}`)}%`;
    params.push(like, like);
  }
  if (company) {
    where.push('j.company = ?');
    params.push(company);
  }
  if (workplace) {
    where.push('COALESCE(j.workplace, e.workplace) = ?');
    params.push(workplace);
  }
  if (seniority) {
    // Never null, so every job is reachable through some option, 'unknown' included.
    where.push(`${SENIORITY} = ?`);
    params.push(seniority);
  }
  if (brazil) where.push('j.brazil = 1');
  // Keywords pick the candidates; the LLM can rule one out. Hiding a real tech job is the worse mistake,
  // so a posting that names three or more technologies stays even if the model says it is not tech.
  if (tech) where.push("j.tech = 1 AND (COALESCE(e.area, '') <> 'not_tech' OR json_array_length(e.stack) >= 3)");

  const { results } = await c.env.DB.prepare(
    `SELECT ${FIELDS} ${FROM}
     WHERE ${where.join(' AND ')} ORDER BY j.published_at DESC, j.id LIMIT ? OFFSET ?`,
  )
    .bind(...params, limit + 1, offset)
    .all();

  const hasMore = results.length > limit;
  c.header('cache-control', CACHE);
  return c.json({ jobs: results.slice(0, limit).map(toJob), next_offset: hasMore ? offset + limit : null });
});

api.get('/jobs/:id', async (c) => {
  const job = await c.env.DB.prepare(
    `SELECT ${FIELDS}, j.description, j.closed_at ${FROM} WHERE j.id = ?`,
  )
    .bind(c.req.param('id'))
    .first();
  if (!job) return c.json({ error: 'not found' }, 404);
  c.header('cache-control', CACHE);
  return c.json(toJob(job));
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
