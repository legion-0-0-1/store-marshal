// Runs the checks. Works with any `api` that can fetch pages, test links and run the speed test.
import { parsePage, absolute, fileName, handOff } from './html.js';
import { CHECKS } from './checks.js';

export class AuditError extends Error {}

const BAD_ADDRESS = 'That address isn’t valid. Use the form yoursite.com.';

export function normaliseSite(input) {
  const raw = String(input ?? '').trim();
  if (!raw) throw new AuditError('Enter a website address, like yoursite.com.');
  let url;
  try { url = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`); } catch { throw new AuditError(BAD_ADDRESS); }
  if (!/^(?:[a-z0-9-]+\.)+(?:[a-z]{2,}|xn--[a-z0-9-]+)$/i.test(url.hostname)) throw new AuditError(BAD_ADDRESS);
  return url.hostname.toLowerCase();
}

// Pages that any site should have. A link on the homepage counts first, then the addresses most sites use.
const BASICS = {
  contact: { paths: ['/contact', '/contact-us', '/pages/contact'], match: /\bcontact(?!less)|kontakt|contatt|contato|get in touch|customer (?:service|support|care)|help (?:cent|desk)|^support$/i },
  about: { paths: ['/about', '/about-us', '/pages/about'], match: /^about\b|\babout[ -_]?(?:us|me)\b|who we are|^our[ -_](?:story|team|company|mission)|über uns|ueber-uns|impressum|qui[eé]nes[ -]somos|^sobre\b|[àa][ -]propos|qui[ -]sommes|chi[ -]siamo|over[ -]ons/i },
  privacy: { paths: ['/privacy', '/privacy-policy', '/policies/privacy-policy'], match: /privacy|confidentialit|privacidad|privacidade|datenschutz|riservatezza/i },
};

// Sites can answer an automated visit with a "verify your connection" page. Auditing that
// page would produce nonsense, so it always counts as blocked.
const isBlocked = (res) => [202, 401, 403, 429, 430, 503].includes(res.status) || /_cf_chl_opt|<title>Just a moment\.\.\.<\/title>/.test(res.text);
const BLOCKED = 'This site is blocking automated visits. Wait a few minutes and try again, or check a different site.';

const spread = (list, n) => (list.length <= n ? list : Array.from({ length: n }, (_, i) => list[Math.floor((i * list.length) / n)]));
const readPage = (res, kind) => {
  const page = parsePage(res.text, res.url);
  return { ...page, robots: [page.robots, res.robots?.toLowerCase()].filter(Boolean).join(', '), path: new URL(res.url).pathname, kind };
};

// Some sites answer "fine" for pages that don't exist, so this address is tried as well.
const NOWHERE = '/store-marshal-page-that-does-not-exist';
async function tryAddresses(api, host, paths) {
  const status = new Map((await api.links(host, [...paths, NOWHERE])).map((r) => [r.path, r.status]));
  const honest = [404, 410].includes(status.get(NOWHERE));
  return paths.map((path) => ({ path, status: honest || status.get(path) !== 200 ? status.get(path) ?? 0 : 0 }));
}

const bare = (host) => host.replace(/^www\./, '');
// Pages that belong to one visitor, do something when opened, or aren't pages at all.
const PRIVATE = /^\/(?:[^/]+\/)?(?:cart|basket|bag|account|my-account|checkout|search|cdn|cdn-cgi|customer_authentication|localization|apps|password|login|log-in|signin|sign-in|signup|sign-up|signup_login|register|logout|log-out|signout|auth|oauth|admin|wp-admin|wp-login\.php|wp-json|api|feed|rss)(?:[/.]|$)/i;
const FILE = /\.(?!html?$|php$|aspx?$|jsp$)[a-z0-9]{2,5}$/i;

function internalLinks(page, host) {
  const found = new Map();
  for (const link of page.links) {
    const href = absolute(link.href, page.url);
    if (!href) continue;
    const u = new URL(href);
    // Addresses with a "?" often name one item in a database, and can't be tested without it.
    if (!/^https?:$/.test(u.protocol) || bare(u.host) !== bare(host) || u.search) continue;
    if (u.pathname === '/' || u.pathname === page.path || PRIVATE.test(u.pathname) || found.has(u.pathname)) continue;
    found.set(u.pathname, link.text);
  }
  return found;
}

// Picks pages from different parts of the site, so six blog posts don't speak for all of it.
function variety(paths, n) {
  const parts = new Map();
  for (const p of paths) { const part = p.split('/')[1]; parts.set(part, [...(parts.get(part) ?? []), p]); }
  const out = [], groups = [...parts.values()];
  for (let i = 0; out.length < n && groups.some((g) => g.length > i); i++) for (const g of groups) if (g[i] && out.length < n) out.push(g[i]);
  return out;
}

async function getPages(api, host, homePage) {
  const wanted = variety([...internalLinks(homePage, host).keys()].filter((p) => !FILE.test(p)), 6);
  // Three at a time, so a check never hits a site harder than a busy visitor would.
  const read = new Array(wanted.length);
  let next = 0, refused = 0;
  const reader = async () => {
    while (next < wanted.length) {
      const i = next++;
      try {
        const res = await api.page(host, wanted[i]);
        if (isBlocked(res)) refused++;
        else if (res.status === 200 && res.text && bare(new URL(res.url).host) === bare(host)) read[i] = readPage(res, 'page');
      } catch { refused++; }
    }
  };
  await Promise.all([reader(), reader(), reader()]);
  const seen = new Set();
  const pages = [homePage, ...read.filter(Boolean)].filter((p) => !seen.has(p.path) && seen.add(p.path));
  return Object.assign(pages, { refused });
}

// Reads robots.txt the way Google does: rules for Googlebot win over rules for everyone.
export function readRobots(text) {
  const groups = [], maps = [];
  let open = false;
  for (const raw of /<(?:!doctype|html)/i.test(text) ? [] : text.split(/\r?\n/)) {
    const [, key, value] = raw.replace(/#.*/, '').match(/^\s*([\w-]+)\s*:\s*(.*?)\s*$/) ?? [];
    if (!key) continue;
    const name = key.toLowerCase();
    if (name === 'sitemap') maps.push(value);
    else if (name === 'user-agent') {
      if (!open) groups.push({ agents: [], rules: [] });
      open = true;
      groups.at(-1).agents.push(value.toLowerCase());
    } else if (name === 'allow' || name === 'disallow') { open = false; groups.at(-1)?.rules.push([name, value]); }
  }
  const rulesFor = (agent) => groups.filter((g) => g.agents.includes(agent)).flatMap((g) => g.rules);
  const rules = groups.some((g) => g.agents.includes('googlebot')) ? rulesFor('googlebot') : rulesFor('*');
  return { blocksAll: rules.some(([k, v]) => k === 'disallow' && /^\/\*?$/.test(v)) && !rules.some(([k, v]) => k === 'allow' && v), sitemap: maps.find(Boolean) ?? '' };
}

async function getRobots(api, host) {
  const base = `https://${host}`;
  let found = { blocksAll: false, sitemap: '' };
  try {
    const res = await api.page(host, '/robots.txt');
    if (res.status === 200 && !isBlocked(res)) found = readRobots(res.text);
  } catch { /* the sitemap can still be looked for */ }
  if (found.sitemap) return { ...found, sitemap: absolute(found.sitemap, base) ?? base };
  try {
    const tried = await tryAddresses(api, host, ['/sitemap.xml', '/sitemap_index.xml', '/wp-sitemap.xml']), hit = tried.find((t) => t.status === 200);
    return { ...found, sitemap: hit ? base + hit.path : tried.every((t) => t.status === 404 || t.status === 410) ? '' : null };
  } catch { return { ...found, sitemap: null }; }
}

async function getLinks(api, host, homePage) {
  const internal = internalLinks(homePage, host), sample = spread([...internal.keys()], 24), status = new Map();
  for (let i = 0; i < sample.length; i += 12) for (const r of await api.links(host, sample.slice(i, i + 12))) status.set(r.path, r.status);

  const basics = {};
  for (const [key, { paths, match }] of Object.entries(BASICS)) {
    const direct = key === 'contact' && homePage.links.find((l) => /^(mailto|tel):/i.test(l.href));
    // Long link text is usually a headline that happens to contain the word.
    const links = homePage.links.filter((l) => l.href && l.href !== '#' && !/^(javascript|mailto|tel|sms|whatsapp):/i.test(l.href));
    const link = links.find((l) => l.text.length <= 40 && match.test(l.text.trim())) ?? links.find((l) => { const end = lastPart(l.href); return end.length <= 40 && match.test(end); });
    if (link) basics[key] = { status: 'found', path: absolute(link.href, homePage.url) ?? '/', label: link.text.length <= 40 ? link.text : '' };
    else if (direct) basics[key] = { status: 'found', path: '/', label: direct.text || 'Email or phone link' };
    else {
      const tried = await tryAddresses(api, host, paths), hit = tried.find((t) => t.status === 200);
      const sure = !homePage.shell && homePage.links.length > 2 && tried.every((t) => t.status === 404 || t.status === 410);
      basics[key] = hit ? { status: 'found', path: hit.path } : { status: sure ? 'missing' : 'unknown', path: paths[0] };
    }
  }
  return { basics, tested: sample.map((path) => ({ path, text: internal.get(path), status: status.get(path) ?? 0 })) };
}
function lastPart(href) {
  const end = href.replace(/[?].*$/, '').replace(/\/$/, '').split(/[/#]/).pop().replace(/\.\w+$/, '');
  try { return decodeURIComponent(end); } catch { return end; }
}

const TYPES = { Script: 'Scripts', Image: 'Images', Font: 'Fonts', Stylesheet: 'Styles', Document: 'Page code', Media: 'Video' };
const SUBPARTS = { timeToFirstByte: 'Waiting for the server', resourceLoadDelay: 'Finding the image', resourceLoadDuration: 'Downloading it', elementRenderDelay: 'Getting it on screen' };
const CATEGORIES = { performance: 'Performance', accessibility: 'Accessibility', 'best-practices': 'Best practices', seo: 'SEO' };

const clip = (text, n = 90) => { const t = String(text ?? '').replace(/\s+/g, ' ').trim(); return t.length > n ? `${t.slice(0, n - 1)}…` : t; };
// Names a page element the way a person would look for it: by its words, or by its code when it has none.
const element = ({ node = {} }, note) => ({ label: clip(node.nodeLabel && node.nodeLabel !== node.selector ? node.nodeLabel : node.snippet || node.selector) || 'Part of the page', note, code: clip(node.selector, 160) });

// Accepts a PageSpeed Insights response, or a local Lighthouse run wrapped in the same shape.
export function readSpeed(json) {
  const lh = json?.lighthouseResult, a = lh?.audits;
  if (!a || lh.runtimeError?.code) throw new AuditError('Lighthouse couldn’t load this site.');
  const num = (id) => (Number.isFinite(a[id]?.numericValue) ? a[id].numericValue : undefined);
  const items = (id) => (Array.isArray(a[id]?.details?.items) ? a[id].details.items : []);

  // Undefined when Lighthouse didn't run the test, which isn't the same as finding nothing.
  const failing = (ids, describe) => {
    const ran = ids.filter((id) => a[id] && !['error', 'manual'].includes(a[id].scoreDisplayMode));
    return ran.length ? ran.flatMap((id) => (a[id].score === 0 ? items(id) : []).map((i) => describe(i, id))) : undefined;
  };
  const savings = (id, label) => {
    if (!a[id] || a[id].scoreDisplayMode === 'error') return undefined;
    const list = items(id).filter((i) => i.wastedBytes > 0).sort((x, y) => y.wastedBytes - x.wastedBytes);
    return { bytes: list.reduce((n, i) => n + i.wastedBytes, 0), items: list.map((i) => ({ ...label(i), note: `${Math.round(i.wastedBytes / 1e3).toLocaleString('en')} KB to save` })) };
  };
  const file = (url) => ({ label: fileName(url) || url, url });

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
    field: Object.values(field).some(Boolean) ? { ...field, scope: json.loadingExperience.origin_fallback ? 'site' : 'homepage' } : null,
    frames: items('screenshot-thumbnails').map((f) => f.data).filter((d) => /^data:image\//.test(d)),
    shot: /^data:image\//.test(a['final-screenshot']?.details?.data) ? a['final-screenshot'].details.data : null,
    lcpElement: node ? { selector: String(node.selector ?? ''), snippet: String(node.snippet ?? '') } : null,
    lcpParts: parts.map((p) => ({ name: SUBPARTS[p.subpart] ?? p.label, ms: p.duration })).filter((p) => p.ms > 0),
    weight: { bytes: num('total-byte-weight') ?? 0, requests: items('network-requests').length, types: Object.values(types).filter((t) => t.bytes > 0).sort((x, y) => y.bytes - x.bytes) },
    thirdParties: items('third-parties-insight').map((t) => ({ name: String(t.entity?.text ?? t.entity ?? ''), bytes: t.transferSize || 0, ms: t.mainThreadTime || 0 })).filter((t) => t.name).sort((x, y) => y.ms - x.ms || y.bytes - x.bytes).slice(0, 12),
    found: {
      contrast: failing(['color-contrast'], (i) => { const said = i.node?.explanation ?? '', [, has, wants] = said.match(/contrast of ([\d.]+)[\s\S]*?ratio of ([\d.]+)/) ?? [], [, text, behind] = said.match(/foreground color: (#[\da-f]{3,8})\b, background color: (#[\da-f]{3,8})\b/i) ?? []; return { ...element(i, has ? `Contrast ${has}, needs ${wants}` : ''), colours: behind && [text, behind] }; }),
      names: failing(['button-name', 'link-name', 'label', 'select-name', 'input-button-name'], (i, id) => element(i, { 'button-name': 'Button', 'link-name': 'Link', 'input-button-name': 'Button' }[id] ?? 'Form field')),
      targets: failing(['target-size'], (i) => { const [, w, h] = i.node?.explanation?.match(/\(([\d.]+)px by ([\d.]+)px/) ?? []; return element(i, w ? `${Math.round(w)} by ${Math.round(h)} pixels` : ''); }),
      errors: failing(['errors-in-console'], (i) => ({ label: clip(i.description, 160) || 'Error without a message', note: i.sourceLocation?.url ? clip(fileName(i.sourceLocation.url) || new URL(i.sourceLocation.url).host, 60) : '' })),
    },
    images: savings('image-delivery-insight', (i) => { const src = i.url ?? i.node?.snippet?.match(/\bsrc="(https?:[^"]+)"/)?.[1]; return src ? file(src) : element(i); }),
    unused: savings('unused-javascript', (i) => file(i.url)),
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
  return Object.values(field).some(Boolean) ? { ...speed, field: { ...field, scope: 'site' } } : speed;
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
  if (!out.phone && !out.desktop) throw new AuditError('This site doesn’t have enough Chrome visitors for Google to publish its history.');
  return out;
}

const RANK = { high: 0, medium: 1, low: 2, unknown: 3, pass: 4 };
// Between equally serious problems, the two that visitors feel most come first.
const FIRST = ['speed.lcp', 'speed.inp'];
const tie = (r) => (FIRST.includes(r.id) ? 0 : 1);
export const byPriority = (results) => [...results].sort((a, b) => RANK[a.status] - RANK[b.status] || tie(a) - tie(b));

// "brand.com" may have no site of its own, or lead to a sign-in or checkout address while the real one is at "www.brand.com".
async function openSite(host, api) {
  let res, reason;
  try { res = await api.page(host, '/'); } catch (e) { reason = e; }
  const landed = res && new URL(res.url).host;
  if (res && (host.startsWith('www.') || !landed.endsWith(`.${host}`) || landed === `www.${host}`)) return res;
  if (!host.startsWith('www.')) {
    try {
      const www = await api.page(`www.${host}`, '/');
      if (!res || (www.status === 200 && new URL(www.url).host === `www.${host}`)) return www;
    } catch { /* no www address, so stay with the first answer */ }
  }
  if (!res) throw reason;
  return res;
}

export async function runAudit(input, api, emit = () => {}) {
  let res = await openSite(normaliseSite(input), api);
  const onward = res.status === 200 && handOff(res.text, res.url);
  if (onward) res = await api.page(new URL(onward).host, new URL(onward).pathname);
  const landed = new URL(res.url);
  if (isBlocked(res)) throw new AuditError(BLOCKED);
  if (res.status !== 200) throw new AuditError(`The homepage returned error ${res.status}. Check the address and try again.`);
  if (!/<[a-z][^>]*>/i.test(res.text)) throw new AuditError('That address doesn’t open a web page. Check it and try again.');

  const host = landed.host;
  emit({ type: 'site', host });
  const homePage = readPage(res, 'home');
  const data = { host, home: { ms: res.ms, page: homePage, headers: res.headers ?? null } };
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
        outcome = { status: 'unknown', headline: 'The site’s data was in a form we couldn’t read.', value: '' };
      }
      const result = { id: check.id, area: check.area, name: check.name, evidence: '', items: [], ...outcome };
      results.set(check.id, result);
      emit({ type: 'check', result });
    }
  };
  const task = async (name, work) => {
    try { data[name] = await work(); } catch (e) { failed[name] = e instanceof AuditError ? e.message : 'The site didn’t answer in time for this check.'; }
    settle(name);
  };

  const compile = (pending) => ({
    version: 4,
    host,
    checkedAt: new Date().toISOString(),
    // Names the sources still being measured, so an early look can say so.
    pending,
    results: CHECKS.map((c) => results.get(c.id) ?? { id: c.id, area: c.area, name: c.name, status: 'unknown', headline: 'Still being measured.', value: '', evidence: '', items: [], pending: true }),
    speed: data.speed ? { mobile: data.speed } : null,
    speedError: failed.speed ?? null,
    history: data.history ?? null,
    historyError: failed.history ?? null,
    basics: data.links?.basics ?? null,
    linkTest: (data.links?.tested ?? []).map(({ path, text, status }) => ({ path, text, status })),
    // What the site refused to show us. Anything above zero means the report is incomplete.
    refused: {
      pages: data.pages?.refused ?? 0,
      links: data.links?.tested.filter((l) => l.status === 0 || isBlocked({ status: l.status })).length ?? 0,
    },
    pages: (data.pages ?? [homePage]).map(({ path, kind, title, description, h1, schema, share, shell }) => ({ path, kind, title, description, h1: shell ? null : h1 > 0, schema: schema.length > 0, share: Boolean(share.title && share.image) })),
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
    task('pages', () => getPages(api, host, homePage)),
    task('robots', () => getRobots(api, host)),
    task('secure', () => api.secure(host)),
    task('links', () => getLinks(api, host, homePage)),
  ]);
  // The speed test takes far longer than the rest, so everything else can be read while it runs.
  if (!done.has('speed')) emit({ type: 'early', report: compile(['speed']) });
  await speed;

  return compile([]);
}
