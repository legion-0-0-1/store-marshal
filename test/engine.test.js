import test from 'node:test';
import assert from 'node:assert/strict';
import { parsePage, wordCount, fileName, decode } from '../public/js/engine/html.js';
import { runAudit, normaliseStore, readSpeed, readHistory, withVisitors, AuditError } from '../public/js/engine/audit.js';
import { CHECKS, rate, direction } from '../public/js/engine/checks.js';
import { sampleReport, sampleHistory } from '../public/js/sample.js';
import { createApi } from '../src/api.js';

const shell = (title, body = '', head = '') => `<html><head><title>${title}</title><meta name="description" content="About ${title}">${head}</head><body><h1>${title}</h1><img src="/cdn/shop/mug-1.jpg" alt="A mug"><script src="https://cdn.shopify.com/a.js"></script>${body}</body></html>`;
const long = 'word '.repeat(40);
const product = (n, over = {}) => ({ title: `Mug ${n}`, handle: `mug-${n}`, body_html: `<p>${long}</p>`, images: [{ src: `https://cdn.shopify.com/mug-${n}.jpg` }, { src: 'https://cdn.shopify.com/b.jpg' }], variants: [{ available: true }], ...over });
const ld = '<script type="application/ld+json">{"@type":"Product"}</script>';

// A store whose real visitors have had the same good experience for 40 weeks.
function steady() {
  const flat = (v) => ({ percentilesTimeseries: { p75s: Array(40).fill(v) }, histogramTimeseries: [0.9, 0.07, 0.03].map((d) => ({ densities: Array(40).fill(d) })) });
  const record = { record: { collectionPeriods: Array(40).fill({ lastDate: { year: 2026, month: 12, day: 12 } }), metrics: { largest_contentful_paint: flat(1900), interaction_to_next_paint: flat(150), cumulative_layout_shift: flat('0.05'), navigation_types: { fractionTimeseries: { back_forward: { fractions: [0.02] }, back_forward_cache: { fractions: [0.1] } } } } } };
  return { phone: record, desktop: record, all: null };
}

const noHistory = async () => { throw new AuditError('No key'); };
function fakeStore({ home = '', products = [product(1), product(2)], missing = [], speed, history = async () => steady() } = {}) {
  return {
    history,
    async page(host, path) {
      const url = `https://${host}${path}`;
      if (path.startsWith('/products.json')) return { status: 200, url, ms: 100, text: JSON.stringify({ products }) };
      if (path === '/') return { status: 200, url, ms: 100, text: shell('Home', home) };
      return { status: 200, url, ms: 100, text: shell(path, '', ld) };
    },
    links: async (host, paths) => paths.map((path) => ({ path, status: missing.includes(path) ? 404 : 200 })),
    speed: async () => speed ?? { lighthouseResult: { audits: { 'first-contentful-paint': { numericValue: 1200 }, 'speed-index': { numericValue: 3000 }, 'largest-contentful-paint': { numericValue: 5000 }, 'cumulative-layout-shift': { numericValue: 0.01 }, 'total-blocking-time': { numericValue: 300 }, 'total-byte-weight': { numericValue: 2e6 } } } },
  };
}
const statuses = async (store) => Object.fromEntries((await runAudit('shop.com', fakeStore(store))).results.map((r) => [r.id, r.status]));

test('accepts store addresses in the forms people type', () => {
  for (const v of ['shop.com', 'https://shop.com/products/x?y=1', ' SHOP.com ', 'http://shop.com']) assert.equal(normaliseStore(v), 'shop.com');
  for (const v of ['', 'shop', 'localhost', '127.0.0.1', 'http://[::1]', 'not a site']) assert.throws(() => normaliseStore(v), AuditError);
});

test('reads markup without being fooled by scripts, comments or odd quoting', () => {
  const p = parsePage(`<title>A &amp; B</title><!-- <img src="no.jpg"> --><script>var x='<img src="no2.jpg">'</script>
    <img src='a.jpg' alt="1 > 0"><img data-src=b.jpg><a href="/x" title="t"><svg><title>icon</title></svg></a>`, 'https://shop.com/');
  assert.equal(p.title, 'A & B');
  assert.deepEqual(p.images.map((i) => [i.src, i.alt]), [['a.jpg', '1 > 0'], ['b.jpg', undefined]]);
  assert.equal(p.links[0].text, 't');
  assert.equal(decode('&#8217;&#x41;&bogus;'), '’A&bogus;');
});

test('counts words and matches resized image names', () => {
  assert.equal(wordCount('<p>one&nbsp;two</p><style>.a{}</style>'), 2);
  assert.equal(wordCount('<p> </p>'), 0);
  assert.equal(fileName('//cdn/Mug_600x600.jpg?v=1'), 'mug.jpg');
});

test('a healthy store passes everything except the planted speed problems', async () => {
  const lab = await statuses({ history: noHistory });
  assert.equal(lab['speed.lcp'], 'high');
  assert.equal(lab['speed.inp'], 'unknown');
  // With visitor history, what real people got outranks the slow lab result.
  const s = await statuses();
  assert.equal(s['speed.lcp'], 'pass');
  assert.equal(s['speed.inp'], 'pass');
  assert.equal(s['speed.tbt'], 'medium');
  const rest = Object.entries(s).filter(([id, v]) => v !== 'pass' && !['speed.tbt', 'trust.links'].includes(id));
  assert.deepEqual(rest, []);
});

test('finds planted product problems', async () => {
  const s = await statuses({ products: [product(1, { body_html: '', images: [] }), product(2, { variants: [{ available: false }] }), product(3, { images: [{ src: 'x.jpg' }] })] });
  assert.equal(s['products.description'], 'high');
  assert.equal(s['products.photo'], 'high');
  assert.equal(s['products.stock'], 'medium');
  assert.equal(s['products.gallery'], 'low');
});

test('finds missing policies and broken links, but not when a link proves otherwise', async () => {
  const missing = ['/policies/refund-policy', '/policies/shipping-policy', '/pages/old'];
  const s = await statuses({ missing, home: '<a href="/pages/old">Old</a><a href="/pages/delivery-info">Delivery</a>' });
  assert.equal(s['trust.returns'], 'high');
  assert.equal(s['trust.shipping'], 'pass');
  assert.equal(s['trust.links'], 'medium');
});

test('flags product photos with empty alt text but allows decorative images', async () => {
  const s = await statuses({ home: '<img src="/cdn/shop/mug-1_300x.jpg" alt=""><img src="swirl.png" alt="">' });
  assert.equal(s['search.alt'], 'medium');
});

test('one failed source only blanks the checks that depend on it', async () => {
  const api = fakeStore();
  api.speed = async () => { throw new AuditError('No key'); };
  const { results } = await runAudit('shop.com', api);
  assert.deepEqual(results.filter((r) => r.status === 'unknown').map((r) => r.id), ['speed.fcp', 'speed.index', 'speed.lcp', 'speed.inp', 'speed.cls', 'speed.tbt', 'speed.weight', 'trust.links']);
  assert.equal(results.length, CHECKS.length);
});

test('prefers real visitor data over the lab test', () => {
  const s = readSpeed({ loadingExperience: { metrics: { LARGEST_CONTENTFUL_PAINT_MS: { percentile: 1900 }, CUMULATIVE_LAYOUT_SHIFT_SCORE: { percentile: 12 } } }, lighthouseResult: { audits: { 'largest-contentful-paint': { numericValue: 9000 } } } });
  assert.equal(s.field.lcp.p75, 1900);
  assert.equal(s.field.cls.p75, 0.12);
  assert.equal(s.lab.lcp, 9000);
});

test('rates on real visitors when they disagree with the lab, and says which was used', async () => {
  const speed = { loadingExperience: { metrics: { LARGEST_CONTENTFUL_PAINT_MS: { percentile: 1900 }, INTERACTION_TO_NEXT_PAINT: { percentile: 620 } } }, lighthouseResult: { audits: { 'largest-contentful-paint': { numericValue: 9000 } } } };
  const { results } = await runAudit('shop.com', fakeStore({ speed })), by = (id) => results.find((r) => r.id === id);
  assert.equal(by('speed.lcp').status, 'pass');
  assert.match(by('speed.lcp').evidence, /Real Chrome visitors/);
  assert.equal(by('speed.inp').status, 'high');
});

test('a lab-only test never claims to know INP', async () => {
  const speed = { local: true, lighthouseResult: { audits: { 'largest-contentful-paint': { numericValue: 2000 } } } };
  const inp = (await runAudit('shop.com', fakeStore({ speed, history: noHistory }))).results.find((r) => r.id === 'speed.inp');
  assert.equal(inp.status, 'unknown');
  assert.match(inp.headline, /real visitors/);
});

test('the example report runs through the real checks', async () => {
  const report = await sampleReport();
  assert.equal(report.example, true);
  assert.equal(report.results.length, CHECKS.length);
  assert.ok(report.results.every((r) => r.status !== 'unknown'));
});

test('explains why a store can’t be checked', async () => {
  const api = (over) => ({ ...fakeStore(), page: async () => ({ status: 200, url: 'https://shop.com/', ms: 1, text: '', ...over }) });
  await assert.rejects(runAudit('shop.com', api({ text: '<p>hi</p>' })), /Shopify store/);
  await assert.rejects(runAudit('shop.com', api({ url: 'https://shop.com/password' })), /password/);
  await assert.rejects(runAudit('shop.com', api({ status: 429 })), /blocking/);
  await assert.rejects(runAudit('shop.com', api({ text: 'cdn.shopify.com window._cf_chl_opt = {}' })), /blocking/);
});

test('the server refuses private addresses, odd paths, redirects inward and other sites', async () => {
  const ask = (handle, query, site = 'same-origin') => handle(new Request(`https://site.test/api/page?${new URLSearchParams(query)}`, { headers: { 'sec-fetch-site': site } }));
  const ok = createApi({ fetch: async () => new Response('hi') });
  assert.equal((await ask(ok, { store: 'shop.com', path: '/' })).status, 200);
  for (const q of [{ store: 'localhost', path: '/' }, { store: '10.0.0.1', path: '/' }, { store: 'shop.com', path: '//evil.com/' }, { store: 'shop.com', path: '/admin' }, { store: 'a@b.com', path: '/' }, { path: '/' }]) assert.equal((await ask(ok, q)).status, 400, JSON.stringify(q));
  assert.equal((await ask(ok, { store: 'shop.com', path: '/' }, 'cross-site')).status, 403);
  for (const location of ['http://169.254.169.254/', 'http://localhost/', 'https://shop.com:8080/']) {
    const inward = createApi({ fetch: async () => new Response(null, { status: 302, headers: { location } }) });
    assert.equal((await ask(inward, { store: 'shop.com', path: '/' })).status, 400, location);
  }
});

test('says so when a store refuses part of the check', async () => {
  assert.deepEqual((await runAudit('shop.com', fakeStore())).refused, { pages: 0, links: 0 });
  const api = fakeStore({ home: '<a href="/pages/a">A</a>' }), page = api.page;
  api.page = async (host, path) => (path === '/products/mug-2' ? { status: 429, url: `https://${host}${path}`, ms: 1, text: '' } : page(host, path));
  api.links = async (host, paths) => paths.map((path) => ({ path, status: path === '/pages/a' ? 429 : 200 }));
  assert.deepEqual((await runAudit('shop.com', api)).refused, { pages: 1, links: 1 });
});

test('holds the computer test to stricter lab limits, but not real visitors', () => {
  assert.equal(rate('lcp', 2000), 'good');
  assert.equal(rate('lcp', 2000, { device: 'desktop' }), 'fair');
  assert.equal(rate('lcp', 2000, { device: 'desktop', real: true }), 'good');
});

test('reads visitor history, including weeks Google left out', () => {
  const raw = steady();
  raw.phone.record.metrics.largest_contentful_paint.percentilesTimeseries.p75s[5] = null;
  raw.phone.record.metrics.largest_contentful_paint.histogramTimeseries[0].densities[5] = 'NaN';
  const { phone } = readHistory(raw);
  assert.equal(phone.metrics.lcp.p75[5], null);
  assert.equal(phone.metrics.lcp.share[0][5], null);
  assert.equal(phone.metrics.cls.p75[0], 0.05);
  assert.equal(phone.weeks.at(-1), '2026-12-12');
  assert.throws(() => readHistory({ phone: null, desktop: null, all: null }), /enough Chrome visitors/);
});

test('spots real visitors getting a slower store, but ignores tiny shifts', async () => {
  const raw = steady(), p75s = raw.phone.record.metrics.largest_contentful_paint.percentilesTimeseries.p75s;
  p75s.fill(2900, 30);
  const api = { ...fakeStore(), history: async () => raw };
  const by = Object.fromEntries((await runAudit('shop.com', api)).results.map((r) => [r.id, r]));
  assert.equal(by['visitors.vitals'].status, 'medium');
  assert.equal(by['visitors.trend'].status, 'medium');
  assert.match(by['visitors.trend'].headline, /LCP got 53% worse/);
  assert.equal(direction(Array(13).fill(0.01).with(12, 0.02), 'cls').way, 'steady');
  assert.equal(readHistory(sampleHistory()).devices.phone, 0.74);
});

test('offers everything but speed while the speed test runs', async () => {
  const api = fakeStore(), speed = api.speed, seen = [];
  api.speed = async (h) => { await new Promise((r) => setTimeout(r, 60)); return speed(h); };
  const final = await runAudit('shop.com', api, (e) => e.type === 'early' && seen.push(e.report));
  assert.deepEqual(seen[0].pending, ['speed']);
  assert.ok(seen[0].results.filter((r) => r.pending).every((r) => r.id.startsWith('speed.')));
  assert.equal(seen[0].catalogue.products.length, 2);
  assert.deepEqual(final.pending, []);
});

test('the server explains a missing or unusable Google key', async () => {
  const ask = (options) => createApi({ fetch: async () => new Response('{}', { status: 403 }), ...options })(new Request('https://site.test/api/history?store=shop.com', { headers: { 'sec-fetch-site': 'same-origin' } }));
  assert.match((await (await ask({})).json()).error, /free Google key/);
  assert.match((await (await ask({ psiKey: 'x' })).json()).error, /Chrome UX Report API/);
});

test('visitor history fills in when the speed test has no real-visitor data', () => {
  const { phone } = readHistory(steady());
  const filled = withVisitors({ field: null }, phone);
  assert.equal(filled.field.inp.p75, 150);
  assert.deepEqual(filled.field.inp.share, [0.9, 0.07, 0.03]);
  const own = { field: { lcp: { p75: 1 } } };
  assert.equal(withVisitors(own, phone), own);
  assert.equal(withVisitors({ field: null }, null).field, null);
});

test('the server passes Google history through, with gaps as null', async () => {
  const api = createApi({ psiKey: 'x', fetch: async (url, { body }) => (JSON.parse(body).formFactor === 'PHONE' ? Response.json({ record: { metrics: {} } }) : new Response('', { status: 404 })) });
  const out = await (await api(new Request('https://site.test/api/history?store=shop.com', { headers: { 'sec-fetch-site': 'same-origin' } }))).json();
  assert.deepEqual(out, { phone: { record: { metrics: {} } }, desktop: null, all: null });
});

test('a failed Google speed test says what really happened, and tries once more when it was brief', async () => {
  const ask = async (answers, lighthouse) => {
    let calls = 0;
    const api = createApi({ psiKey: 'x', lighthouse, fetch: async () => { const a = answers[Math.min(calls++, answers.length - 1)]; if (a instanceof Error) throw a; return a.clone(); } });
    const res = await api(new Request('https://site.test/api/speed?store=shop.com', { headers: { 'sec-fetch-site': 'same-origin' } }));
    return { status: res.status, calls, ...(await res.json()) };
  };
  const busy = new Response('Queries per minute', { status: 429 }), slow = Object.assign(new Error('late'), { name: 'TimeoutError' });
  const recovered = await ask([busy, Response.json({ fine: true })]);
  assert.deepEqual([recovered.fine, recovered.calls], [true, 2]);
  assert.match((await ask([busy])).error, /busy/);
  const spent = await ask([new Response('Queries per day', { status: 429 })]);
  assert.match(spent.error, /today/);
  assert.equal(spent.calls, 1);
  assert.match((await ask([slow])).error, /Google’s speed test took too long/);
  assert.equal((await ask([slow], async () => ({ local: true }))).local, true);
});

test('a bare address that redirects to a checkout host uses the www shop instead', async () => {
  const withRedirect = (www) => {
    const api = fakeStore(), page = api.page;
    api.page = async (host, path) => (host === 'brand.com' ? page('us.checkout.brand.com', path) : host === 'www.brand.com' && !www ? Promise.reject(new AuditError('No such address')) : page(host, path));
    return runAudit('brand.com', api);
  };
  assert.equal((await withRedirect(true)).host, 'www.brand.com');
  assert.equal((await withRedirect(false)).host, 'us.checkout.brand.com');
});
