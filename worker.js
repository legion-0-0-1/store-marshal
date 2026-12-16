// Runs Store Marshal on Cloudflare Workers. Files in /public are served by Cloudflare directly.
import { createApi } from './src/api.js';

export default {
  async fetch(request, env) {
    if (env.LIMITER) {
      const visitor = request.headers.get('cf-connecting-ip') ?? 'unknown';
      const { success } = await env.LIMITER.limit({ key: visitor });
      if (!success) return Response.json({ error: 'Too many checks in a short time. Wait a minute and try again.' }, { status: 429 });
    }
    return createApi({ fetch: (...args) => fetch(...args), psiKey: env.PSI_KEY })(request);
  },
};
