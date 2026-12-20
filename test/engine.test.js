import test from 'node:test';
import assert from 'node:assert/strict';
import { parsePage, wordCount, fileName, decode, handOff } from '../public/js/engine/html.js';
import { runAudit, normaliseSite, readSpeed, readHistory, readRobots, withVisitors, AuditError } from '../public/js/engine/audit.js';
import { CHECKS, FLOORS, rate, direction, isOwn } from '../public/js/engine/checks.js';
import { sampleReport, sampleHistory } from '../public/js/sample.js';
import { createApi } from '../src/api.js';

const ld = '<script type="application/ld+json">{"@type":"Organization"}</script>';
const good = '<meta name="viewport" content="width=device-width"><meta property="og:title" content="Us"><meta property="og:image" content="https://site.com/a.png">';
const shell = (title, body = '', head = good) => `<html lang="en"><head><title>${title}</title><meta name="description" content="About ${title}">${head}${ld}</head><body><h1>${title}</h1><img src="/mug.jpg" alt="A mug"><script src="/a.js"></script>${body}</body></html>`;
const basics = '<a href="/contact">Contact</a><a href="/about">About us</a><a href="/privacy">Privacy policy</a>';
const clean = Object.fromEntries(['color-contrast', 'button-name', 'link-name', 'label', 'target-size', 'errors-in-console', 'image-delivery-insight', 'unused-javascript'].map((id) => [id, { score: 1, scoreDisplayMode: 'binary', details: { items: [] } }]));

// A site whose real visitors have had the same good experience for 40 weeks.
function steady() {
  const flat = (v) => ({ percentilesTimeseries: { p75s: Array(40).fill(v) }, histogramTimeseries: [0.9, 0.07, 0.03].map((d) => ({ densities: Array(40).fill(d) })) });
  const record = { record: { collectionPeriods: Array(40).fill({ lastDate: { year: 2026, month: 12, day: 12 } }), metrics: { largest_contentful_paint: flat(1900), interaction_to_next_paint: flat(150), cumulative_layout_shift: flat('0.05'), navigation_types: { fractionTimeseries: { back_forward: { fractions: [0.02] }, back_forward_cache: { fractions: [0.1] } } } } } };
  return { phone: record, desktop: record, all: null };
}

const noHistory = async () => { throw new AuditError('No key'); };
function fakeSite({ home = '', head = good, robots = 'Sitemap: https://site.com/sitemap.xml', missing = [], speed, audits = {}, headers = { hsts: true, frame: true, nosniff: true, referrer: true }, upgrades = true, history = async () => steady() } = {}) {
  return {
    history,
    async page(host, path) {
      const url = `https://${host}${path}`;
      return { status: missing.includes(path) ? 404 : 200, url, ms: 100, robots: '', headers, text: path === '/robots.txt' ? robots : path === '/' ? shell('Home', basics + home, head) : shell(path) };
    },
    links: async (host, paths) => paths.map((path) => ({ path, status: missing.includes(path) || path.includes('does-not-exist') ? 404 : 200 })),
    secure: async () => ({ upgrades }),
    speed: async () => speed ?? { lighthouseResult: { audits: { ...clean, ...audits, 'first-contentful-paint': { numericValue: 1200 }, 'speed-index': { numericValue: 3000 }, 'largest-contentful-paint': { numericValue: 5000 }, 'cumulative-layout-shift': { numericValue: 0.01 }, 'total-blocking-time': { numericValue: 300 }, 'total-byte-weight': { numericValue: 2e6 } } } },
  };
}
const statuses = async (site) => Object.fromEntries((await runAudit('site.com', fakeSite(site))).results.map((r) => [r.id, r.status]));

test('accepts website addresses in the forms people type', () => {
  for (const v of ['site.com', 'https://site.com/blog/x?y=1', ' SITE.com ', 'http://site.com']) assert.equal(normaliseSite(v), 'site.com');
  for (const v of ['', 'site', 'localhost', '127.0.0.1', 'http://[::1]', 'not a site']) assert.throws(() => normaliseSite(v), AuditError);
});

test('reads markup without being fooled by scripts, comments or odd quoting', () => {
  const p = parsePage(`<title>A &amp; B</title><!-- <img src="no.jpg"> --><script>var x='<img src="no2.jpg">'</script>
    <img src='a.jpg' alt="1 > 0"><img data-src=b.jpg><a href="/x" title="t"><svg><title>icon</title></svg></a>`, 'https://site.com/');
  assert.equal(p.title, 'A & B');
  assert.deepEqual(p.images.map((i) => [i.src, i.alt]), [['a.jpg', '1 > 0'], ['b.jpg', undefined]]);
  assert.equal(p.links[0].text, 't');
  assert.equal(decode('&#8217;&#x41;&bogus;'), '’A&bogus;');
});

test('counts words and names files', () => {
  assert.equal(wordCount('<p>one&nbsp;two</p><style>.a{}</style>'), 2);
  assert.equal(wordCount('<p> </p>'), 0);
  assert.equal(fileName('//cdn/Mug.jpg?v=1'), 'mug.jpg');
});

test('a healthy site passes everything except the planted speed problems', async () => {
  const lab = await statuses({ history: noHistory });
  assert.equal(lab['speed.lcp'], 'high');
  assert.equal(lab['speed.inp'], 'unknown');
  // With visitor history, what real people got outranks the slow lab result.
  const s = await statuses();
  assert.equal(s['speed.lcp'], 'pass');
  assert.equal(s['speed.inp'], 'pass');
  assert.equal(s['speed.tbt'], 'medium');
  const rest = Object.entries(s).filter(([id, v]) => v !== 'pass' && id !== 'speed.tbt');
  assert.deepEqual(rest, []);
});

test('finds planted accessibility problems and says where they are', async () => {
  const failed = (items) => ({ score: 0, scoreDisplayMode: 'binary', details: { items } });
  const faint = { node: { nodeLabel: 'Small print', selector: 'p.note', explanation: 'Element has insufficient color contrast of 2.8 (foreground color: #9a9aa5, background color: #ffffff, font size: 10pt). Expected contrast ratio of 4.5:1' } };
  const audits = { 'color-contrast': failed(Array(25).fill(faint)), 'button-name': failed([{ node: { nodeLabel: '', selector: 'button.menu', snippet: '<button class="menu">' } }]) };
  const by = Object.fromEntries((await runAudit('site.com', fakeSite({ audits, home: '<img src="a.jpg"><img src="swirl.png" alt="">' }))).results.map((r) => [r.id, r]));
  assert.equal(by['access.contrast'].status, 'high');
  assert.deepEqual(by['access.contrast'].items[0], { label: 'Small print', note: 'Contrast 2.8, needs 4.5', code: 'p.note', colours: ['#9a9aa5', '#ffffff'] });
  assert.equal(by['access.names'].status, 'medium');
  assert.equal(by['access.names'].items[0].label, '<button class="menu">');
  assert.deepEqual(by['access.alt'].items.map((i) => i.label), ['a.jpg']);
});

test('a test that Lighthouse skipped counts as unknown, not as fine', () => {
  const s = readSpeed({ lighthouseResult: { audits: { 'color-contrast': { score: null, scoreDisplayMode: 'error' } } } });
  assert.equal(s.found.contrast, undefined);
  assert.equal(s.images, undefined);
});

test('notices blocked zooming, a missing phone layout and a missing language', async () => {
  const zoom = async (content) => (await statuses({ head: content === null ? '' : `<meta name="viewport" content="${content}">` }))['access.zoom'];
  assert.equal(await zoom('width=device-width, initial-scale=1, maximum-scale=5'), 'pass');
  assert.equal(await zoom('width=device-width, user-scalable=no'), 'medium');
  assert.equal(await zoom('width=device-width, maximum-scale=1.0'), 'medium');
  assert.equal(await zoom(null), 'high');
  assert.equal(parsePage('<html LANG="fr"><p>x', 'https://site.com/').lang, 'fr');
});

test('reads robots.txt the way Google does', () => {
  assert.equal(readRobots('User-agent: *\nDisallow: /').blocksAll, true);
  assert.equal(readRobots('User-agent: *\nDisallow: /\nAllow: /blog').blocksAll, false);
  assert.equal(readRobots('User-agent: *\nDisallow: /\n\nUser-agent: Googlebot\nDisallow: /private').blocksAll, false);
  assert.equal(readRobots('User-agent: BadBot\nDisallow: /\n\nUser-agent: *\nDisallow:').blocksAll, false);
  assert.equal(readRobots('User-agent: a\nUser-agent: *\nDisallow: / # all').blocksAll, true);
  assert.equal(readRobots('Sitemap: https://site.com/s.xml').sitemap, 'https://site.com/s.xml');
  assert.deepEqual(readRobots('<!doctype html><p>User-agent: *</p>'), { blocksAll: false, sitemap: '' });
});

test('finds pages hidden from search, but only a hidden homepage is serious', async () => {
  const hide = async (match) => {
    const api = fakeSite({ home: '<a href="/news">News</a>' }), page = api.page;
    api.page = async (host, path) => ({ ...(await page(host, path)), robots: path === match ? 'noindex, nofollow' : '' });
    return (await runAudit('site.com', api)).results.find((r) => r.id === 'search.index').status;
  };
  assert.equal(await hide('/'), 'high');
  assert.equal(await hide('/news'), 'low');
  assert.equal((await statuses({ robots: 'User-agent: *\nDisallow: /' }))['search.index'], 'high');
});

test('checks the secure connection and browser protections', async () => {
  const s = await statuses({ upgrades: false, headers: { hsts: true } });
  assert.equal(s['trust.secure'], 'medium');
  assert.equal(s['trust.headers'], 'low');
  assert.equal((await statuses({ upgrades: null }))['trust.secure'], 'unknown');
  assert.equal((await statuses({ home: '<script src="http://old.com/x.js"></script>' }))['trust.secure'], 'medium');
});

test('every number says whether it came from real visitors or a test', async () => {
  const by = Object.fromEntries((await sampleReport()).results.map((r) => [r.id, r.source]));
  assert.equal(by['speed.lcp'], 'visitors');
  assert.equal(by['speed.index'], 'test');
  assert.equal(by['speed.weight'], 'test');
  assert.equal(by['speed.server'], 'request');
  for (const [id, source] of Object.entries(by)) if (id.startsWith('visitors.')) assert.equal(source, 'visitors', id);
});

test('finds missing pages and broken links, and reads other languages', async () => {
  const usual = ['/contact', '/contact-us', '/pages/contact', '/about', '/about-us', '/pages/about', '/privacy', '/privacy-policy', '/policies/privacy-policy'];
  const links = (text) => '<a href="/one">One</a><a href="/two">Two</a><a href="/old">Old</a>' + text;
  const run = async (home) => { const api = fakeSite({ missing: [...usual, '/old'] }), page = api.page; api.page = async (h, p) => (p === '/' ? { ...(await page(h, p)), text: shell('Home', links(home)) } : page(h, p)); return Object.fromEntries((await runAudit('site.com', api)).results.map((r) => [r.id, r.status])); };
  const bare = await run('');
  assert.deepEqual([bare['trust.contact'], bare['trust.about'], bare['trust.privacy'], bare['trust.links']], ['medium', 'low', 'medium', 'medium']);
  const german = await run('<a href="/kontakt">Kontakt</a><a href="/impressum">Impressum</a><a href="/datenschutz">Datenschutz</a>');
  assert.deepEqual([german['trust.contact'], german['trust.about'], german['trust.privacy']], ['pass', 'pass', 'pass']);
  assert.equal((await run('<a href="mailto:a@site.com">Write to us</a>'))['trust.contact'], 'pass');
  // A headline that mentions a subject isn't a page about it.
  assert.equal((await run('<a href="/news/7">Ministers promise new privacy law after a long debate in parliament</a>'))['trust.privacy'], 'medium');
});

test('a site that answers “fine” to everything proves nothing about its usual pages', async () => {
  const api = fakeSite(), page = api.page;
  api.page = async (h, p) => ({ ...(await page(h, p)), text: p === '/robots.txt' ? '' : shell('Home', '<a href="/a">A</a><a href="/b">B</a><a href="/c">C</a>') });
  api.links = async (host, paths) => paths.map((path) => ({ path, status: 200 }));
  const by = Object.fromEntries((await runAudit('site.com', api)).results.map((r) => [r.id, r.status]));
  assert.equal(by['trust.privacy'], 'unknown');
  assert.equal(by['search.sitemap'], 'unknown');
});

test('picks pages from different parts of the site and leaves private ones alone', async () => {
  const links = ['/blog/1', '/blog/2', '/blog/3', '/blog/4', '/blog/5', '/blog/6', '/work/1', '/team', '/login', '/cart', '/wp-admin/x', '/file.pdf', '/item?id=4'];
  const { pages } = await runAudit('site.com', fakeSite({ home: links.map((l) => `<a href="${l}">x</a>`).join('') + '<a href="https://www.site.com/shop">Shop</a><a href="https://other.com/z">z</a>' }));
  assert.deepEqual(pages.map((p) => p.path), ['/', '/contact', '/about', '/privacy', '/blog/1', '/work/1', '/team']);
});

test('doesn’t judge the words of a page that is built in the browser', async () => {
  const api = fakeSite(), page = api.page;
  api.page = async (h, p) => ({ ...(await page(h, p)), text: p === '/' ? `<!doctype html><html lang="en"><head><title>App</title>${good}</head><body><div id="root"></div><script src="/app.js"></script></body></html>` : '' });
  api.links = async (host, paths) => paths.map((path) => ({ path, status: 200 }));
  const by = Object.fromEntries((await runAudit('site.com', api)).results.map((r) => [r.id, r.status]));
  for (const id of ['search.heading', 'access.alt', 'trust.contact', 'trust.about', 'trust.privacy']) assert.equal(by[id], 'unknown', id);
  assert.equal(by['access.zoom'], 'pass');
});

test('follows a page that only sends the browser somewhere else', async () => {
  assert.equal(handOff('<meta http-equiv="refresh" content="0; url=/en/">', 'https://site.com/'), 'https://site.com/en/');
  assert.equal(handOff('<script>window.location.replace("https://site.co/")</script>', 'https://site.com/'), 'https://site.co/');
  assert.equal(handOff('<body onload="document.forms[0].submit()"><form action="https://site.in/switch"></form>', 'https://site.com/'), 'https://site.in/');
  assert.equal(handOff('<a href="/x">A real page</a><script>location.href = "/y"</script>', 'https://site.com/'), null);
  assert.equal(handOff('<noscript><meta http-equiv="refresh" content="0; url=/plain"></noscript><div id="app">', 'https://site.com/'), null);
});

test('one failed source only blanks the checks that depend on it', async () => {
  const api = fakeSite();
  api.speed = async () => { throw new AuditError('No key'); };
  const { results } = await runAudit('site.com', api);
  assert.deepEqual(results.filter((r) => r.status === 'unknown').map((r) => r.id), ['speed.fcp', 'speed.index', 'speed.lcp', 'speed.inp', 'speed.cls', 'speed.tbt', 'speed.weight', 'weight.images', 'weight.unused', 'access.contrast', 'access.names', 'access.targets', 'trust.errors']);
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
  const { results } = await runAudit('site.com', fakeSite({ speed })), by = (id) => results.find((r) => r.id === id);
  assert.equal(by('speed.lcp').status, 'pass');
  assert.match(by('speed.lcp').evidence, /Real Chrome visitors/);
  assert.equal(by('speed.inp').status, 'high');
});

test('a lab-only test never claims to know INP', async () => {
  const speed = { local: true, lighthouseResult: { audits: { 'largest-contentful-paint': { numericValue: 2000 } } } };
  const inp = (await runAudit('site.com', fakeSite({ speed, history: noHistory }))).results.find((r) => r.id === 'speed.inp');
  assert.equal(inp.status, 'unknown');
  assert.match(inp.headline, /real visitors/);
});

test('the example report runs through the real checks', async () => {
  const report = await sampleReport();
  assert.equal(report.example, true);
  assert.equal(report.results.length, CHECKS.length);
  assert.deepEqual(report.results.filter((r) => r.status === 'unknown').map((r) => r.id), []);
  for (const floor of FLOORS) assert.ok(report.results.some((r) => r.area === floor.id && r.status !== 'pass'), floor.id);
});

test('explains why a site can’t be checked', async () => {
  const api = (over) => ({ ...fakeSite(), page: async () => ({ status: 200, url: 'https://site.com/', ms: 1, text: '', ...over }) });
  await assert.rejects(runAudit('site.com', api({ text: '{"a":1}' })), /web page/);
  await assert.rejects(runAudit('site.com', api({ status: 202 })), /blocking/);
  await assert.rejects(runAudit('site.com', api({ status: 500 })), /500/);
  await assert.rejects(runAudit('site.com', api({ status: 429 })), /blocking/);
  await assert.rejects(runAudit('site.com', api({ text: '<script>window._cf_chl_opt = {}</script>' })), /blocking/);
});

test('the server refuses private addresses, odd paths, redirects inward and other sites', async () => {
  const ask = (handle, query, site = 'same-origin') => handle(new Request(`https://site.test/api/page?${new URLSearchParams(query)}`, { headers: { 'sec-fetch-site': site } }));
  const ok = createApi({ fetch: async () => new Response('hi') });
  assert.equal((await ask(ok, { site: 'site.com', path: '/' })).status, 200);
  for (const q of [{ site: 'localhost', path: '/' }, { site: '10.0.0.1', path: '/' }, { site: 'site.com', path: '//evil.com/' }, { site: 'a@b.com', path: '/' }, { path: '/' }]) assert.equal((await ask(ok, q)).status, 400, JSON.stringify(q));
  assert.equal((await ask(ok, { site: 'site.com', path: '/' }, 'cross-site')).status, 403);
  for (const location of ['http://169.254.169.254/', 'http://localhost/', 'https://site.com:8080/']) {
    const inward = createApi({ fetch: async () => new Response(null, { status: 302, headers: { location } }) });
    assert.equal((await ask(inward, { site: 'site.com', path: '/' })).status, 400, location);
  }
});

test('says so when a site refuses part of the check', async () => {
  assert.deepEqual((await runAudit('site.com', fakeSite())).refused, { pages: 0, links: 0 });
  const api = fakeSite({ home: '<a href="/a">A</a>' }), page = api.page;
  api.page = async (host, path) => (path === '/about' ? { status: 429, url: `https://${host}${path}`, ms: 1, text: '' } : page(host, path));
  api.links = async (host, paths) => paths.map((path) => ({ path, status: path === '/a' ? 429 : 200 }));
  assert.deepEqual((await runAudit('site.com', api)).refused, { pages: 1, links: 1 });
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

test('spots real visitors getting a slower site, but ignores tiny shifts', async () => {
  const raw = steady(), p75s = raw.phone.record.metrics.largest_contentful_paint.percentilesTimeseries.p75s;
  p75s.fill(2900, 30);
  const api = { ...fakeSite(), history: async () => raw };
  const by = Object.fromEntries((await runAudit('site.com', api)).results.map((r) => [r.id, r]));
  assert.equal(by['visitors.vitals'].status, 'medium');
  assert.equal(by['visitors.trend'].status, 'medium');
  assert.match(by['visitors.trend'].headline, /LCP got 53% worse/);
  assert.equal(direction(Array(13).fill(0.01).with(12, 0.02), 'cls').way, 'steady');
  assert.equal(readHistory(sampleHistory()).devices.phone, 0.74);
});

test('offers everything but speed while the speed test runs', async () => {
  const api = fakeSite(), speed = api.speed, seen = [];
  api.speed = async (h) => { await new Promise((r) => setTimeout(r, 60)); return speed(h); };
  const final = await runAudit('site.com', api, (e) => e.type === 'early' && seen.push(e.report));
  assert.deepEqual(seen[0].pending, ['speed']);
  assert.ok(seen[0].results.filter((r) => r.pending).every((r) => CHECKS.find((c) => c.id === r.id).needs.includes('speed')));
  assert.ok(seen[0].results.filter((r) => r.area === 'search').every((r) => !r.pending));
  assert.deepEqual(final.pending, []);
});

test('the server explains a missing or unusable Google key', async () => {
  const ask = (options) => createApi({ fetch: async () => new Response('{}', { status: 403 }), ...options })(new Request('https://site.test/api/history?site=site.com', { headers: { 'sec-fetch-site': 'same-origin' } }));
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
  const out = await (await api(new Request('https://site.test/api/history?site=site.com', { headers: { 'sec-fetch-site': 'same-origin' } }))).json();
  assert.deepEqual(out, { phone: { record: { metrics: {} } }, desktop: null, all: null });
});

test('a failed Google speed test says what really happened, and tries once more when it was brief', async () => {
  const ask = async (answers, lighthouse) => {
    let calls = 0;
    const api = createApi({ psiKey: 'x', lighthouse, fetch: async () => { const a = answers[Math.min(calls++, answers.length - 1)]; if (a instanceof Error) throw a; return a.clone(); } });
    const res = await api(new Request('https://site.test/api/speed?site=site.com', { headers: { 'sec-fetch-site': 'same-origin' } }));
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

test('a bare address that redirects to a checkout host uses the www site instead', async () => {
  const withRedirect = (www) => {
    const api = fakeSite(), page = api.page;
    api.page = async (host, path) => (host === 'brand.com' ? page('us.checkout.brand.com', path) : host === 'www.brand.com' && !www ? Promise.reject(new AuditError('No such address')) : page(host, path));
    return runAudit('brand.com', api);
  };
  assert.equal((await withRedirect(true)).host, 'www.brand.com');
  assert.equal((await withRedirect(false)).host, 'us.checkout.brand.com');
});

test('uses the www address when the bare one has no site', async () => {
  const api = fakeSite(), page = api.page;
  api.page = async (host, path) => { if (host === 'brand.com') throw new AuditError('No such address'); return page(host, path); };
  assert.equal((await runAudit('brand.com', api)).host, 'www.brand.com');
  api.page = async () => { throw new AuditError('No such address'); };
  await assert.rejects(runAudit('brand.com', api), /No such address/);
});

test('the server reports protections, hides downloads and drops query strings', async () => {
  const asked = [], reply = (body, headers) => createApi({ fetch: async (url) => { asked.push(url); return new Response(body, { headers }); } });
  const ask = (api, query) => api(new Request(`https://site.test/api/page?${new URLSearchParams(query)}`, { headers: { 'sec-fetch-site': 'same-origin' } }));
  const page = await ask(reply('<p>hi', { 'content-type': 'text/html', 'strict-transport-security': 'max-age=1', 'content-security-policy': "frame-ancestors 'self'", 'x-robots-tag': 'noindex' }), { site: 'site.com', path: '/a?b=1' });
  assert.equal(page.headers.get('x-audit-safety'), 'hsts,frame');
  assert.equal(page.headers.get('x-audit-robots'), 'noindex');
  assert.match(page.headers.get('content-type'), /text\/plain/);
  assert.equal(asked[0], 'https://site.com/a');
  assert.equal(await (await ask(reply('secret', { 'content-type': 'application/zip' }), { site: 'site.com', path: '/x.zip' })).text(), '');
});

test('the server tells whether http visitors are moved to https', async () => {
  const ask = async (fetch) => (await (await createApi({ fetch })(new Request('https://site.test/api/secure?site=site.com', { headers: { 'sec-fetch-site': 'same-origin' } }))).json()).upgrades;
  assert.equal(await ask(async (url) => (url.startsWith('http:') ? new Response(null, { status: 301, headers: { location: url.replace('http:', 'https:') } }) : new Response('ok'))), true);
  assert.equal(await ask(async () => new Response('ok')), false);
  assert.equal(await ask(async () => new Response('no', { status: 403 })), null);
  assert.equal(await ask(async () => { throw new Error('refused'); }), null);
});

test('knows which files belong to a site', () => {
  for (const url of ['https://site.com/a.js', 'https://static.site.com/a.js', 'https://d111.cloudfront.net/a.js', 'https://cdn.shopify.com/a.js', 'https://s.w.org.wp.com/a.js']) assert.equal(isOwn(url, 'www.site.com'), true, url);
  for (const url of ['https://widget.io/a.js', 'https://notsite.com/a.js', 'https://www.googletagmanager.com/gtm.js']) assert.equal(isOwn(url, 'www.site.com'), false, url);
  assert.equal(isOwn('https://other.co.uk/a.js', 'www.site.co.uk'), false);
});

test('the counter keeps plain words only and refuses made-up events', async () => {
  const { toPoint } = await import('../src/stats.js');
  assert.deepEqual(toPoint({ name: 'download', detail: 'PDF<script>', value: 12.6, page: 'report', from: 'google.com', device: 'phone' }, 'GB'),
    { blobs: ['download', 'PDFscript', 'report', 'google.com', 'GB', 'phone'], doubles: [12.6], indexes: ['download'] });
  assert.equal(toPoint({ name: 'anything' }), null);
  assert.equal(toPoint({ name: 'view', value: 'lots' }).doubles[0], 0);
});

test('the server counts events and opens stats only with the key', async () => {
  const { memoryStore } = await import('../src/stats.js');
  const counts = memoryStore();
  const api = createApi({ fetch: async () => new Response(''), record: counts.record, stats: { key: 'a-long-secret-key', query: counts.query } });
  const send = (body, headers = { 'sec-fetch-site': 'same-origin' }) => api(new Request('https://site.test/api/event', { method: 'POST', body, headers }));
  assert.equal((await send(JSON.stringify({ name: 'check_start' }))).status, 204);
  assert.equal((await send(JSON.stringify({ name: 'report_ready', value: 30 }))).status, 204);
  assert.equal((await send(JSON.stringify({ name: 'report_ready', value: 50 }))).status, 204);
  assert.equal((await send('{"name":"made_up"}')).status, 400);
  assert.equal((await send('not json')).status, 400);
  assert.equal((await send(JSON.stringify({ name: 'view' }), { 'sec-fetch-site': 'cross-site' })).status, 403);
  assert.equal((await api(new Request('https://site.test/api/event', { headers: { 'sec-fetch-site': 'same-origin' } }))).status, 405);
  const ask = (key) => api(new Request('https://site.test/api/stats?days=30', { headers: { 'sec-fetch-site': 'same-origin', authorization: `Bearer ${key}` } }));
  assert.equal((await ask('a-long-secret-ke')).status, 401);
  assert.equal((await ask('')).status, 401);
  const data = await (await ask('a-long-secret-key')).json();
  assert.equal(data.days, 30);
  assert.deepEqual(data.totals.find((t) => t.name === 'report_ready'), { name: 'report_ready', detail: '', n: 2, total: 80 });
  assert.equal((await createApi({ fetch })(new Request('https://site.test/api/stats', { headers: { 'sec-fetch-site': 'same-origin' } }))).status, 503);
});

test('stats are read from Cloudflare with the account token, and an empty dataset is not an error', async () => {
  const { analyticsEngine } = await import('../src/stats.js');
  const asked = [];
  const query = analyticsEngine({ account: 'acc1', token: 'tok', fetch: async (url, init) => {
    asked.push({ url, auth: init.headers.authorization, sql: init.body });
    return Response.json({ meta: [], data: /AS bucket/.test(init.body) ? [{ bucket: '2026-12-20 00:00:00', event_name: 'view', hits: '4' }] : /AS event_detail/.test(init.body) ? [{ event_name: 'view', event_detail: 'home', hits: '4', value_sum: '0' }] : [{ label: 'google.com', hits: 3 }], rows: 1 });
  } });
  const out = await query(7);
  assert.equal(asked.length, 5);
  assert.ok(asked.every((a) => a.url === 'https://api.cloudflare.com/client/v4/accounts/acc1/analytics_engine/sql' && a.auth === 'Bearer tok' && /store_marshal_events WHERE timestamp > NOW\(\) - INTERVAL '7' DAY/.test(a.sql) && a.sql.endsWith('FORMAT JSON')));
  assert.deepEqual(out.totals, [{ name: 'view', detail: 'home', n: 4, total: 0 }]);
  assert.deepEqual(out.daily, [{ day: '2026-12-20', name: 'view', n: 4 }]);
  assert.deepEqual(out.from, [{ key: 'google.com', n: 3 }]);
  const empty = analyticsEngine({ account: 'a', token: 't', fetch: async () => new Response('Table store_marshal_events does not exist', { status: 422 }) });
  assert.deepEqual((await empty(7)).totals, []);
  const refused = analyticsEngine({ account: 'a', token: 't', fetch: async () => new Response('no', { status: 403 }) });
  await assert.rejects(refused(7), /token/);
  // A mistake in the query or a wrong account must show up, not look like an empty week.
  const broken = analyticsEngine({ account: 'a', token: 't', fetch: async () => new Response('Syntax error near "key"', { status: 422 }) });
  await assert.rejects(broken(7), (e) => e.message === 'failed' && /422: Syntax error near "key"/.test(e.detail));
  const api = createApi({ fetch, stats: { key: 'a-long-secret-key', query: broken } });
  const said = await (await api(new Request('https://site.test/api/stats', { headers: { 'sec-fetch-site': 'same-origin', authorization: 'Bearer a-long-secret-key' } }))).json();
  assert.match(said.error, /Cloudflare answered 422: Syntax error/);
});
