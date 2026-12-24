// Set with `wrangler secret put`. All optional: without them, the matching feature stays off.
interface Env {
  OPENROUTER_API_KEY?: string;
  OPENAI_API_KEY?: string;
  ANTHROPIC_API_KEY?: string;
  RESEND_API_KEY?: string;
  ALERT_EMAIL?: string;
}
