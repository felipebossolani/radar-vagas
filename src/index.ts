import { api } from './api';
import { enqueueBoards, handleBatch, type CrawlMessage } from './crawl';

export default {
  // Static files in public/ are served before this; only /api/* reaches the Worker.
  fetch: api.fetch,

  async scheduled(_controller, env) {
    await enqueueBoards(env);
  },

  async queue(batch, env) {
    await handleBatch(batch, env, fetch);
  },
} satisfies ExportedHandler<Env, CrawlMessage>;
