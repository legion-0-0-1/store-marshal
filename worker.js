// Runs Store Marshal on Cloudflare Workers. Files in /public are served by Cloudflare directly.
import { createApi } from './src/api.js';
import { analyticsEngine } from './src/stats.js';

export default {
  async fetch(request, env) {
    if (env.LIMITER) {
      const visitor = request.headers.get('cf-connecting-ip') ?? 'unknown';
      const { success } = await env.LIMITER.limit({ key: visitor });
      if (!success) return Response.json({ error: 'Too many checks in a short time. Wait a minute and try again.' }, { status: 429 });
    }
    // The stats page needs all three secrets (SETUP.md, part 6). Counting needs only the EVENTS binding in wrangler.jsonc.
    const stats = env.STATS_KEY && env.CF_ACCOUNT_ID && env.CF_API_TOKEN
      ? { key: env.STATS_KEY, query: analyticsEngine({ account: env.CF_ACCOUNT_ID, token: env.CF_API_TOKEN, fetch: (...args) => fetch(...args) }) } : null;
    return createApi({ fetch: (...args) => fetch(...args), psiKey: env.PSI_KEY, record: env.EVENTS && ((point) => env.EVENTS.writeDataPoint(point)), stats })(request);
  },
};
