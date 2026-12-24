import { api } from './api';
import { checkAlerts } from './alerts';
import { enqueueBoards, enqueueExtraction, handleBatch, type CrawlMessage } from './crawl';
import { llmFrom } from './llm';

export default {
  // Static files in public/ are served before this; only /api/* reaches the Worker.
  fetch: api.fetch,

  async scheduled(_controller, env) {
    // An alert that fails to send must not stop the crawl.
    await checkAlerts(env, llmFrom(env) !== null, fetch).catch((err) => console.error(JSON.stringify({ event: 'alert.error', error: String(err) })));
    await enqueueBoards(env);
    await enqueueExtraction(env);
  },

  async queue(batch, env) {
    await handleBatch(batch, env, fetch);
  },
} satisfies ExportedHandler<Env, CrawlMessage>;
