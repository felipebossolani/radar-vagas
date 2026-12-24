import { HttpError } from './http';
import { pendingJobs } from './extract';

export interface AlertEnv {
  DB: D1Database;
  RESEND_API_KEY?: string;
  ALERT_EMAIL?: string;
}

interface Problem {
  id: string;
  message: string;
}

const HOUR = 3_600_000;
const CRAWL_STALE_HOURS = 13; // two runs missed
const EXTRACT_STALE_HOURS = 24;
// Resend's shared sender: needs no domain, and only delivers to the owner of the Resend account.
const FROM = 'Radar de vagas <onboarding@resend.dev>';

const ago = (now: string, hours: number) => new Date(Date.parse(now) - hours * HOUR).toISOString();

export async function findProblems(db: D1Database, llmOn: boolean, now: string): Promise<Problem[]> {
  const { results } = await db
    .prepare('SELECT source, board, company, last_crawled_at FROM boards WHERE enabled = 1 AND last_crawled_at < ? ORDER BY company')
    .bind(ago(now, CRAWL_STALE_HOURS))
    .all<{ source: string; board: string; company: string; last_crawled_at: string }>();
  const problems = results.map((b) => ({
    id: `crawl:${b.source}:${b.board}`,
    message: `${b.company}: sem coleta desde ${b.last_crawled_at}`,
  }));

  if (llmOn && (await pendingJobs(db, 1)).length) {
    const last = await db.prepare('SELECT MAX(extracted_at) AS at FROM extractions').first<{ at: string | null }>();
    if (last?.at && last.at < ago(now, EXTRACT_STALE_HOURS)) problems.push({ id: 'extract', message: `Extração com LLM parada desde ${last.at}` });
  }
  return problems;
}

/** Emails only what changed since the last check. Runs at the start of each cron, so it judges the previous runs. */
export async function checkAlerts(env: AlertEnv, llmOn: boolean, fetcher: typeof fetch, now = new Date().toISOString()) {
  const [problems, { results: reported }] = await Promise.all([
    findProblems(env.DB, llmOn, now),
    env.DB.prepare('SELECT id, message FROM alerts').all<Problem>(),
  ]);
  const started = problems.filter((p) => !reported.some((r) => r.id === p.id));
  const ended = reported.filter((r) => !problems.some((p) => p.id === r.id));
  if (!started.length && !ended.length) return;

  console.log(JSON.stringify({ event: 'alert', started, ended }));
  if (!env.RESEND_API_KEY || !env.ALERT_EMAIL) return;

  const section = (title: string, list: Problem[]) => (list.length ? [title, ...list.map((p) => `- ${p.message}`), ''] : []);
  const url = 'https://api.resend.com/emails';
  const res = await fetcher(url, {
    method: 'POST',
    headers: { authorization: `Bearer ${env.RESEND_API_KEY}`, 'content-type': 'application/json' },
    body: JSON.stringify({
      from: FROM,
      to: env.ALERT_EMAIL,
      subject: started.length ? `Radar de vagas: ${started.length} problema(s)` : 'Radar de vagas: resolvido',
      text: [...section('Começou:', started), ...section('Voltou ao normal:', ended)].join('\n'),
    }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new HttpError(res.status, url);

  // Stored only after the email went out, so a failed send is tried again on the next run.
  await env.DB.batch([
    ...started.map((p) => env.DB.prepare('INSERT INTO alerts (id, message, since) VALUES (?, ?, ?)').bind(p.id, p.message, now)),
    ...ended.map((p) => env.DB.prepare('DELETE FROM alerts WHERE id = ?').bind(p.id)),
  ]);
}
