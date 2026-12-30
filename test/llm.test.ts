import { describe, expect, it } from 'vitest';
import { llmFrom, type LlmEnv } from '../src/llm';

const req = { system: 's', user: 'u', schemaName: 'x', schema: { type: 'object' } };

async function call(env: LlmEnv, response: unknown) {
  let sent: { url: string; headers: Headers; body: Record<string, unknown> } | undefined;
  const fetcher = (async (url: string, init: RequestInit) => {
    sent = { url, headers: new Headers(init.headers), body: JSON.parse(init.body as string) };
    return Response.json(response);
  }) as unknown as typeof fetch;
  const result = await llmFrom(env)!.complete(req, fetcher);
  return { result, sent: sent! };
}

const chat = { model: 'answered', choices: [{ message: { content: '{}' } }], usage: { prompt_tokens: 5, completion_tokens: 2 } };

describe('LLM providers', () => {
  it('Should_RequireSchemaSupport_When_ProviderIsOpenRouter', async () => {
    const { result, sent } = await call({ LLM_PROVIDER: 'openrouter', LLM_MODEL: 'a:free, b:free', OPENROUTER_API_KEY: 'k' }, chat);
    expect(sent.url).toBe('https://openrouter.ai/api/v1/chat/completions');
    expect(sent.headers.get('authorization')).toBe('Bearer k');
    expect(sent.body).toMatchObject({ model: 'a:free', provider: { require_parameters: true } });
    expect(result).toEqual({ text: '{}', model: 'answered', inputTokens: 5, outputTokens: 2 });
  });

  describe('routing between models', () => {
    const run = async (statuses: number[]) => {
      const tried: string[] = [];
      const fetcher = (async (_url: string, init: RequestInit) => {
        tried.push(JSON.parse(init.body as string).model);
        const status = statuses[tried.length - 1];
        return status === 200 ? Response.json(chat) : new Response('no', { status });
      }) as unknown as typeof fetch;
      const llm = llmFrom({ LLM_PROVIDER: 'openrouter', LLM_MODEL: 'a,b,c', OPENROUTER_API_KEY: 'k' })!;
      const outcome = await llm.complete(req, fetcher).then(() => 'ok', (e: { status: number }) => e.status);
      return { tried, outcome };
    };

    it('Should_TryTheNextModel_When_OneIsRetiredOrRateLimited', async () => {
      expect(await run([400, 429, 200])).toEqual({ tried: ['a', 'b', 'c'], outcome: 'ok' });
    });

    it('Should_Fail_When_EveryModelFails', async () => {
      expect(await run([400, 429, 503])).toEqual({ tried: ['a', 'b', 'c'], outcome: 503 });
    });

    it('Should_KeepTheBestAnswer_When_NoModelGivesAGoodOne', async () => {
      const llm = llmFrom({ LLM_PROVIDER: 'openrouter', LLM_MODEL: 'a,b,c,d', OPENROUTER_API_KEY: 'k' })!;
      const grades = { a: 0, b: 1, c: 1 } as Record<string, 0 | 1 | 2>;
      const fetcher = (async (_url: string, init: RequestInit) => {
        const { model } = JSON.parse(init.body as string);
        return model === 'd' ? new Response('no', { status: 429 }) : Response.json({ model, choices: [{ message: { content: model } }] });
      }) as unknown as typeof fetch;
      expect((await llm.complete(req, fetcher, (text) => grades[text])).model).toBe('b');
    });

    it('Should_StopAtOnce_When_TheKeyIsRefused', async () => {
      expect(await run([401])).toEqual({ tried: ['a'], outcome: 401 });
    });
  });

  it('Should_ThrowRetryableError_When_OpenRouterAnswers200WithAnError', async () => {
    const env = { LLM_PROVIDER: 'openrouter', LLM_MODEL: 'a', OPENROUTER_API_KEY: 'k' };
    await expect(call(env, { error: { code: 429, message: 'busy' } })).rejects.toMatchObject({ status: 429, retryable: true });
  });

  it('Should_UseStrictJsonSchema_When_ProviderIsOpenAI', async () => {
    const { sent } = await call({ LLM_PROVIDER: 'openai', LLM_MODEL: 'm', OPENAI_API_KEY: 'k' }, chat);
    expect(sent.url).toBe('https://api.openai.com/v1/chat/completions');
    expect(sent.body).toMatchObject({ response_format: { type: 'json_schema', json_schema: { strict: true } } });
  });

  it('Should_UseOutputConfigAndSkipThinking_When_ProviderIsAnthropic', async () => {
    const msg = { model: 'm', stop_reason: 'end_turn', content: [{ type: 'thinking' }, { type: 'text', text: '{}' }], usage: { input_tokens: 5, output_tokens: 2 } };
    const env = { LLM_PROVIDER: 'anthropic', LLM_MODEL: 'm', ANTHROPIC_API_KEY: 'k' };
    const { result, sent } = await call(env, msg);
    expect(sent.headers.get('x-api-key')).toBe('k');
    expect(sent.body).toMatchObject({ system: 's', output_config: { format: { type: 'json_schema' } } });
    expect(result.text).toBe('{}');

    expect((await call(env, { ...msg, stop_reason: 'refusal' })).result.text).toBe('');
  });

  it('Should_BeOff_When_KeyOrModelIsMissing', () => {
    expect(llmFrom({ LLM_PROVIDER: 'openai', LLM_MODEL: 'm', OPENROUTER_API_KEY: 'k' })).toBeNull();
    expect(llmFrom({ LLM_PROVIDER: 'openai', OPENAI_API_KEY: 'k' })).toBeNull();
  });
});
