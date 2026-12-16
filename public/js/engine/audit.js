// Runs the checks. Works with any `api` that can fetch pages, test links and run the speed test.
import { parsePage, absolute } from './html.js';
import { CHECKS, toProduct } from './checks.js';

export class AuditError extends Error {}

const BAD_ADDRESS = 'That address isn’t valid. Use the form yourstore.com.';

export function normaliseStore(input) {
  const raw = String(input ?? '').trim();
  if (!raw) throw new AuditError('Enter a store address, like yourstore.com.');
  let url;
  try { url = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`); } catch { throw new AuditError(BAD_ADDRESS); }
  if (!/^(?:[a-z0-9-]+\.)+(?:[a-z]{2,}|xn--[a-z0-9-]+)$/i.test(url.hostname)) throw new AuditError(BAD_ADDRESS);
  return url.hostname.toLowerCase();
}

const POLICIES = {
  returns: { path: '/policies/refund-policy', match: /refund|return|exchange|retour|rembours|devoluc|reembolso|r[üu]ckgabe|widerruf|\breso\b|rimbors/i },
  shipping: { path: '/policies/shipping-policy', match: /shipping|delivery|livraison|env[ií]o|versand|lieferung|spedizion|verzend/i },
  privacy: { path: '/policies/privacy-policy', match: /privacy|confidentialit|privacidad|datenschutz/i },
  contact: { path: '/pages/contact', match: /contact|kontakt|contatt|get in touch|customer (?:service|support|care)|help cent/i },
};

// Stores can answer an automated visit with a "verify your connection" page. Auditing that
// page would produce nonsense, so it always counts as blocked.
const isBlocked = (res) => [401, 403, 429, 430, 503].includes(res.status) || /_cf_chl_opt/.test(res.text);
const BLOCKED = 'This store is blocking automated visits. Wait a few minutes and try again, or check a different store.';

const spread = (list, n) => (list.length <= n ? list : Array.from({ length: n }, (_, i) => list[Math.floor((i * list.length) / n)]));
const readPage = (res, kind) => ({ ...parsePage(res.text, res.url), path: new URL(res.url).pathname, kind });

async function getProducts(api, host) {
  const list = [];
  let capped = false;
  for (let page = 1; page <= 4; page++) {
    const res = await api.page(host, `/products.json?limit=250&page=${page}`);
    if (isBlocked(res) && !list.length) throw new AuditError('The store blocked our request for its product list.');
    let batch;
    try { batch = JSON.parse(res.text).products; } catch { /* handled below */ }
    if (res.status !== 200 || !Array.isArray(batch)) {
      if (list.length) { capped = true; break; }
      throw new AuditError('This store doesn’t share its public product list.');
    }
    list.push(...batch.map(toProduct));
    if (batch.length < 250) break;
    capped = page === 4;
  }
  if (!list.length) throw new AuditError('No published products were found.');
  return { list, capped };
}

function internalLinks(page, host) {
  const found = new Map();
  for (const link of page.links) {
    const href = absolute(link.href, page.url);
    if (!href) continue;
    const u = new URL(href);
    if (/^https?:$/.test(u.protocol) && u.host === host && !found.has(u.pathname)) found.set(u.pathname, link.text);
  }
  return found;
}

async function getPages(api, host, homePage, products) {
  const collections = [...internalLinks(homePage, host).keys()].filter((p) => /^\/collections\/[^/]+$/.test(p)).slice(0, 2);
  const wanted = [
    ...spread(products?.list ?? [], 6).map((p) => [`/products/${p.handle}`, 'product']),
    ...collections.map((p) => [p, 'collection']),
  ];
  // Three at a time, so a check never hits a store harder than a busy visitor would.
  const read = new Array(wanted.length);
  let next = 0, refused = 0;
  const reader = async () => {
    while (next < wanted.length) {
      const i = next++, [path, kind] = wanted[i];
      try {
        const res = await api.page(host, path);
        if (isBlocked(res)) refused++;
        else if (res.status === 200) read[i] = readPage(res, kind);
      } catch { refused++; }
    }
  };
  await Promise.all([reader(), reader(), reader()]);
  const seen = new Set();
  const pages = [homePage, ...read.filter(Boolean)].filter((p) => !seen.has(p.path) && seen.add(p.path));
  return Object.assign(pages, { refused });
}

async function getLinks(api, host, homePage) {
  const internal = internalLinks(homePage, host);
  const skip = /^\/(?:$|cart|account|checkout|search|cdn|customer_authentication|localization|apps|password)(?:\/|$)/;
  const sample = spread([...internal.keys()].filter((p) => p !== '/' && !skip.test(p)), 24);
  const wanted = [...new Set([...sample, ...Object.values(POLICIES).map((p) => p.path)])];
  const status = new Map();
  for (let i = 0; i < wanted.length; i += 14) {
    for (const r of await api.links(host, wanted.slice(i, i + 14))) status.set(r.path, r.status);
  }

  const policies = {};
  for (const [key, { path, match }] of Object.entries(POLICIES)) {
    const code = status.get(path);
    const direct = key === 'contact' && homePage.links.find((l) => /^(mailto|tel):/i.test(l.href));
    const link = homePage.links.find((l) => l.href && !/^(#|javascript:)/i.test(l.href) && !/\/(products|collections|blogs)\//.test(l.href) && (match.test(l.text) || match.test(l.href)));
    if (code === 200) policies[key] = { status: 'found', path };
    else if (direct) policies[key] = { status: 'found', path: '/', label: direct.text || 'Email or phone link' };
    else if (link) policies[key] = { status: 'found', path: absolute(link.href, homePage.url) ?? path, label: link.text };
    else policies[key] = { status: code === 404 || code === 410 ? 'missing' : 'unknown', path };
  }
  return { policies, tested: sample.map((path) => ({ path, text: internal.get(path), status: status.get(path) ?? 0 })) };
}

const TYPES = { Script: 'Scripts', Image: 'Images', Font: 'Fonts', Stylesheet: 'Styles', Document: 'Page code', Media: 'Video' };
const SUBPARTS = { timeToFirstByte: 'Waiting for the server', resourceLoadDelay: 'Finding the image', resourceLoadDuration: 'Downloading it', elementRenderDelay: 'Getting it on screen' };
const CATEGORIES = { performance: 'Performance', accessibility: 'Accessibility', 'best-practices': 'Best practices', seo: 'SEO' };

// Accepts a PageSpeed Insights response, or a local Lighthouse run wrapped in the same shape.
export function readSpeed(json) {
  const lh = json?.lighthouseResult, a = lh?.audits;
  if (!a || lh.runtimeError?.code) throw new AuditError('Lighthouse couldn’t load this store.');
  const num = (id) => (Number.isFinite(a[id]?.numericValue) ? a[id].numericValue : undefined);
  const items = (id) => (Array.isArray(a[id]?.details?.items) ? a[id].details.items : []);

  const raw = json.loadingExperience?.metrics ?? {};
  const visitors = (id, scale = 1) => {
    const m = raw[id];
    return Number.isFinite(m?.percentile) ? { p75: m.percentile / scale, share: (m.distributions ?? []).map((d) => d.proportion) } : undefined;
  };
  const field = {
    lcp: visitors('LARGEST_CONTENTFUL_PAINT_MS'), inp: visitors('INTERACTION_TO_NEXT_PAINT'), cls: visitors('CUMULATIVE_LAYOUT_SHIFT_SCORE', 100),
    fcp: visitors('FIRST_CONTENTFUL_PAINT_MS'), ttfb: visitors('EXPERIMENTAL_TIME_TO_FIRST_BYTE'),
  };

  const types = {};
  for (const r of items('network-requests')) {
    const name = TYPES[r.resourceType] ?? 'Other';
    types[name] ??= { name, bytes: 0, files: 0 };
    types[name].bytes += r.transferSize || 0;
    types[name].files++;
  }
  const breakdown = items('lcp-breakdown-insight');
  const parts = breakdown.find((i) => i.type === 'table')?.items ?? [];
  const node = breakdown.find((i) => i.type === 'node');
  const seen = new Set();

  return {
    source: json.local ? 'local' : 'google',
    version: lh.lighthouseVersion ?? '',
    scores: Object.entries(CATEGORIES).filter(([id]) => Number.isFinite(lh.categories?.[id]?.score)).map(([id, name]) => ({ id, name, score: Math.round(lh.categories[id].score * 100) })),
    lab: {
      fcp: num('first-contentful-paint'), lcp: num('largest-contentful-paint'), cls: num('cumulative-layout-shift'), tbt: num('total-blocking-time'), si: num('speed-index'),
      ttfb: items('metrics')[0]?.timeToFirstByte ?? num('server-response-time'),
    },
    field: Object.values(field).some(Boolean) ? { ...field, scope: json.loadingExperience.origin_fallback ? 'store' : 'homepage' } : null,
    frames: items('screenshot-thumbnails').map((f) => f.data).filter((d) => /^data:image\//.test(d)),
    shot: /^data:image\//.test(a['final-screenshot']?.details?.data) ? a['final-screenshot'].details.data : null,
    lcpElement: node ? { selector: String(node.selector ?? ''), snippet: String(node.snippet ?? '') } : null,
    lcpParts: parts.map((p) => ({ name: SUBPARTS[p.subpart] ?? p.label, ms: p.duration })).filter((p) => p.ms > 0),
    weight: { bytes: num('total-byte-weight') ?? 0, requests: items('network-requests').length, types: Object.values(types).filter((t) => t.bytes > 0).sort((x, y) => y.bytes - x.bytes) },
    thirdParties: items('third-parties-insight').map((t) => ({ name: String(t.entity?.text ?? t.entity ?? ''), bytes: t.transferSize || 0, ms: t.mainThreadTime || 0 })).filter((t) => t.name).sort((x, y) => y.ms - x.ms || y.bytes - x.bytes).slice(0, 12),
    waterfall: items('network-requests').filter((r) => r.networkEndTime > r.networkRequestTime).sort((x, y) => x.networkRequestTime - y.networkRequestTime).slice(0, 60).map((r) => ({ url: r.url, type: TYPES[r.resourceType] ?? 'Other', start: r.networkRequestTime, end: r.networkEndTime, bytes: r.transferSize || 0 })),
    flagged: Object.entries(CATEGORIES).flatMap(([id, category]) => (lh.categories?.[id]?.auditRefs ?? []).map((ref) => a[ref.id] && { ...a[ref.id], category }))
      .filter((x) => x && x.score !== null && x.score < 0.9 && !['manual', 'notApplicable', 'error'].includes(x.scoreDisplayMode) && !seen.has(x.id) && seen.add(x.id))
      .map((x) => ({ id: x.id, title: String(x.title), category: x.category, detail: String(x.displayValue ?? '') })),
  };
}

// Google is removing real-visitor data from its speed test, so the visitor history fills the gap.
export function withVisitors(speed, history) {
  if (speed.field || !history) return speed;
  const latest = (list) => list?.findLast((v) => v !== null);
  const field = Object.fromEntries(['lcp', 'inp', 'cls', 'fcp', 'ttfb'].map((k) => {
    const m = history.metrics[k], p75 = latest(m?.p75);
    return [k, p75 === undefined ? undefined : { p75, share: m.share.map((s) => latest(s) ?? 0) }];
  }));
  return Object.values(field).some(Boolean) ? { ...speed, field: { ...field, scope: 'store' } } : speed;
}

const CRUX = { lcp: 'largest_contentful_paint', inp: 'interaction_to_next_paint', cls: 'cumulative_layout_shift', fcp: 'first_contentful_paint', ttfb: 'experimental_time_to_first_byte', rtt: 'round_trip_time' };

// Accepts { phone, desktop, all }, each a record from Google's CrUX History API or null.
export function readHistory(json) {
  const value = (v) => (v === null || v === undefined || v === 'NaN' || !Number.isFinite(Number(v)) ? null : Number(v));
  const latest = (metric) => {
    const parts = Object.entries(metric?.fractionTimeseries ?? {}).map(([k, f]) => [k, (f.fractions ?? []).map(value).findLast((v) => v !== null)]).filter(([, v]) => v !== undefined);
    return parts.length ? Object.fromEntries(parts) : null;
  };
  const device = (raw) => {
    const record = raw?.record;
    if (!record) return null;
    const metrics = {};
    for (const [key, name] of Object.entries(CRUX)) {
      const m = record.metrics?.[name];
      const p75 = (m?.percentilesTimeseries?.p75s ?? []).map(value);
      if (p75.some((v) => v !== null)) metrics[key] = { p75, share: (m.histogramTimeseries ?? []).map((b) => b.densities.map(value)) };
    }
    const day = ({ year, month, day: d }) => `${year}-${String(month).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    return { weeks: (record.collectionPeriods ?? []).map((p) => day(p.lastDate)), metrics, arrivals: latest(record.metrics?.navigation_types) };
  };
  const out = { phone: device(json?.phone), desktop: device(json?.desktop), devices: latest(json?.all?.record?.metrics?.form_factors) };
  if (!out.phone && !out.desktop) throw new AuditError('This store doesn’t have enough Chrome visitors for Google to publish its history.');
  return out;
}

const RANK = { high: 0, medium: 1, low: 2, unknown: 3, pass: 4 };
// Between equally serious problems, the two that shoppers feel most come first.
const FIRST = ['speed.lcp', 'speed.inp'];
const tie = (r) => (FIRST.includes(r.id) ? 0 : 1);
export const byPriority = (results) => [...results].sort((a, b) => RANK[a.status] - RANK[b.status] || tie(a) - tie(b));

const issuesOf = (p) => [
  !p.words && 'No description',
  p.words > 0 && p.words < 20 && 'Short description',
  !p.images && 'No photo',
  p.soldOut && 'Sold out',
].filter(Boolean);

const SHOPIFY = /cdn\.shopify\.com|\/cdn\/shop\/|Shopify\.(theme|shop)\b/;

// Some large brands send "brand.com" to a bare checkout address and keep the real shop on "www.brand.com".
async function openStore(host, api) {
  const res = await api.page(host, '/'), landed = new URL(res.url).host;
  if (host.startsWith('www.') || !landed.endsWith(`.${host}`) || landed === `www.${host}`) return res;
  try {
    const www = await api.page(`www.${host}`, '/');
    if (www.status === 200 && new URL(www.url).host === `www.${host}` && SHOPIFY.test(www.text)) return www;
  } catch { /* no www address, so stay with the first one */ }
  return res;
}

export async function runAudit(input, api, emit = () => {}) {
  const res = await openStore(normaliseStore(input), api);
  const landed = new URL(res.url);
  if (/^\/password\b/.test(landed.pathname)) throw new AuditError('This store is password protected, so its pages can’t be checked.');
  if (isBlocked(res)) throw new AuditError(BLOCKED);
  if (res.status !== 200) throw new AuditError(`The store’s homepage returned error ${res.status}. Check the address and try again.`);
  if (!SHOPIFY.test(res.text)) throw new AuditError('This doesn’t look like a Shopify store. Check the address and try again.');

  const host = landed.host;
  emit({ type: 'store', host });
  const homePage = readPage(res, 'home');
  const data = { host, home: { ms: res.ms, page: homePage } };
  const failed = {}, done = new Set(), results = new Map();

  // A check runs as soon as everything it needs has arrived, so results appear one by one.
  const settle = (name) => {
    done.add(name);
    for (const check of CHECKS) {
      if (results.has(check.id) || !check.needs.every((n) => done.has(n))) continue;
      const broken = check.needs.find((n) => failed[n]);
      let outcome;
      try {
        outcome = broken ? { status: 'unknown', headline: failed[broken], value: '' } : check.run(data);
      } catch {
        outcome = { status: 'unknown', headline: 'The store’s data was in a form we couldn’t read.', value: '' };
      }
      const result = { id: check.id, area: check.area, name: check.name, evidence: '', items: [], ...outcome };
      results.set(check.id, result);
      emit({ type: 'check', result });
    }
  };
  const task = async (name, work) => {
    try { data[name] = await work(); } catch (e) { failed[name] = e instanceof AuditError ? e.message : 'The store didn’t answer in time for this check.'; }
    settle(name);
  };

  const compile = (pending) => ({
    version: 3,
    host,
    checkedAt: new Date().toISOString(),
    // Names the sources still being measured, so an early look can say so.
    pending,
    results: CHECKS.map((c) => results.get(c.id) ?? { id: c.id, area: c.area, name: c.name, status: 'unknown', headline: 'Still being measured.', value: '', evidence: '', items: [], pending: true }),
    catalogue: data.products ? { capped: data.products.capped, products: data.products.list.map((p) => ({ title: p.title, handle: p.handle, issues: issuesOf(p) })) } : null,
    speed: data.speed ? { mobile: data.speed } : null,
    speedError: failed.speed ?? null,
    history: data.history ?? null,
    historyError: failed.history ?? null,
    policies: data.links?.policies ?? null,
    linkTest: (data.links?.tested ?? []).map(({ path, text, status }) => ({ path, text, status })),
    // What the store refused to show us. Anything above zero means the report is incomplete.
    refused: {
      pages: data.pages?.refused ?? 0,
      links: data.links?.tested.filter((l) => l.status === 0 || isBlocked({ status: l.status })).length ?? 0,
    },
    pages: (data.pages ?? [homePage]).map(({ path, kind, title, description, h1, schema }) => ({ path, kind, title, description, h1: h1 > 0, schema: schema.some((t) => /(^|\/)Product(Group)?$/.test(t)) })),
  });

  settle('home');
  const history = task('history', async () => readHistory(await api.history(host)));
  const speed = task('speed', async () => {
    const result = readSpeed(await api.speed(host));
    await history;
    return withVisitors(result, data.history?.phone);
  });
  await Promise.all([
    history,
    task('products', () => getProducts(api, host)).then(() => task('pages', () => getPages(api, host, homePage, data.products))),
    task('links', () => getLinks(api, host, homePage)),
  ]);
  // The speed test takes far longer than the rest, so everything else can be read while it runs.
  if (!done.has('speed')) emit({ type: 'early', report: compile(['speed']) });
  await speed;

  return compile([]);
}
