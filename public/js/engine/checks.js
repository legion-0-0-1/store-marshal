// Every rule lives here: what is measured, where the limit sits, and the advice given.
// The public "What we check" page is generated from this file, so the two can't disagree.
import { fileName } from './html.js';

// The report is walked one floor at a time, and every check belongs to a floor.
export const FLOORS = [
  { id: 'loading', n: 1, name: 'Loading', question: 'How long until visitors see something?', measures: 'FCP, Speed Index, server response' },
  { id: 'vitals', n: 2, name: 'Vitals', question: 'Does it meet Google’s Core Web Vitals?', measures: 'LCP, INP, CLS, TBT' },
  { id: 'visitors', n: 3, name: 'Visitors', question: 'What have real visitors been getting, week by week?', measures: 'Real Chrome visits over 40 weeks' },
  { id: 'weight', n: 4, name: 'Weight', question: 'What does a phone have to download?', measures: 'Page size, images, unused code' },
  { id: 'access', n: 5, name: 'Access', question: 'Can everyone read it and use it?', measures: 'Contrast, labels, image text, zoom' },
  { id: 'search', n: 6, name: 'Search', question: 'How does the site look in search and when shared?', measures: 'Titles, descriptions, sharing, sitemap' },
  { id: 'trust', n: 7, name: 'Trust', question: 'Does the site feel safe, and can people reach you?', measures: 'Security, contact, broken links' },
];

export const LEVELS = { pass: 'Good', low: 'Low', medium: 'Medium', high: 'High', unknown: 'Not measured' };

const plural = (n, one, many = `${one}s`) => `${n.toLocaleString('en')} ${n === 1 ? one : many}`;
const pick = (n, one, many) => (n === 1 ? one : many);
const pass = (headline, value, more) => ({ status: 'pass', headline, value, ...more });
const unknown = (headline) => ({ status: 'unknown', headline, value: '' });
const grade = (n, good, poor) => (n <= good ? 'pass' : n <= poor ? 'medium' : 'high');
const seconds = (ms) => `${(ms / 1000).toFixed(1)} s`;
const millis = (ms) => (ms >= 1000 ? seconds(ms) : `${Math.round(ms)} ms`);
const size = (b) => (b >= 1e6 ? `${(b / 1e6).toFixed(1)} MB` : `${Math.round(b / 1e3).toLocaleString('en')} KB`);

// Limits published by Google for web vitals, and by Lighthouse for the lab-only metrics.
export const METRICS = {
  lcp: { about: 'How long until the main picture or headline appears.', short: 'LCP', name: 'Largest Contentful Paint', plain: 'Main content appears', good: 2500, poor: 4000, desktop: [1200, 2400], format: seconds },
  inp: { about: 'How long the page takes to react when someone taps.', short: 'INP', name: 'Interaction to Next Paint', plain: 'Reacts to a tap', good: 200, poor: 500, format: millis },
  cls: { about: 'How much the page jumps around while it loads.', short: 'CLS', name: 'Cumulative Layout Shift', plain: 'Page stays still', good: 0.1, poor: 0.25, format: (v) => v.toFixed(2) },
  fcp: { about: 'How long the screen stays blank.', short: 'FCP', name: 'First Contentful Paint', plain: 'First thing appears', good: 1800, poor: 3000, desktop: [934, 1600], format: seconds },
  ttfb: { about: 'How long the server takes to start sending the page.', short: 'TTFB', name: 'Time to First Byte', plain: 'Server answers', good: 800, poor: 1800, format: millis },
  tbt: { about: 'How long the page is too busy to react while it loads.', short: 'TBT', name: 'Total Blocking Time', plain: 'Too busy to react', good: 200, poor: 600, desktop: [150, 350], format: millis },
  si: { about: 'How quickly the first screen fills in.', short: 'SI', name: 'Speed Index', plain: 'Page fills in', good: 3400, poor: 5800, desktop: [1311, 2300], format: seconds },
};
// Lighthouse is stricter in its computer test. Real visitors are held to the same limits on every device.
export const limits = (key, { device, real } = {}) => {
  const m = METRICS[key];
  return device === 'desktop' && !real && m.desktop ? { good: m.desktop[0], poor: m.desktop[1] } : { good: m.good, poor: m.poor };
};
export const rate = (key, v, how) => { const { good, poor } = limits(key, how); return v <= good ? 'good' : v <= poor ? 'fair' : 'poor'; };
const share = (n, total) => (total ? n / total : 0);
const pageItem = (p, note) => ({ label: p.title || (p.kind === 'home' ? 'Homepage' : p.path), path: p.path, note });

// Where a number came from. Shown beside it, so a test result is never mistaken for what visitors got.
export const SOURCES = { visitors: 'Real visitors', test: 'Test run', request: 'One request' };

// Real visitors beat a lab test, so field data is used whenever there is any.
const metric = (key, label, format, say) => (d) => {
  const real = d.speed.field?.[key]?.p75, value = real ?? d.speed.lab[key];
  if (!Number.isFinite(value)) return unknown(`Lighthouse didn’t return a result for ${label}.`);
  const { good, poor } = METRICS[key], status = grade(value, good, poor);
  const evidence = real === undefined ? 'One Lighthouse test run on a simulated mid-range phone.' : `Real Chrome visitors on phones ${d.speed.field.scope === 'homepage' ? 'to the homepage' : 'across the whole site'}, past 28 days, 75th percentile.`;
  return { status, value: format(value), headline: say(format(value), status === 'pass'), evidence, source: real === undefined ? 'test' : 'visitors' };
};

// Things on the homepage that Lighthouse found while it was open in the test browser.
const counted = (key, { medium, high, none, some }) => ({ speed }) => {
  const list = speed.found?.[key];
  if (!list) return unknown('Lighthouse didn’t return a result for this.');
  const n = list.length, about = { source: 'test', evidence: 'Found by Lighthouse on the homepage, at phone size. Other pages were not tested for this.' };
  if (!n) return pass(none, 'None found', about);
  return { ...about, status: n >= high ? 'high' : n >= medium ? 'medium' : 'low', value: `${n} found`, headline: some(n), items: list };
};

const keyPage = (key, label, severity) => ({ links }) => {
  const found = links.basics[key];
  if (found.status === 'found') return pass(`There is ${label}.`, 'Found', { items: [{ label: found.label || found.path, path: found.path }] });
  if (found.status === 'unknown') return unknown(`We couldn’t tell whether there is ${label}. The menu may be added by a script, or the site didn’t answer.`);
  return { status: severity, value: 'Not found', headline: `We couldn’t find ${label}.`, evidence: 'Looked through every link in the homepage code and tried the usual addresses. A page with an unusual name could be missed.' };
};

// Some sites send an almost empty page and build it with scripts, so there is nothing in the code to judge.
const BUILT = 'This site builds its pages in the browser, so there was nothing in the code to read.';
const readable = (d) => d.pages.filter((p) => !p.shell);

function compareField({ pages }, field, label) {
  const groups = new Map();
  for (const p of pages) if (p[field]) groups.set(p[field].toLowerCase(), [...(groups.get(p[field].toLowerCase()) ?? []), p]);
  const missing = pages.filter((p) => !p[field]);
  const repeated = [...groups.values()].filter((g) => g.length > 1).flat();
  const bad = missing.length + repeated.length;
  if (!bad) return pass(pages.length === 1 ? `The homepage has a ${label}.` : `Every page we read has its own ${label}.`, `${pages.length} of ${pages.length}`);
  return {
    status: share(bad, pages.length) >= 0.5 ? 'medium' : 'low',
    value: [missing.length && `${missing.length} missing`, repeated.length && `${repeated.length} repeated`].filter(Boolean).join(', '),
    headline: pages.length === 1 ? `The homepage has no ${label}.` : `${bad} of the ${pages.length} pages we read ${pick(bad, 'has', 'have')} a missing or repeated ${label}.`,
    items: [...missing.map((p) => pageItem(p, 'Missing')), ...repeated.map((p) => pageItem(p, `Repeated: ${p[field].slice(0, 90)}`))],
  };
}

// Website builders and file hosts. Their files belong to the site, even though the address differs.
const HOSTING = /(^|\.)(shopify|shopifycdn|myshopify|wp|wixstatic|parastorage|squarespace|squarespace-cdn|sqspcdn|website-files|webflow|framerusercontent|cloudfront|akamaized|akamaihd|fastly|jsdelivr|unpkg|cloudflare|bootstrapcdn|ajax\.googleapis|azureedge|b-cdn|hubspotusercontent)\.(com|net|io)$/;
const family = (host) => {
  const parts = host.replace(/^www\./, '').split('.'), double = /^(co|com|org|net|gov|ac|edu)$/.test(parts.at(-2)) && parts.at(-1).length === 2;
  return parts.slice(double ? -3 : -2).join('.');
};
export const isOwn = (url, host) => { try { const other = new URL(url).hostname; return family(other) === family(host) || HOSTING.test(other); } catch { return false; } };

export const CORE = ['lcp', 'inp', 'cls'];
const last = (list) => list?.findLast((v) => v !== null && v !== undefined);

// Compares the latest week with 12 weeks earlier. Each week covers 28 days, so the two don't overlap.
export function direction(series, key) {
  const list = series ?? [], to = list.at(-1), from = list.at(-13);
  if (!Number.isFinite(to) || !Number.isFinite(from)) return { way: 'unknown' };
  // Tiny layout shifts jump by large percentages without anyone noticing.
  const change = from ? (to - from) / from : 0, still = Math.abs(change) < 0.05 || (key === 'cls' && Math.abs(to - from) < 0.02);
  return { from, to, change, way: still ? 'steady' : change > 0 ? 'worse' : 'better' };
}

export const CHECKS = [
  {
    id: 'speed.fcp', area: 'loading', name: 'First thing appears', needs: ['speed'],
    rule: 'Passes at 1.8 s or less. High above 3 s. Google’s limits for First Contentful Paint (FCP).',
    run: metric('fcp', 'first paint', seconds, (v, ok) => (ok ? `Something appears on screen in ${v}.` : `The screen stays blank for ${v}.`)),
    why: 'A blank screen feels like a broken link. The sooner anything appears, the more willing people are to wait for the rest.',
    owner: ['Remove plugins, widgets and trackers you no longer use, since many load before anything else.', 'Use one or two fonts instead of several.', 'Ask a developer to look at files that block the page from drawing.'],
    dev: 'Cut render-blocking CSS and scripts in the head. Preload only what the first screen needs.',
    code: `<link rel="preload" href="/css/base.css" as="style">
<link rel="stylesheet" href="/css/base.css">
<script src="/js/app.js" defer></script>`,
  },
  {
    id: 'speed.index', area: 'loading', name: 'Page fills in', needs: ['speed'],
    rule: 'Passes at 3.4 s or less. High above 5.8 s. Lighthouse limits for Speed Index on mobile.',
    run: metric('si', 'Speed Index', seconds, (v, ok) => (ok ? `The first screen fills in quickly, at ${v}.` : `The first screen fills in slowly, with a Speed Index of ${v}.`)),
    why: 'This follows the whole first screen, not one moment. A high number means people watch the page assemble itself.',
    owner: ['Keep the top of the homepage simple: one image, one message, one button.', 'Avoid effects that fade or slide content in as the page opens.'],
    dev: 'Send above-the-fold content as HTML instead of building it with JavaScript, and don’t hide it behind entrance animations.',
    code: `/* Keep the first section visible without JavaScript */
main > section:first-of-type [data-animate] {
  opacity: 1;
  transform: none;
}`,
  },
  {
    id: 'speed.server', area: 'loading', name: 'Server answers', needs: ['home'],
    rule: 'Passes at 800 ms or less, medium above that. Google’s suggested limit for Time to First Byte, measured once from where this tool runs.',
    run: ({ home }) => {
      const value = `${Math.round(home.ms).toLocaleString('en')} ms`, ok = home.ms <= 800;
      return { status: ok ? 'pass' : 'medium', value, headline: ok ? `The site answered in ${value}.` : `The site took ${value} to start answering.`, evidence: 'Based on a single request, including travel time. Run the check again before acting on it.', source: 'request' };
    },
    why: 'Nothing can load until the server answers, so a slow start delays everything after it.',
    owner: ['Run this check again at another time of day to see if it was a one-off.', 'If it stays slow, ask your hosting company about caching or a faster plan.'],
    dev: 'Cache the HTML at the edge, then look for slow database queries and API calls made while the page is built.',
    code: `# Let a CDN keep a copy, and refresh it in the background
Cache-Control: public, s-maxage=300, stale-while-revalidate=86400`,
  },
  {
    id: 'speed.lcp', area: 'vitals', name: 'Main content appears', needs: ['speed'],
    rule: 'Passes at 2.5 s or less. High above 4 s. These are Google’s Core Web Vitals limits for Largest Contentful Paint (LCP).',
    run: metric('lcp', 'loading time', seconds, (v, ok) => (ok ? `The main content appears in ${v} on a phone.` : `The main content takes ${v} to appear on a phone.`)),
    why: 'Until the main picture or headline appears, a visitor is looking at an unfinished page and can easily leave.',
    owner: ['Open the homepage on your phone and note the first large image you see.', 'Replace it with a smaller file. Aim for under 300 KB.', 'If the top of the page is a slideshow or video, try one still image instead.'],
    dev: 'Find the LCP element, then load it early. Never lazy-load it, and serve a size that fits the viewport.',
    code: `<img src="hero-800.webp"
  srcset="hero-400.webp 400w, hero-800.webp 800w, hero-1600.webp 1600w"
  sizes="100vw" width="1600" height="900"
  fetchpriority="high" alt="">`,
  },
  {
    id: 'speed.inp', area: 'vitals', name: 'Reacts to a tap', needs: ['speed'],
    rule: 'Passes at 200 ms or less. High above 500 ms. Google’s Core Web Vitals limits for Interaction to Next Paint (INP). Only real visitors can produce this number.',
    run: (d) => (d.speed.field?.inp ? metric('inp', 'taps', millis, (v, ok) => (ok ? `The site reacts to taps in ${v}.` : `The site takes ${v} to react to a tap.`))(d)
      : unknown(d.speed.source === 'local' ? 'This one needs real visitors, so a lab test can’t measure it. Add a free Google key to see it.' : 'Google doesn’t have enough visitor data for this site.')),
    why: 'When a tap does nothing for half a second, people tap again or give up. It matters most on menus, forms and buttons.',
    owner: ['Try your menu, forms and main buttons on an ordinary phone.', 'If they feel slow, switch off the add-ons that change those parts and try again.'],
    dev: 'Break up long tasks in event handlers. Update the screen first, then do analytics and other work.',
    code: `button.addEventListener('click', async () => {
  button.classList.add('is-busy');   // paint first
  await scheduler.yield?.();
  await submitForm();
  sendAnalytics();
});`,
  },
  {
    id: 'speed.cls', area: 'vitals', name: 'Page stays still', needs: ['speed'],
    rule: 'Passes at 0.1 or less. High above 0.25. Google’s Core Web Vitals limits for Cumulative Layout Shift (CLS).',
    run: metric('cls', 'page movement', (v) => v.toFixed(2), (v, ok) => (ok ? 'The page stays steady while it loads.' : 'Parts of the page jump around while it loads.')),
    why: 'When things move during loading, people lose their place or tap the wrong button.',
    owner: ['Load the homepage on your phone and watch for anything that pushes the page down.', 'Common causes are banners, pop-ups, ads and embedded widgets.', 'Turn those off one at a time to find the one responsible.'],
    dev: 'Reserve space before content arrives. Set width and height on images, and a min-height on containers that scripts fill in.',
    code: `<img src="hero.jpg" width="1200" height="800" alt="">

.widget-slot { min-height: 48px; }`,
  },
  {
    id: 'speed.tbt', area: 'vitals', name: 'Free to react', needs: ['speed'],
    rule: 'Passes at 200 ms or less. High above 600 ms. Lighthouse limits for Total Blocking Time (TBT) on mobile.',
    run: metric('tbt', 'responsiveness', millis, (v, ok) => (ok ? 'The page stays free to react while it loads.' : `The page is too busy to react for ${v} while it loads.`)),
    why: 'A page can look ready but ignore taps because code is still running. People read that as broken.',
    owner: ['List the plugins, chat boxes and trackers on your site.', 'Remove the ones you no longer use.', 'Ask a developer to check whether removed ones left code behind.'],
    dev: 'Profile the main thread. Defer non-critical scripts and load widgets when they are needed instead of on page load.',
    code: `<script src="/js/reviews.js" defer></script>

// Load a widget only once it scrolls into view
new IntersectionObserver((entries, observer) => {
  if (!entries[0].isIntersecting) return;
  observer.disconnect();
  import(widgetUrl);
}).observe(element);`,
  },
  {
    id: 'visitors.vitals', area: 'visitors', name: 'Core Web Vitals pass', needs: ['history'],
    rule: 'Passes when LCP, INP and CLS are all good for at least 75% of phone visits, which is how Google assesses a site. High if any of them is rated poor.',
    run: ({ history }) => {
      const m = history.phone?.metrics, have = CORE.filter((k) => last(m?.[k]?.p75) !== undefined);
      if (!have.length) return unknown('Google doesn’t have enough phone visits to this site.');
      const rated = have.map((k) => [k, rate(k, last(m[k].p75))]), bad = rated.filter(([, r]) => r !== 'good');
      const evidence = `Chrome UX Report, phone visits across the whole site, 28 days to ${last(history.phone.weeks)}.`, source = 'visitors';
      if (!bad.length) return pass('Across the whole site, phone visitors get good Core Web Vitals.', 'Passing', { evidence, source });
      return { status: rated.some(([, r]) => r === 'poor') ? 'high' : 'medium', value: `${bad.map(([k]) => METRICS[k].short).join(', ')} failing`, headline: `Across the whole site, phone visitors don’t get a good ${bad.map(([k]) => METRICS[k].short).join(' or ')}.`, evidence, source };
    },
    why: 'This is what Chrome recorded for people who really visited, on their own phones and connections. It’s also the data Google uses when it looks at page experience.',
    owner: ['Open the Vitals floor of this report and start with the metric that is failing.', 'After a fix, wait. This is a 28-day average, so it takes about four weeks to show fully.'],
    dev: 'Fix the failing metric on the template with the most traffic first. Confirm in the lab, then watch the weekly trend.',
  },
  {
    id: 'visitors.trend', area: 'visitors', name: 'Holding steady or better', needs: ['history'],
    rule: 'Compares the latest phone figures with 12 weeks earlier. Low when LCP, INP or CLS is over 10% worse, medium when that also pushes it into a worse rating. This is our own limit.',
    run: ({ history }) => {
      const moves = CORE.map((k) => ({ k, ...direction(history.phone?.metrics[k]?.p75, k) })).filter((x) => x.change !== undefined);
      if (!moves.length) return unknown('There isn’t enough history yet to see a direction.');
      const worse = moves.filter((x) => x.change > 0.1 && x.way === 'worse').sort((a, b) => b.change - a.change);
      const evidence = moves.map((x) => `${METRICS[x.k].short}: ${METRICS[x.k].format(x.from)} then, ${METRICS[x.k].format(x.to)} now.`).join(' '), source = 'visitors';
      if (!worse.length) return pass('Speed for real visitors has held steady or improved.', 'Steady', { evidence, source });
      const top = worse[0];
      return { status: worse.some((x) => rate(x.k, x.to) !== rate(x.k, x.from)) ? 'medium' : 'low', value: `${METRICS[top.k].short} ${Math.round(top.change * 100)}% worse`, headline: `${METRICS[top.k].short} got ${Math.round(top.change * 100)}% worse for real visitors in 12 weeks.`, evidence, source };
    },
    why: 'Sites slow down gradually as add-ons, tracking and bigger images pile up. A trend catches it before visitors complain.',
    owner: ['Think about what changed in that time: a new plugin, theme, video or banner.', 'Switch the newest addition off for a day and test the site again.'],
    dev: 'Line the trend up with your release dates, then compare Lighthouse runs from before and after.',
  },
  {
    id: 'visitors.back', area: 'visitors', name: 'Instant back button', needs: ['history'],
    rule: 'Low when the Back button makes up at least 5% of phone visits and fewer than half of those open instantly. This is our own limit.',
    run: ({ history }) => {
      const a = history.phone?.arrivals;
      if (!a) return unknown('Google doesn’t have enough phone visits to this site.');
      const slow = a.back_forward ?? 0, instant = a.back_forward_cache ?? 0, all = slow + instant, part = all ? instant / all : 1;
      const value = `${Math.round(part * 100)}% instant`, evidence = `Back and forward moves are ${Math.round(all * 100)}% of phone visits.`, source = 'visitors';
      if (all < 0.05 || part >= 0.5) return pass('Going back to a page is usually instant.', value, { evidence, source });
      return { status: 'low', value, headline: `Only ${Math.round(part * 100)}% of Back button presses open instantly.`, evidence, source };
    },
    why: 'People hop between a list and its pages all the time. When Back has to load the page again, browsing feels like hard work.',
    owner: ['Ask a developer to test “back/forward cache” in Chrome’s developer tools.', 'Chat and tracking widgets are common causes, so check those first.'],
    dev: 'Run the back/forward cache test in DevTools under Application. Remove unload handlers and avoid Cache-Control: no-store on pages.',
    code: `// Blocks instant Back in most browsers
window.addEventListener('unload', save);

// Use this instead
window.addEventListener('pagehide', save);`,
  },
  {
    id: 'speed.weight', area: 'weight', name: 'Page download size', needs: ['speed'],
    rule: 'Passes at 3 MB or less. High above 6 MB. This is our own limit, not an official one.',
    run: ({ speed: { weight } }) => {
      if (!weight.bytes) return unknown('Lighthouse didn’t return a download size.');
      const status = grade(weight.bytes, 3e6, 6e6), value = size(weight.bytes);
      return { status, value, headline: status === 'pass' ? `The homepage downloads a reasonable ${value}.` : `The homepage makes a phone download ${value}.`, evidence: `${weight.requests.toLocaleString('en')} requests in one Lighthouse test run.`, source: 'test' };
    },
    why: 'Heavy pages are slow on weak connections and use up visitors’ mobile data.',
    owner: ['Compress large homepage images before uploading them.', 'Remove homepage sections that few people scroll to.', 'Swap background videos for a still image.'],
    dev: 'Use the download breakdown in this report to find the largest type, then serve responsive image sizes and drop unused bundles.',
    code: `<img src="photo-800.webp" srcset="photo-400.webp 400w, photo-800.webp 800w"
  sizes="(max-width: 700px) 100vw, 400px" loading="lazy" alt="">`,
  },
  {
    id: 'weight.images', area: 'weight', name: 'Right-sized images', needs: ['speed'],
    rule: 'Adds up what Lighthouse says better sizes and formats would save on the homepage. Low from 100 KB, medium from 500 KB, high from 2 MB. This is our own limit.',
    run: ({ speed: { images } }) => {
      if (!images) return unknown('Lighthouse didn’t return a result for images.');
      const b = images.bytes, more = { source: 'test', evidence: 'Estimated by Lighthouse at phone size. The full saving is rarely reached.' };
      if (b < 1e5) return pass('Homepage images are a sensible size.', b ? `${size(b)} to save` : 'Nothing to save', more);
      return { ...more, status: b >= 2e6 ? 'high' : b >= 5e5 ? 'medium' : 'low', value: `${size(b)} to save`, headline: `Homepage images could be about ${size(b)} smaller.`, items: images.items };
    },
    why: 'Pictures are often the heaviest part of a page, and sending one far bigger than the screen wastes time and data.',
    owner: ['Start with the images at the top of the list below.', 'Resize each one to the largest size it’s shown at, then save it as WebP.', 'Free tools such as Squoosh do both in the browser.'],
    dev: 'Serve AVIF or WebP through srcset, so phones never get the computer-sized file.',
    code: `<picture>
  <source type="image/avif" srcset="photo-400.avif 400w, photo-800.avif 800w" sizes="100vw">
  <img src="photo-800.jpg" width="800" height="600" loading="lazy" alt="">
</picture>`,
  },
  {
    id: 'weight.unused', area: 'weight', name: 'Code that gets used', needs: ['speed'],
    rule: 'Adds up the JavaScript that the homepage downloads but doesn’t run. Low from 150 KB, medium from 500 KB. This is our own limit.',
    run: ({ speed: { unused } }) => {
      if (!unused) return unknown('Lighthouse didn’t return a result for unused code.');
      const b = unused.bytes, more = { source: 'test', evidence: 'Measured by Lighthouse while the homepage loads. Some of this code may run later, after a tap.' };
      if (b < 1.5e5) return pass('Little of the JavaScript goes unused.', b ? `${size(b)} unused` : 'None unused', more);
      return { ...more, status: b >= 5e5 ? 'medium' : 'low', value: `${size(b)} unused`, headline: `The homepage downloads ${size(b)} of JavaScript it doesn’t use.`, items: unused.items };
    },
    why: 'Phones have to download and read code before they can ignore it, which holds up everything else.',
    owner: ['Match the addresses below to the plugins and trackers you know.', 'Remove any you don’t need. Pass the rest to a developer.'],
    dev: 'Split bundles by route, import heavy features on demand, and drop polyfills for browsers you no longer support.',
    code: `openGallery.addEventListener('click', async () => {
  const { start } = await import('./gallery.js');
  start();
});`,
  },
  {
    id: 'speed.scripts', area: 'weight', name: 'Outside scripts', needs: ['home'],
    rule: 'Passes at 10 or fewer script files from other addresses in the homepage code. Medium above 25. This is our own limit.',
    run: ({ home, host }) => {
      const items = home.page.scripts.filter((s) => !isOwn(s, host)).map((s) => ({ label: new URL(s).host, url: s }));
      const n = items.length, evidence = 'Counted in the page’s starting code, so scripts added later are missing. A second address of your own counts as outside.';
      return { status: n <= 10 ? 'pass' : n > 25 ? 'medium' : 'low', value: String(n), items, evidence, headline: `${plural(n, 'script')} on the homepage ${pick(n, 'comes', 'come')} from outside the site.` };
    },
    why: 'Each chat box, tracker or pop-up adds code from another company, and each one can slow the site down.',
    owner: ['Go through the list below and match each name to something you use.', 'Remove anything you don’t recognise or need.'],
    dev: 'Look for leftovers from removed plugins and old tags in your tag manager. Defer the rest or load them after interaction.',
    code: '<script src="https://example.com/widget.js" defer></script>',
  },
  {
    id: 'access.contrast', area: 'access', name: 'Readable text', needs: ['speed'],
    rule: 'Text needs a contrast of 4.5 to 1, or 3 to 1 when it’s large (WCAG AA). Low for a few failures, medium from 5, high from 25.',
    run: counted('contrast', { medium: 5, high: 25, none: 'Text stands out well from its background.', some: (n) => `${plural(n, 'piece')} of text ${pick(n, 'is', 'are')} too faint to read easily.` }),
    why: 'Pale text is hard to read in sunlight, on a cheap screen, or for anyone whose sight isn’t perfect.',
    owner: ['Find the text listed below on your homepage.', 'Make it darker, or make the background behind it plainer.', 'Pay most attention to buttons, prices and small print.'],
    dev: 'Fix it in your colour tokens, not element by element. DevTools shows the ratio in the colour picker.',
    code: `:root {
  --text-soft: #5b5b66;   /* instead of #9a9aa5, which is too pale on white */
}`,
  },
  {
    id: 'access.names', area: 'access', name: 'Named buttons and fields', needs: ['speed'],
    rule: 'Buttons, links and form fields need a name that a screen reader can say. Medium for any failure, high from 8.',
    run: counted('names', { medium: 1, high: 8, none: 'Buttons, links and fields all have names.', some: (n) => `${plural(n, 'button, link or field', 'buttons, links or fields')} ${pick(n, 'has', 'have')} no name.` }),
    why: 'Someone using a screen reader hears only “button” or “link”, with no idea what it does.',
    owner: ['This usually affects icons, such as a menu, search or social media button.', 'Pass the list below to a developer. Each one is a small fix.'],
    dev: 'Give icon-only controls an aria-label, and tie every field to a visible label.',
    code: `<button type="button" aria-label="Open menu">…</button>

<label for="email">Email</label>
<input id="email" type="email" autocomplete="email">`,
  },
  {
    id: 'access.targets', area: 'access', name: 'Easy to tap', needs: ['speed'],
    rule: 'Buttons and links need about 24 by 24 pixels of room (WCAG 2.2 AA). Low for a few failures, medium from 5.',
    run: counted('targets', { medium: 5, high: Infinity, none: 'Buttons and links are big enough to tap.', some: (n) => `${plural(n, 'button or link', 'buttons or links')} ${pick(n, 'is', 'are')} too small or too close together to tap reliably.` }),
    why: 'Small targets make people miss, especially with large thumbs, shaky hands or a moving train.',
    owner: ['Try the items below on your phone with your thumb.', 'Give them more space, or make them bigger.'],
    dev: 'Add padding instead of enlarging the icon, and leave space between neighbouring links.',
    code: `.icon-link {
  display: inline-grid;
  place-items: center;
  min-width: 44px;
  min-height: 44px;
}`,
  },
  {
    id: 'access.alt', area: 'access', name: 'Image descriptions', needs: ['pages'],
    rule: 'Flags images with no alt attribute on the pages we read. Low below 20% of images, medium at 20% or more. Empty alt text is fine for decoration.',
    run: (d) => {
      const pages = readable(d), bad = [];
      if (!pages.length) return unknown(BUILT);
      let total = 0;
      for (const p of pages) {
        for (const i of p.images) {
          if (i.hidden || !i.src || i.src.startsWith('data:')) continue;
          total++;
          if (i.alt === undefined) bad.push({ label: fileName(i.src) || 'Image', path: p.path, note: 'No alt attribute' });
        }
      }
      if (!total) return unknown('No images were found in the code of the pages we read.');
      if (!bad.length) return pass('Images on the pages we read have descriptions where needed.', plural(total, 'image'));
      return { status: share(bad.length, total) >= 0.2 ? 'medium' : 'low', value: `${bad.length} of ${total}`, headline: `${plural(bad.length, 'image')} ${pick(bad.length, 'has', 'have')} no description for people who can’t see ${pick(bad.length, 'it', 'them')}.`, items: bad };
    },
    why: 'Screen readers read this text aloud to blind visitors, and Google Images uses it to understand the picture.',
    owner: ['Open the image in your website editor and look for “alt text” or “description”.', 'Say what the picture shows in a few words.'],
    dev: 'Make alt a required field in your image component. Use an empty alt only for decoration.',
    code: `<img src="team.jpg" alt="Four people repairing a bicycle">
<img src="swirl.svg" alt="">   <!-- decoration -->`,
  },
  {
    id: 'access.zoom', area: 'access', name: 'Fits phones and zooms', needs: ['pages'],
    rule: 'High when the homepage isn’t set up for phone screens. Medium when it stops people zooming in to at least twice the size.',
    run: ({ pages: [home] }) => {
      if (!home.viewport) return { status: 'high', value: 'Not set up', headline: 'The homepage isn’t set up for phone screens.', evidence: 'There is no viewport tag, so phones show a shrunken computer page.' };
      const set = Object.fromEntries(home.viewport.toLowerCase().split(/[,;]/).map((s) => s.split('=').map((x) => x.trim())));
      const locked = ['no', '0'].includes(set['user-scalable']) || Number(set['maximum-scale']) < 2;
      if (locked) return { status: 'medium', value: 'Zoom blocked', headline: 'The site tells phones not to let people zoom in.', evidence: `viewport: ${home.viewport}. iPhones ignore this, but many other phones don’t.` };
      return pass('The site fits phone screens and allows zooming.', 'Allowed');
    },
    why: 'Plenty of people pinch to zoom because the text is too small for them. Blocking it locks them out.',
    owner: ['Look in your theme or site settings for an option about zooming on phones, and allow it.', 'If there isn’t one, pass this to a developer. It’s a one-line fix.'],
    dev: 'Drop maximum-scale and user-scalable from the viewport tag.',
    code: '<meta name="viewport" content="width=device-width, initial-scale=1">',
  },
  {
    id: 'access.lang', area: 'access', name: 'Language is set', needs: ['pages'],
    rule: 'Each page we read needs a language in its html tag. Low whenever one is missing.',
    run: ({ pages }) => {
      const bad = pages.filter((p) => !p.lang);
      if (!bad.length) return pass('The pages say which language they’re in.', pages[0].lang);
      return { status: 'low', value: `${bad.length} missing`, headline: `${pages.length === 1 ? 'The homepage doesn’t' : `${bad.length} of the ${pages.length} pages we read ${pick(bad.length, 'doesn’t', 'don’t')}`} say which language ${pick(bad.length, 'it’s', 'they’re')} in.`, items: bad.map((p) => pageItem(p, 'No lang attribute')) };
    },
    why: 'Screen readers use it to pick the right voice, and browsers use it to offer a translation.',
    owner: ['Check the language in your website’s general settings.', 'If it’s already right, ask a developer to add it to the page template.'],
    dev: 'Set it on the html element, with a region only when it matters.',
    code: '<html lang="en">',
  },
  {
    id: 'search.index', area: 'search', name: 'Visible to search', needs: ['pages', 'robots'],
    rule: 'High if the homepage is marked noindex or robots.txt shuts out every search engine. Low if only other pages are marked noindex, since that’s often on purpose.',
    run: ({ pages, robots }) => {
      if (robots.blocksAll) return { status: 'high', value: 'Blocked', headline: 'robots.txt tells every search engine to stay away.', evidence: 'It contains “Disallow: /” for all search engines.', items: [{ label: 'robots.txt', path: '/robots.txt' }] };
      const bad = pages.filter((p) => p.robots.split(',').some((t) => /^(noindex|none)$/.test(t.trim())));
      if (!bad.length) return pass('Search engines are allowed to list the pages we read.', 'Allowed');
      const home = bad.some((p) => p.kind === 'home');
      return { status: home ? 'high' : 'low', value: home ? 'Blocked' : `${bad.length} hidden`, headline: home ? 'The homepage tells search engines to stay away.' : `${plural(bad.length, 'page')} ${pick(bad.length, 'asks', 'ask')} search engines not to list ${pick(bad.length, 'it', 'them')}.`, evidence: home ? '' : 'That’s fine if it’s on purpose, for example on a login or thank-you page.', items: bad.map((p) => pageItem(p, `robots: ${p.robots}`)) };
    },
    why: 'A blocked page won’t appear in Google, however good it is.',
    owner: ['Ask whoever built the site whether this is on purpose. It’s sometimes left over from before launch.', 'Look for “discourage search engines” or “noindex” in your site or SEO settings.'],
    dev: 'Check the robots meta tag, the X-Robots-Tag header and robots.txt, and make sure staging settings didn’t go live.',
    code: `<!-- Remove this from public pages -->
<meta name="robots" content="noindex">`,
  },
  {
    id: 'search.title', area: 'search', name: 'Page titles', needs: ['pages'],
    rule: 'Each page we read needs its own title. Low when under half have a problem, medium at half or more.',
    run: (d) => compareField(d, 'title', 'title'),
    why: 'The title is usually the link people see in Google. If titles repeat, people can’t tell your pages apart.',
    owner: ['Open each page below in your website editor and find its SEO or search settings.', 'Write a title that says what the page is, then your name.'],
    dev: 'Build the title from the page’s own heading, with the site name at the end.',
    code: '<title>Bicycle repairs in Leeds | Pedal &amp; Co</title>',
  },
  {
    id: 'search.meta', area: 'search', name: 'Search descriptions', needs: ['pages'],
    rule: 'Each page we read needs its own meta description. Low when under half have a problem, medium at half or more.',
    run: (d) => compareField(d, 'description', 'search description'),
    why: 'Google often shows this text under your link. Without it, Google picks a piece of the page for you.',
    owner: ['Open each page below in your website editor and find its SEO or search settings.', 'Write one or two sentences, up to about 155 characters.'],
    dev: 'Leave the tag out when there’s nothing to say. A repeated description is worse than none.',
    code: '<meta name="description" content="Same-day bicycle repairs, from punctures to full services.">',
  },
  {
    id: 'search.heading', area: 'search', name: 'Main headings', needs: ['pages'],
    rule: 'Each page we read needs an H1 heading. Low whenever one is missing.',
    run: (d) => {
      const pages = readable(d), bad = pages.filter((p) => !p.h1), n = pages.length;
      if (!n) return unknown(BUILT);
      if (!bad.length) return pass(n === 1 ? 'The homepage has a main heading.' : 'Every page we read has a main heading.', `${n} of ${n}`);
      return { status: 'low', value: `${bad.length} missing`, headline: n === 1 ? 'The homepage has no main heading.' : `${bad.length} of the ${n} pages we read ${pick(bad.length, 'has', 'have')} no main heading.`, items: bad.map((p) => pageItem(p, 'No H1')) };
    },
    why: 'The main heading tells visitors and search engines what the page is about.',
    owner: ['In your website editor, set the page’s main title to “Heading 1”.', 'If the heading is part of a picture, replace it with real text.'],
    dev: 'On the homepage, a visually hidden H1 is enough if the logo is the only heading.',
    code: '<h1 class="visually-hidden">Pedal &amp; Co, bicycle repairs in Leeds</h1>',
  },
  {
    id: 'search.share', area: 'search', name: 'Link previews', needs: ['home'],
    rule: 'The homepage needs a share title and picture (Open Graph tags). Low when one is missing, medium when both are.',
    run: ({ home: { page: { share: s } } }) => {
      const gaps = [!s.title && 'title', !s.image && 'picture'].filter(Boolean);
      if (!gaps.length) return pass('Shared links show a title and a picture.', 'Set up');
      return { status: gaps.length === 2 ? 'medium' : 'low', value: `No ${gaps.join(' or ')}`, headline: `Links to the homepage have no ${gaps.join(' or ')} set for sharing.`, evidence: 'Apps such as WhatsApp, LinkedIn and Slack then guess, or show a bare link.' };
    },
    why: 'When someone shares your site in a chat or a post, the preview decides whether anyone taps it.',
    owner: ['Look for “social sharing image” in your website or SEO settings.', 'Use a picture 1200 by 630 pixels, with any text kept large.'],
    dev: 'Set these on every page, with absolute image addresses.',
    code: `<meta property="og:title" content="Pedal &amp; Co">
<meta property="og:description" content="Same-day bicycle repairs.">
<meta property="og:image" content="https://example.com/share.png">
<meta name="twitter:card" content="summary_large_image">`,
  },
  {
    id: 'search.sitemap', area: 'search', name: 'Sitemap', needs: ['robots'],
    rule: 'Low when robots.txt doesn’t name a sitemap and there is none at /sitemap.xml.',
    run: ({ robots }) => {
      if (robots.sitemap) return pass('There is a sitemap for search engines.', 'Found', { items: [{ label: 'Sitemap', url: robots.sitemap }] });
      if (robots.sitemap === null) return unknown('The site didn’t let us check for a sitemap.');
      return { status: 'low', value: 'Not found', headline: 'We couldn’t find a sitemap.', evidence: 'Looked in robots.txt and at /sitemap.xml.' };
    },
    why: 'A sitemap lists your pages, so search engines find new ones sooner. It matters most for large or new sites.',
    owner: ['Most website builders make one for you. Look for “sitemap” in the SEO settings.', 'Submit its address in Google Search Console, which is free.'],
    dev: 'Generate it at build time and name it in robots.txt.',
    code: `# robots.txt
User-agent: *
Allow: /
Sitemap: https://example.com/sitemap.xml`,
  },
  {
    id: 'search.schema', area: 'search', name: 'Structured data', needs: ['pages'],
    rule: 'Low when none of the pages we read has schema.org data in its code.',
    run: ({ pages }) => {
      const types = [...new Set(pages.flatMap((p) => p.schema).map((t) => t.split('/').pop()))];
      const evidence = 'Looked in the page’s starting code. Data added later by a script would not be seen.';
      if (types.length) return pass('The pages describe themselves to Google.', plural(types.length, 'type'), { evidence, items: types.slice(0, 12).map((t) => ({ label: t })) });
      return { status: 'low', value: 'None', headline: 'None of the pages we read describes itself to Google.', evidence };
    },
    why: 'This hidden data can add ratings, prices, opening hours or dates to your search result.',
    owner: ['Decide what fits your site: a business, articles, products, events or recipes.', 'Many SEO plugins add it once you fill in your details.'],
    dev: 'Add JSON-LD for the page’s main subject, then validate it with Google’s Rich Results Test.',
    code: `<script type="application/ld+json">
{ "@context": "https://schema.org", "@type": "LocalBusiness",
  "name": "Pedal & Co", "telephone": "+44 113 496 0000" }
</script>`,
  },
  {
    id: 'trust.secure', area: 'trust', name: 'Secure connection', needs: ['secure', 'home'],
    rule: 'Medium when the http:// address opens without switching to a secure connection, or when the homepage loads files over http.',
    run: ({ secure, home: { page } }) => {
      if (secure.upgrades === false) return { status: 'medium', value: 'Not forced', headline: 'The site can be opened without a secure connection.', evidence: 'The http:// address answered without moving to https://.' };
      if (page.insecure.length) return { status: 'medium', value: `${page.insecure.length} insecure`, headline: `The homepage asks for ${plural(page.insecure.length, 'file')} over an insecure connection.`, items: page.insecure.map((url) => ({ label: fileName(url) || url, url })) };
      if (secure.upgrades === null) return unknown('We couldn’t test what happens at the http:// address.');
      return pass('Every visit uses a secure connection.', 'Always');
    },
    why: 'Without it, anyone on the same Wi-Fi can see or change what visitors send, and browsers may label the site “Not secure”.',
    owner: ['Look for “force HTTPS” or “always use HTTPS” in your hosting settings and turn it on.', 'If you can’t find it, ask your hosting company. It should be free.'],
    dev: 'Redirect http to https with a 301, and fix any http:// addresses in templates.',
    code: `server {
  listen 80;
  return 301 https://$host$request_uri;
}`,
  },
  {
    id: 'trust.headers', area: 'trust', name: 'Security settings', needs: ['home'],
    rule: 'Looks for four browser protections: HSTS, a rule against being framed by other sites, nosniff and a referrer policy. Low when two or more are missing. This is our own limit.',
    run: ({ home: { headers: s } }) => {
      if (!s) return unknown('The security settings couldn’t be read.');
      const want = [['hsts', 'Strict-Transport-Security'], ['frame', 'Content-Security-Policy frame-ancestors, or X-Frame-Options'], ['nosniff', 'X-Content-Type-Options'], ['referrer', 'Referrer-Policy']];
      const gaps = want.filter(([k]) => !s[k]), value = `${4 - gaps.length} of 4`;
      const items = gaps.map(([, label]) => ({ label, note: 'Not set' }));
      if (gaps.length < 2) return pass('The main browser protections are switched on.', value, { items });
      return { status: 'low', value, headline: `${gaps.length} of 4 browser protections are switched off.`, items };
    },
    why: 'These tell browsers to refuse some common tricks, such as hiding your site inside a fake one.',
    owner: ['Pass this to whoever looks after your hosting. It’s a settings change, not a redesign.'],
    dev: 'Set these at the server or CDN. Start HSTS with a short max-age, and raise it once you’re sure every page works over https.',
    code: `Strict-Transport-Security: max-age=31536000
Content-Security-Policy: frame-ancestors 'self'
X-Content-Type-Options: nosniff
Referrer-Policy: strict-origin-when-cross-origin`,
  },
  {
    id: 'trust.contact', area: 'trust', name: 'Way to get in touch', needs: ['links'],
    rule: 'Medium when the homepage has no contact link, email or phone number, and the usual contact addresses don’t exist.',
    run: keyPage('contact', 'a way to get in touch', 'medium'),
    why: 'Being reachable shows there are real people behind the site.',
    owner: ['Add a contact page, or at least an email address.', 'Link to it from the menu or the bottom of every page.'],
    dev: 'Use a plain link in the footer, so it works without JavaScript.',
    code: `<a href="/contact">Contact us</a>
<a href="mailto:hello@example.com">hello@example.com</a>`,
  },
  {
    id: 'trust.about', area: 'trust', name: 'Who is behind it', needs: ['links'],
    rule: 'Low when the homepage has no link to a page about you, and the usual addresses don’t exist.',
    run: keyPage('about', 'a page about who runs the site', 'low'),
    why: 'People who don’t know you look for who you are before they buy, sign up or believe what they read.',
    owner: ['Write a short page: who you are, what you do and since when.', 'A real photo and a real name help more than polished wording.'],
    dev: 'Link it from the footer, and add Organization or Person structured data to it.',
    code: '<a href="/about">About us</a>',
  },
  {
    id: 'trust.privacy', area: 'trust', name: 'Privacy policy', needs: ['links'],
    rule: 'Medium when the homepage has no link to a privacy policy, and the usual addresses don’t exist.',
    run: keyPage('privacy', 'a privacy policy', 'medium'),
    why: 'If you collect emails or use analytics, many places legally require you to explain it.',
    owner: ['Write one that covers what you collect, why, and who else gets it.', 'Link to it from the bottom of every page and beside sign-up forms.'],
    dev: 'Link it in the footer and beside every form that collects personal details.',
    code: '<a href="/privacy">Privacy policy</a>',
  },
  {
    id: 'trust.links', area: 'trust', name: 'Working links', needs: ['links'],
    rule: 'Tests up to 24 links from the homepage. Medium for one or two broken links, high for three or more.',
    run: ({ links }) => {
      // Only clear answers count. A refusal or a timeout says nothing about the link itself.
      const tested = links.tested.filter((l) => (l.status >= 200 && l.status < 400) || l.status === 404 || l.status === 410);
      const bad = tested.filter((l) => l.status >= 400);
      if (!tested.length) return unknown('There were no homepage links we could test.');
      const evidence = `${plural(tested.length, 'link')} tested.`;
      if (!bad.length) return pass('Every homepage link we tested works.', `${tested.length} tested`, { evidence });
      return { status: bad.length > 2 ? 'high' : 'medium', value: `${bad.length} broken`, headline: `${plural(bad.length, 'link')} on the homepage ${pick(bad.length, 'leads', 'lead')} to a missing page.`, items: bad.map((l) => ({ label: l.text || l.path, path: l.path, note: `Error ${l.status}` })), evidence };
    },
    why: 'A dead end makes a site feel neglected, and the visitor may not look any further.',
    owner: ['Fix or remove the links below in your menus and homepage.', 'If a page has moved, add a redirect so old links still work.'],
    dev: 'Redirect retired addresses with a 301, and run a link checker before each release.',
    code: `# Redirect an old address to its new home
/old-page   /new-page   301`,
  },
  {
    id: 'trust.errors', area: 'trust', name: 'Runs without errors', needs: ['speed'],
    rule: 'Counts errors the browser reports while the homepage loads. Low for any, medium from 5.',
    run: counted('errors', { medium: 5, high: Infinity, none: 'The homepage loads without errors.', some: (n) => `The browser reports ${plural(n, 'error')} while the homepage loads.` }),
    why: 'An error often means something quietly isn’t working, such as a form, a menu or your analytics.',
    owner: ['Click through your main buttons and forms, and note anything that does nothing.', 'Pass the list below to a developer.'],
    dev: 'Open the console on a clean profile with no extensions. Fix your own errors first, then remove failing outside scripts.',
  },
];
