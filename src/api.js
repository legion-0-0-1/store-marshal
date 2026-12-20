// The only server-side code. Browsers can't read other sites directly, so this fetches
// a site's public pages for them. Shared by server.js (your computer) and worker.js (Cloudflare).

const AGENT = 'Mozilla/5.0 (compatible; StoreMarshal/1.0; website audit)';
// Only pages and the small text files beside them, so this can't be used to fetch pictures or downloads.
const READABLE = /^(?:text\/(?:html|plain|xml)|application\/(?:xhtml\+xml|xml|rss\+xml))\b/i;
const MAX_BYTES = 8_000_000;

import { toPoint } from './stats.js';

class Refused extends Error {
  constructor(message, status = 400) { super(message); this.status = status; }
}

function assertPublicHost(host) {
  const ok = /^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+(?:[a-z]{2,}|xn--[a-z0-9-]+)$/i.test(host);
  if (!ok || /(^|\.)(localhost|local|internal|lan|home|corp|test|example|invalid|arpa|onion)$/i.test(host)) throw new Refused('Only public website addresses can be checked.');
}

function siteUrl(host, path) {
  assertPublicHost(host ?? '');
  if (typeof path !== 'string' || !path.startsWith('/') || path.startsWith('//') || path.length > 600) throw new Refused('That page can’t be checked.');
  const url = new URL(path, `https://${host}`);
  if (url.hostname !== host.toLowerCase()) throw new Refused('That page can’t be checked.');
  return url;
}

const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' } });

// `lighthouse` is optional: a function that runs the test on this machine when there is no Google key.
// Compares the whole key every time, so the time taken says nothing about how much of a guess was right.
function sameKey(given, key) {
  const a = new TextEncoder().encode(given), b = new TextEncoder().encode(key);
  let diff = a.length ^ b.length;
  for (let i = 0; i < b.length; i++) diff |= (a[i] ?? 0) ^ b[i];
  return diff === 0 && b.length > 0;
}

// `record` keeps one counted event. `stats` is { key, query(days) } for the private stats page.
export function createApi({ fetch, checkHost = async () => {}, psiKey = '', lighthouse, record, stats: counts }) {
  // Redirects are followed by hand so that every hop gets the same safety check.
  async function visit(url, method = 'GET') {
    const signal = AbortSignal.timeout(20_000);
    for (let hop = 0; hop < 6; hop++) {
      assertPublicHost(url.hostname);
      if (url.port || !/^https?:$/.test(url.protocol)) throw new Refused('Only public website addresses can be checked.');
      await checkHost(url.hostname);
      const started = performance.now();
      const res = await fetch(url.href, { method, redirect: 'manual', signal, headers: { 'user-agent': AGENT, accept: 'text/html,application/json;q=0.9,*/*;q=0.5', 'accept-language': 'en' } });
      const ms = performance.now() - started;
      const next = res.status >= 300 && res.status < 400 && res.headers.get('location');
      if (!next) return { res, url, ms };
      await res.body?.cancel();
      url = new URL(next, url);
    }
    throw new Refused('The site redirects too many times.', 502);
  }

  async function page(params) {
    const url = siteUrl(params.get('site'), params.get('path'));
    url.search = '';
    const got = await visit(url), type = got.res.headers.get('content-type');
    if (Number(got.res.headers.get('content-length')) > MAX_BYTES) { await got.res.body?.cancel(); throw new Refused('That page is too large to check.', 502); }
    const said = (name) => got.res.headers.get(name) ?? '';
    const safety = [['hsts', said('strict-transport-security')], ['frame', said('x-frame-options') || /frame-ancestors/i.test(said('content-security-policy'))], ['nosniff', /nosniff/i.test(said('x-content-type-options'))], ['referrer', said('referrer-policy')]];
    // Sent as plain text so a site's page can never run as a page on this site.
    const readable = !type || READABLE.test(type);
    if (!readable) await got.res.body?.cancel();
    return new Response(readable ? got.res.body : '', { headers: {
      'content-type': 'text/plain; charset=utf-8', 'x-content-type-options': 'nosniff', 'cache-control': 'no-store',
      'x-audit-status': String(got.res.status), 'x-audit-url': got.url.href, 'x-audit-ms': String(Math.round(got.ms)),
      'x-audit-safety': safety.filter(([, on]) => on).map(([name]) => name).join(','), 'x-audit-robots': said('x-robots-tag').replace(/[^\x20-\x7e]/g, '').slice(0, 200),
    } });
  }

  async function links(params) {
    const paths = params.getAll('path').slice(0, 14);
    const urls = paths.map((p) => siteUrl(params.get('site'), p));
    const out = new Array(urls.length);
    let next = 0;
    const worker = async () => {
      while (next < urls.length) {
        const i = next++;
        try {
          let { res } = await visit(urls[i], 'HEAD');
          if (res.status === 405 || res.status === 501) ({ res } = await visit(urls[i]));
          await res.body?.cancel();
          out[i] = { path: paths[i], status: res.status };
        } catch { out[i] = { path: paths[i], status: 0 }; }
      }
    };
    await Promise.all([worker(), worker(), worker()]);
    return json(out);
  }

  // Does the plain http address send visitors to the secure one?
  async function secure(params) {
    const url = siteUrl(params.get('site'), '/');
    url.protocol = 'http:';
    try {
      const got = await visit(url, 'HEAD');
      await got.res.body?.cancel();
      // An error page says nothing about what visitors get.
      return json({ upgrades: got.url.protocol === 'https:' ? true : got.res.ok ? false : null });
    } catch { return json({ upgrades: null }); }
  }

  async function speed(params, signal) {
    const target = siteUrl(params.get('site'), '/');
    const strategy = params.get('strategy') === 'desktop' ? 'desktop' : 'mobile';
    const local = async () => {
      await checkHost(target.hostname);
      try { return json(await lighthouse(target.href, strategy, signal)); } catch { return json({ error: 'Lighthouse couldn’t load this site.' }, 502); }
    };
    if (!psiKey && lighthouse) return local();
    const q = new URLSearchParams({ url: target.href, strategy });
    for (const c of ['performance', 'accessibility', 'best-practices', 'seo']) q.append('category', c);
    if (psiKey) q.set('key', psiKey);
    // Usually under a minute, but some sites need two. With a local test to fall back on, there's less reason to wait.
    const ask = () => fetch(`https://www.googleapis.com/pagespeedonline/v5/runPagespeed?${q}`, { signal: AbortSignal.timeout(lighthouse ? 100_000 : 180_000) });
    let res, reason = '';
    try {
      const started = performance.now();
      res = await ask();
      if (!res.ok) reason = (await res.text()).slice(0, 4000);
      // Google sometimes turns a test away at once and accepts it moments later. A slow failure isn't worth repeating.
      if ((res.status === 429 || res.status >= 500) && !/per ?day/i.test(reason) && performance.now() - started < 15_000) {
        await new Promise((r) => setTimeout(r, 2000));
        res = await ask();
        reason = res.ok ? '' : (await res.text()).slice(0, 4000);
      }
    } catch (e) {
      if (lighthouse) return local();
      return json({ error: e.name === 'TimeoutError' ? 'Google’s speed test took too long on this site. This happens with some sites. Try again later.' : 'We couldn’t reach Google’s speed test. Try again in a minute.' }, 502);
    }
    if (res.ok) return new Response(res.body, { headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
    if (lighthouse) return local();
    if (!psiKey) return json({ error: 'Google’s speed test isn’t set up on this site yet.' }, 503);
    if (res.status === 429) return json({ error: /per ?day/i.test(reason) ? 'Google’s speed test has reached today’s limit. Try again tomorrow.' : 'Google’s speed test is busy. Try again in a minute.' }, 503);
    if (/API key/i.test(reason)) return json({ error: 'The Google speed test key isn’t working.' }, 503);
    return json({ error: 'Google’s speed test couldn’t load this site.' }, 502);
  }

  // Weekly history of what real Chrome visitors experienced, from the Chrome UX Report.
  async function history(params) {
    const origin = siteUrl(params.get('site'), '/').origin;
    if (!psiKey) return json({ error: 'Visitor history needs a free Google key, which this site doesn’t have yet.' }, 503);
    const ask = async (body) => {
      const res = await fetch(`https://chromeuxreport.googleapis.com/v1/records:queryHistoryRecord?key=${encodeURIComponent(psiKey)}`, {
        method: 'POST', signal: AbortSignal.timeout(20_000), headers: { 'content-type': 'application/json' }, body: JSON.stringify({ origin, collectionPeriodCount: 40, ...body }),
      });
      if (res.ok) return res.text();
      await res.body?.cancel();
      if (res.status === 404) return 'null'; // Not enough visitors for Google to publish.
      throw new Refused(res.status === 429 ? 'Google’s visitor history is busy. Try again in a minute.' : 'The Google key isn’t set up for the Chrome UX Report API.', 503);
    };
    const metrics = ['largest_contentful_paint', 'interaction_to_next_paint', 'cumulative_layout_shift', 'first_contentful_paint', 'experimental_time_to_first_byte', 'round_trip_time', 'navigation_types'];
    const [phone, desktop, all] = await Promise.all([ask({ formFactor: 'PHONE', metrics }), ask({ formFactor: 'DESKTOP', metrics }), ask({ metrics: ['form_factors'] })]);
    // Passed on as received, because unpacking it would use up processing time on the free hosting plan.
    return new Response(`{"phone":${phone},"desktop":${desktop},"all":${all}}`, { headers: { 'content-type': 'application/json', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' } });
  }

  // One thing a visitor did, sent by the browser. Bad events are dropped quietly; nobody needs telling.
  async function event(params, signal, request) {
    const text = await request.text();
    let point = null;
    try { point = text.length <= 1000 && toPoint(JSON.parse(text), request.cf?.country ?? ''); } catch { /* not an event */ }
    if (!point) return json({ error: 'Not an event.' }, 400);
    try { await record?.(point); } catch { /* counting must never break the site */ }
    return new Response(null, { status: 204 });
  }

  // The counts for the private stats page, for the owner's key only.
  async function stats(params, signal, request) {
    if (!counts?.key) return json({ error: 'The stats page isn’t set up yet. SETUP.md, part 6, explains how.' }, 503);
    if (!sameKey((request.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, ''), counts.key)) return json({ error: 'That stats key isn’t right.' }, 401);
    const days = [1, 7, 30, 90].includes(Number(params.get('days'))) ? Number(params.get('days')) : 7;
    try { return json({ days, ...(await counts.query(days)) }); } catch (e) {
      // Only the owner sees this, so Cloudflare's own words are passed on to make the problem easy to fix.
      const said = e.detail ? ` ${e.detail}` : '';
      return json({ error: e.message === 'token' ? `Cloudflare turned down the API token or account ID. Check that CF_ACCOUNT_ID is right and the token has Account Analytics: Read.${said}` : `The stats didn’t load.${said || ' Try again in a minute.'}` }, 502);
    }
  }

  const routes = { '/api/page': page, '/api/links': links, '/api/secure': secure, '/api/speed': speed, '/api/history': history, '/api/stats': stats };
  const posts = { '/api/event': event };

  return async function handle(request) {
    const url = new URL(request.url);
    const route = routes[url.pathname] ?? posts[url.pathname];
    if (!route) return json({ error: 'Not found.' }, 404);
    if (request.method !== (posts[url.pathname] ? 'POST' : 'GET')) return json({ error: 'Not allowed.' }, 405);
    // Keeps other websites from using this as their own free proxy.
    const site = request.headers.get('sec-fetch-site');
    if (site !== 'same-origin') return json({ error: 'Open the site to run a check.' }, 403);
    try {
      return await route(url.searchParams, request.signal, request);
    } catch (e) {
      if (e instanceof Refused) return json({ error: e.message }, e.status);
      return json({ error: e.name === 'TimeoutError' ? 'The site took too long to answer.' : 'We couldn’t reach that site over a secure connection. Check the address and try again.' }, 502);
    }
  };
}
