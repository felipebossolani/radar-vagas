import { HttpError } from '../http';

export interface LlmRequest {
  system: string;
  user: string;
  schemaName: string;
  schema: Record<string, unknown>;
}

export interface LlmResult {
  text: string;
  /** The model that answered, which may be a fallback. */
  model: string;
  inputTokens: number;
  outputTokens: number;
}

/** How usable an answer is: 0 is unusable, 1 is valid but suspicious, 2 is good. */
export type Grade = 0 | 1 | 2;

export interface Llm {
  /** With a list of models, an answer graded below 2 also moves on to the next one, and the best answer wins. */
  complete(req: LlmRequest, fetcher: typeof fetch, grade?: (text: string) => Grade): Promise<LlmResult>;
}

export interface LlmEnv {
  LLM_PROVIDER?: string;
  /** One model, or a comma-separated list in order of preference (OpenRouter only). */
  LLM_MODEL?: string;
  OPENROUTER_API_KEY?: string;
  OPENAI_API_KEY?: string;
  ANTHROPIC_API_KEY?: string;
}

const TIMEOUT_MS = 90_000;
const MAX_OUTPUT_TOKENS = 16_000; // reasoning models spend part of this before answering

async function post<T>(url: string, headers: Record<string, string>, body: unknown, fetcher: typeof fetch): Promise<T> {
  const res = await fetcher(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) throw new HttpError(res.status, url);
  return (await res.json()) as T;
}

interface ChatCompletion {
  model: string;
  choices?: { message: { content: string | null } }[];
  usage?: { prompt_tokens: number; completion_tokens: number };
  error?: { code?: number; message: string };
}

const chatBody = (req: LlmRequest) => ({
  messages: [
    { role: 'system', content: req.system },
    { role: 'user', content: req.user },
  ],
  response_format: { type: 'json_schema', json_schema: { name: req.schemaName, strict: true, schema: req.schema } },
});

function chatResult(url: string, body: ChatCompletion): LlmResult {
  // OpenRouter can answer 200 with an error from the provider behind it.
  if (body.error) throw new HttpError(body.error.code ?? 502, url);
  return {
    text: body.choices?.[0]?.message.content ?? '',
    model: body.model,
    inputTokens: body.usage?.prompt_tokens ?? 0,
    outputTokens: body.usage?.completion_tokens ?? 0,
  };
}

function openrouter(key: string, models: string[]): Llm {
  const url = 'https://openrouter.ai/api/v1/chat/completions';
  return {
    async complete(req, fetcher, grade = () => 2) {
      let lastError: unknown;
      let best: { result: LlmResult; grade: Grade } | undefined;
      // Routing is done here and not with OpenRouter's own `models` list, because that list is refused as a
      // whole (400) when one ID in it no longer exists, which is what happens when a free model is retired.
      for (const model of models) {
        const body = {
          ...chatBody(req),
          model,
          max_tokens: MAX_OUTPUT_TOKENS,
          reasoning: { effort: 'low' },
          // Without this, a provider that does not support the schema silently ignores it.
          provider: { require_parameters: true },
        };
        try {
          const result = chatResult(url, await post(url, { authorization: `Bearer ${key}` }, body, fetcher));
          const g = grade(result.text);
          if (g === 2) return result;
          console.log(JSON.stringify({ event: 'llm.weak_answer', model: result.model, grade: g }));
          if (!best || g > best.grade) best = { result, grade: g };
        } catch (err) {
          // A bad key fails the same way on every model.
          if (err instanceof HttpError && err.status === 401) throw err;
          console.log(JSON.stringify({ event: 'llm.fallback', model, error: String(err) }));
          lastError = err;
        }
      }
      if (best) return best.result;
      throw lastError;
    },
  };
}

function openai(key: string, model: string): Llm {
  const url = 'https://api.openai.com/v1/chat/completions';
  return {
    async complete(req, fetcher) {
      const body = { ...chatBody(req), model, max_completion_tokens: MAX_OUTPUT_TOKENS };
      return chatResult(url, await post(url, { authorization: `Bearer ${key}` }, body, fetcher));
    },
  };
}

interface AnthropicMessage {
  model: string;
  stop_reason: string;
  content: { type: string; text?: string }[];
  usage: { input_tokens: number; output_tokens: number };
}

function anthropic(key: string, model: string): Llm {
  const url = 'https://api.anthropic.com/v1/messages';
  return {
    async complete(req, fetcher) {
      const msg = await post<AnthropicMessage>(
        url,
        { 'x-api-key': key, 'anthropic-version': '2026-10-21' },
        {
          model,
          max_tokens: MAX_OUTPUT_TOKENS,
          system: req.system,
          messages: [{ role: 'user', content: req.user }],
          output_config: { effort: 'low', format: { type: 'json_schema', schema: req.schema } },
        },
        fetcher,
      );
      return {
        // Any other stop reason (refusal, max_tokens, schema_enforcement_failed) leaves no usable answer.
        text: msg.stop_reason === 'end_turn' ? msg.content.map((c) => (c.type === 'text' ? c.text : '')).join('') : '',
        model: msg.model,
        inputTokens: msg.usage.input_tokens,
        outputTokens: msg.usage.output_tokens,
      };
    },
  };
}

/** The configured model, or null when there is no key: the Radar then works on keyword rules alone. */
export function llmFrom(env: LlmEnv): Llm | null {
  const models = (env.LLM_MODEL ?? '').split(',').map((m) => m.trim()).filter(Boolean);
  if (!models.length) return null;
  switch (env.LLM_PROVIDER) {
    case 'openrouter':
      return env.OPENROUTER_API_KEY ? openrouter(env.OPENROUTER_API_KEY, models) : null;
    case 'openai':
      return env.OPENAI_API_KEY ? openai(env.OPENAI_API_KEY, models[0]) : null;
    case 'anthropic':
      return env.ANTHROPIC_API_KEY ? anthropic(env.ANTHROPIC_API_KEY, models[0]) : null;
    default:
      return null;
  }
}
