// Every rule lives here: what is measured, where the limit sits, and the advice given.
// The public "What we check" page is generated from this file, so the two can't disagree.
import { wordCount, fileName } from './html.js';

// The report is walked one floor at a time, and every check belongs to a floor.
export const FLOORS = [
  { id: 'loading', n: 1, name: 'Loading', question: 'How long until shoppers see something?', measures: 'FCP, Speed Index, server response' },
  { id: 'vitals', n: 2, name: 'Vitals', question: 'Does it meet Google’s Core Web Vitals?', measures: 'LCP, INP, CLS, TBT' },
  { id: 'visitors', n: 3, name: 'Visitors', question: 'What have real shoppers been getting, week by week?', measures: 'Real Chrome visits over 40 weeks' },
  { id: 'weight', n: 4, name: 'Weight', question: 'What does a phone have to download?', measures: 'Page size, file types, outside scripts' },
  { id: 'products', n: 5, name: 'Products', question: 'Does every product give people enough to decide?', measures: 'Descriptions, photos, stock' },
  { id: 'search', n: 6, name: 'Search', question: 'How does the store look in search results?', measures: 'Titles, descriptions, product data, alt text' },
  { id: 'trust', n: 7, name: 'Trust', question: 'Can a first-time buyer find what reassures them?', measures: 'Policies, contact details, broken links' },
];

export const LEVELS = { pass: 'Good', low: 'Low', medium: 'Medium', high: 'High', unknown: 'Not measured' };

const plural = (n, one, many = `${one}s`) => `${n.toLocaleString('en')} ${n === 1 ? one : many}`;
const pick = (n, one, many) => (n === 1 ? one : many);
const pass = (headline, value, more) => ({ status: 'pass', headline, value, ...more });
const unknown = (headline) => ({ status: 'unknown', headline, value: '' });
const grade = (n, good, poor) => (n <= good ? 'pass' : n <= poor ? 'medium' : 'high');
const seconds = (ms) => `${(ms / 1000).toFixed(1)} s`;
const millis = (ms) => (ms >= 1000 ? seconds(ms) : `${Math.round(ms)} ms`);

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
const productItem = (p, note) => ({ label: p.title, path: `/products/${p.handle}`, note });
const pageItem = (p, note) => ({ label: p.title || p.path, path: p.path, note });

// Real visitors beat a lab test, so field data is used whenever there is any.
const metric = (key, label, format, say) => (d) => {
  const real = d.speed.field?.[key]?.p75, value = real ?? d.speed.lab[key];
  if (!Number.isFinite(value)) return unknown(`Lighthouse didn’t return a result for ${label}.`);
  const { good, poor } = METRICS[key], status = grade(value, good, poor);
  const evidence = real === undefined ? 'Lighthouse lab test on a simulated mid-range phone.' : `Real Chrome visitors on phones ${d.speed.field.scope === 'homepage' ? 'to the homepage' : 'across the whole store'}, past 28 days, 75th percentile.`;
  return { status, value: format(value), headline: say(format(value), status === 'pass'), evidence };
};

const policy = (key, label, severity) => (d) => {
  const found = d.links.policies[key];
  if (found.status === 'found') return pass(`There is a ${label}.`, 'Found', { items: [{ label: found.label || label, path: found.path }] });
  if (found.status === 'unknown') return unknown(`The store didn’t let us confirm whether there is a ${label}.`);
  return {
    status: severity, value: 'Not found', headline: `We couldn’t find a ${label}.`,
    evidence: `Checked ${found.path} and every link in the homepage code. A page with an unusual name could be missed.`,
  };
};

function compareField(d, field, label) {
  const pages = d.pages;
  const groups = new Map();
  for (const p of pages) if (p[field]) groups.set(p[field].toLowerCase(), [...(groups.get(p[field].toLowerCase()) ?? []), p]);
  const missing = pages.filter((p) => !p[field]);
  const repeated = [...groups.values()].filter((g) => g.length > 1).flat();
  const bad = missing.length + repeated.length;
  if (!bad) return pass(`Every page we read has its own ${label}.`, `${pages.length} of ${pages.length}`);
  return {
    status: share(bad, pages.length) >= 0.5 ? 'medium' : 'low',
    value: [missing.length && `${missing.length} missing`, repeated.length && `${repeated.length} repeated`].filter(Boolean).join(', '),
    headline: `${bad} of the ${pages.length} pages we read ${pick(bad, 'has', 'have')} a missing or repeated ${label}.`,
    items: [...missing.map((p) => pageItem(p, 'Missing')), ...repeated.map((p) => pageItem(p, `Repeated: ${p[field].slice(0, 90)}`))],
  };
}

const SHOPIFY_HOSTS = /(^|\.)(shopify\.com|shopifycdn\.com|shopifycloud\.com|shopifysvc\.com|shop\.app|myshopify\.com)$/;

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
    owner: ['Remove apps you no longer use, since many add files that load before anything else.', 'Use one or two fonts in your theme settings instead of several.', 'Ask a developer to look at files that block the page from drawing.'],
    dev: 'Cut render-blocking CSS and scripts in the head. Preload only what the first screen needs.',
    code: `{{ 'base.css' | asset_url | stylesheet_tag: preload: true }}
<script src="{{ 'theme.js' | asset_url }}" defer></script>`,
  },
  {
    id: 'speed.index', area: 'loading', name: 'Page fills in', needs: ['speed'],
    rule: 'Passes at 3.4 s or less. High above 5.8 s. Lighthouse limits for Speed Index on mobile.',
    run: metric('si', 'Speed Index', seconds, (v, ok) => (ok ? `The first screen fills in quickly, at ${v}.` : `The first screen fills in slowly, with a Speed Index of ${v}.`)),
    why: 'This follows the whole first screen, not one moment. A high number means shoppers watch the page assemble itself.',
    owner: ['Keep the top of the homepage simple: one image, one message, one button.', 'Avoid effects that fade or slide content in as the page opens.'],
    dev: 'Render above-the-fold content in Liquid instead of JavaScript, and don’t hide it behind entrance animations.',
    code: `/* Keep the first section visible without JavaScript */
.shopify-section:first-of-type [data-animate] {
  opacity: 1;
  transform: none;
}`,
  },
  {
    id: 'speed.lcp', area: 'vitals', name: 'Main content appears', needs: ['speed'],
    rule: 'Passes at 2.5 s or less. High above 4 s. These are Google’s Core Web Vitals limits for Largest Contentful Paint (LCP).',
    run: metric('lcp', 'loading time', seconds, (v, ok) => (ok ? `The main content appears in ${v} on a phone.` : `The main content takes ${v} to appear on a phone.`)),
    why: 'Until the main picture or headline appears, a visitor is looking at an unfinished page and can easily leave.',
    owner: ['Open the homepage on your phone and note the first large image you see.', 'Replace it with a smaller file. Aim for under 300 KB.', 'If the top of the page is a slideshow or video, try one still image instead.'],
    dev: 'Find the LCP element, then load it early. Never lazy-load it, and serve a size that fits the viewport.',
    code: `{{ section.settings.image
  | image_url: width: 1600
  | image_tag:
    loading: 'eager',
    fetchpriority: 'high',
    sizes: '100vw',
    widths: '400, 800, 1200, 1600' }}`,
  },
  {
    id: 'speed.inp', area: 'vitals', name: 'Reacts to a tap', needs: ['speed'],
    rule: 'Passes at 200 ms or less. High above 500 ms. Google’s Core Web Vitals limits for Interaction to Next Paint (INP). Only real visitors can produce this number.',
    run: (d) => (d.speed.field?.inp ? metric('inp', 'taps', millis, (v, ok) => (ok ? `The store reacts to taps in ${v}.` : `The store takes ${v} to react to a tap.`))(d)
      : unknown(d.speed.source === 'local' ? 'This one needs real visitors, so a lab test can’t measure it. Add a free Google key to see it.' : 'Google doesn’t have enough visitor data for this store.')),
    why: 'When a tap does nothing for half a second, people tap again or give up. It matters most on menus, size pickers and Add to cart.',
    owner: ['Try your menu, size picker and Add to cart on an ordinary phone.', 'If they feel slow, switch off apps that change those parts and try again.'],
    dev: 'Break up long tasks in event handlers. Update the screen first, then do analytics and other work.',
    code: `button.addEventListener('click', async () => {
  button.classList.add('is-adding');   // paint first
  await scheduler.yield?.();
  await addToCart();
  sendAnalytics();
});`,
  },
  {
    id: 'speed.cls', area: 'vitals', name: 'Page stays still', needs: ['speed'],
    rule: 'Passes at 0.1 or less. High above 0.25. Google’s Core Web Vitals limits for Cumulative Layout Shift (CLS).',
    run: metric('cls', 'page movement', (v) => v.toFixed(2), (v, ok) => (ok ? 'The page stays steady while it loads.' : 'Parts of the page jump around while it loads.')),
    why: 'When things move during loading, people lose their place or tap the wrong button.',
    owner: ['Load the homepage on your phone and watch for anything that pushes the page down.', 'Common causes are announcement bars, pop-ups and review widgets added by apps.', 'Turn those off one at a time to find the one responsible.'],
    dev: 'Reserve space before content arrives. Set width and height on images, and a min-height on containers that apps fill in.',
    code: `<img src="hero.jpg" width="1200" height="800" alt="">

.app-slot { min-height: 48px; }`,
  },
  {
    id: 'speed.tbt', area: 'vitals', name: 'Free to react', needs: ['speed'],
    rule: 'Passes at 200 ms or less. High above 600 ms. Lighthouse limits for Total Blocking Time (TBT) on mobile.',
    run: metric('tbt', 'responsiveness', millis, (v, ok) => (ok ? 'The page stays free to react while it loads.' : `The page is too busy to react for ${v} while it loads.`)),
    why: 'A page can look ready but ignore taps because code is still running. Shoppers read that as broken.',
    owner: ['In Shopify admin, open Settings, then Apps.', 'Remove apps you no longer use.', 'Ask a developer to check whether removed apps left code behind in the theme.'],
    dev: 'Profile the main thread. Defer non-critical scripts and load widgets when they are needed instead of on page load.',
    code: `<script src="{{ 'reviews.js' | asset_url }}" defer></script>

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
      if (!have.length) return unknown('Google doesn’t have enough phone visits to this store.');
      const rated = have.map((k) => [k, rate(k, last(m[k].p75))]), bad = rated.filter(([, r]) => r !== 'good');
      const evidence = `Chrome UX Report, phone visits across the whole store, 28 days to ${last(history.phone.weeks)}.`;
      if (!bad.length) return pass('Across the whole store, phone visitors get good Core Web Vitals.', 'Passing', { evidence });
      return { status: rated.some(([, r]) => r === 'poor') ? 'high' : 'medium', value: `${bad.map(([k]) => METRICS[k].short).join(', ')} failing`, headline: `Across the whole store, phone visitors don’t get a good ${bad.map(([k]) => METRICS[k].short).join(' or ')}.`, evidence };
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
      const evidence = moves.map((x) => `${METRICS[x.k].short}: ${METRICS[x.k].format(x.from)} then, ${METRICS[x.k].format(x.to)} now.`).join(' ');
      if (!worse.length) return pass('Speed for real visitors has held steady or improved.', 'Steady', { evidence });
      const top = worse[0];
      return { status: worse.some((x) => rate(x.k, x.to) !== rate(x.k, x.from)) ? 'medium' : 'low', value: `${METRICS[top.k].short} ${Math.round(top.change * 100)}% worse`, headline: `${METRICS[top.k].short} got ${Math.round(top.change * 100)}% worse for real visitors in 12 weeks.`, evidence };
    },
    why: 'Stores slow down gradually as apps, tracking and bigger images pile up. A trend catches it before shoppers complain.',
    owner: ['Think about what changed in that time: a new app, theme, video or banner.', 'Switch the newest addition off for a day and test the store again.'],
    dev: 'Line the trend up with your deploy and app install dates, then compare Lighthouse runs from before and after.',
  },
  {
    id: 'visitors.back', area: 'visitors', name: 'Instant back button', needs: ['history'],
    rule: 'Low when the Back button makes up at least 5% of phone visits and fewer than half of those open instantly. This is our own limit.',
    run: ({ history }) => {
      const a = history.phone?.arrivals;
      if (!a) return unknown('Google doesn’t have enough phone visits to this store.');
      const slow = a.back_forward ?? 0, instant = a.back_forward_cache ?? 0, all = slow + instant, part = all ? instant / all : 1;
      const value = `${Math.round(part * 100)}% instant`, evidence = `Back and forward moves are ${Math.round(all * 100)}% of phone visits.`;
      if (all < 0.05 || part >= 0.5) return pass('Going back to a page is usually instant.', value, { evidence });
      return { status: 'low', value, headline: `Only ${Math.round(part * 100)}% of Back button presses open instantly.`, evidence };
    },
    why: 'Shoppers hop between a collection and its products all the time. When Back has to load the page again, browsing feels like hard work.',
    owner: ['Ask a developer to test “back/forward cache” in Chrome’s developer tools.', 'Chat and tracking apps are common causes, so check those first.'],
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
      const status = grade(weight.bytes, 3e6, 6e6), value = `${(weight.bytes / 1e6).toFixed(1)} MB`;
      return { status, value, headline: status === 'pass' ? `The homepage downloads a reasonable ${value}.` : `The homepage makes a phone download ${value}.`, evidence: `${weight.requests.toLocaleString('en')} requests in a Lighthouse lab test.` };
    },
    why: 'Heavy pages are slow on weak connections and use up visitors’ mobile data.',
    owner: ['Compress large homepage images before uploading them.', 'Remove homepage sections that few people scroll to.', 'Swap background videos for a still image.'],
    dev: 'Use the download breakdown in this report to find the largest type, then serve responsive image sizes and drop unused bundles.',
    code: `{{ image
  | image_url: width: 800
  | image_tag: loading: 'lazy', widths: '300, 500, 800' }}`,
  },
  {
    id: 'speed.server', area: 'loading', name: 'Server answers', needs: ['home'],
    rule: 'Passes at 800 ms or less, medium above that. Google’s suggested limit for Time to First Byte, measured once from where this tool runs.',
    run: ({ home }) => {
      const value = `${Math.round(home.ms).toLocaleString('en')} ms`, ok = home.ms <= 800;
      return { status: ok ? 'pass' : 'medium', value, headline: ok ? `The store answered in ${value}.` : `The store took ${value} to start answering.`, evidence: 'Based on a single request, including travel time. Run the check again before acting on it.' };
    },
    why: 'Nothing can load until the store answers, so a slow start delays everything after it.',
    owner: ['Run this check again at another time of day to see if it was a one-off.', 'If it stays slow, ask a developer to look at complex homepage sections.'],
    dev: 'Profile Liquid with the Shopify Theme Inspector. Look for nested loops over collections and large all_products lookups.',
    code: `{% paginate collection.products by 12 %}
  {% for product in collection.products %}
    {% render 'card', product: product %}
  {% endfor %}
{% endpaginate %}`,
  },
  {
    id: 'speed.scripts', area: 'weight', name: 'Outside scripts', needs: ['home'],
    rule: 'Passes at 10 or fewer script files from outside Shopify in the homepage code. Medium above 25. This is our own limit.',
    run: ({ home, host }) => {
      const own = host.replace(/^www\./, '');
      const items = home.page.scripts.map((s) => new URL(s)).filter((u) => u.host !== own && !u.host.endsWith(`.${own}`) && !SHOPIFY_HOSTS.test(u.host)).map((u) => ({ label: u.host, url: u.href }));
      const n = items.length, evidence = 'Counted in the page’s starting code. Scripts added later by other scripts are not included.';
      return {
        status: n <= 10 ? 'pass' : n > 25 ? 'medium' : 'low', value: String(n), items, evidence,
        headline: `${plural(n, 'script')} on the homepage ${pick(n, 'comes', 'come')} from outside Shopify.`,
      };
    },
    why: 'Each chat box, tracker or pop-up adds code from another company, and each one can slow the store down.',
    owner: ['Go through the list below and match each name to an app you use.', 'Remove any app you don’t recognise or need.'],
    dev: 'Check theme.liquid and app embeds for leftovers from uninstalled apps. Defer the rest or load them after interaction.',
    code: `<!-- layout/theme.liquid -->
<script src="https://example.com/widget.js" defer></script>`,
  },
  {
    id: 'products.description', area: 'products', name: 'Product descriptions', needs: ['products'],
    rule: 'Flags products with no description or fewer than 20 words. High when 10% or more have none, medium at 2%.',
    run: ({ products: { list } }) => {
      const none = list.filter((p) => !p.words), thin = list.filter((p) => p.words > 0 && p.words < 20);
      if (!none.length && !thin.length) return pass('Every product has a proper description.', `${list.length} of ${list.length}`);
      const items = [...none.map((p) => productItem(p, 'No description')), ...thin.map((p) => productItem(p, plural(p.words, 'word')))];
      if (none.length) {
        return {
          status: share(none.length, list.length) >= 0.1 ? 'high' : share(none.length, list.length) >= 0.02 ? 'medium' : 'low', value: `${none.length} missing`, items,
          headline: `${plural(none.length, 'product')} ${pick(none.length, 'has', 'have')} no description.`,
          evidence: `${thin.length ? `Another ${thin.length} ${pick(thin.length, 'has', 'have')} fewer than 20 words. ` : ''}Text added by the theme or an app, outside the product’s description box, is not counted.`,
        };
      }
      return { status: share(thin.length, list.length) >= 0.25 ? 'medium' : 'low', value: `${thin.length} short`, headline: `${plural(thin.length, 'product')} ${pick(thin.length, 'has', 'have')} a very short description.`, items };
    },
    why: 'Shoppers can’t pick the product up, so the description has to answer their questions. Search engines rely on it too.',
    owner: ['Open Products in Shopify admin and start with your best sellers.', 'Say who it is for, what it is made of, its size and how to care for it.', 'Aim for 50 to 100 words in your own voice.'],
    dev: 'Read from body_html in /products.json. If the copy lives in metafields or theme sections, shoppers may still see it, but product feeds won’t.',
    code: `const { products } = await fetch('/products.json?limit=250')
  .then(r => r.json());

products.filter(p => !p.body_html?.replace(/<[^>]*>/g, '').trim());`,
  },
  {
    id: 'products.photo', area: 'products', name: 'Product photos', needs: ['products'],
    rule: 'Flags products with no photo. High when 5% or more have none.',
    run: ({ products: { list } }) => {
      const bad = list.filter((p) => !p.images);
      if (!bad.length) return pass('Every product has a photo.', `${list.length} of ${list.length}`);
      return { status: share(bad.length, list.length) >= 0.05 ? 'high' : 'medium', value: `${bad.length} missing`, headline: `${plural(bad.length, 'product')} ${pick(bad.length, 'has', 'have')} no photo.`, items: bad.map((p) => productItem(p, 'No photo')) };
    },
    why: 'A product without a photo looks unfinished, and it’s easy to skip.',
    owner: ['Add at least one clear photo on a plain background.', 'If you can’t photograph it yet, set the product to Draft until you can.'],
    dev: 'Guard templates against a missing featured_media so cards don’t collapse.',
    code: `{% if product.featured_media %}
  {{ product.featured_media | image_url: width: 600 | image_tag }}
{% else %}
  {{ 'product-1' | placeholder_svg_tag }}
{% endif %}`,
  },
  {
    id: 'products.gallery', area: 'products', name: 'More than one photo', needs: ['products'],
    rule: 'Flags products with a single photo. Low when 25% or more have only one, medium at 60%.',
    run: ({ products: { list } }) => {
      const bad = list.filter((p) => p.images === 1), s = share(bad.length, list.length);
      const base = { value: `${bad.length} with one`, items: bad.map((p) => productItem(p, '1 photo')) };
      if (s < 0.25) return { ...base, status: 'pass', headline: 'Most products show more than one photo.' };
      return { ...base, status: s >= 0.6 ? 'medium' : 'low', headline: `${plural(bad.length, 'product')} ${pick(bad.length, 'shows', 'show')} only one photo.` };
    },
    why: 'A second angle, a close-up or a photo in use answers questions that words can’t.',
    owner: ['Start with your best sellers.', 'Add one close-up and one photo of the product in use.'],
    dev: 'Counted from the images array in /products.json. Video and 3D models are not included there.',
    code: `products.filter(p => p.images.length === 1);`,
  },
  {
    id: 'products.stock', area: 'products', name: 'Sold-out products', needs: ['products'],
    rule: 'Flags products where every option is sold out. Low at 10% or more, medium at 30%.',
    run: ({ products: { list } }) => {
      const bad = list.filter((p) => p.soldOut), s = share(bad.length, list.length);
      const base = { value: `${bad.length} sold out`, items: bad.map((p) => productItem(p, 'Sold out')) };
      if (s < 0.1) return { ...base, status: 'pass', headline: bad.length ? 'Only a few products are sold out.' : 'No products are fully sold out.' };
      return { ...base, status: s >= 0.3 ? 'medium' : 'low', headline: `${plural(bad.length, 'product')} ${pick(bad.length, 'is', 'are')} listed but completely sold out.` };
    },
    why: 'Finding something you like and then learning you can’t have it is frustrating, especially when it keeps happening.',
    owner: ['If it is coming back, add a “notify me” option.', 'If it isn’t, set the product to Draft or Archived.', 'Move sold-out products to the end of your collections.'],
    dev: 'Based on the available flag for each variant. Redirect retired products that still have inbound links.',
    code: `products.filter(p => p.variants.every(v => !v.available));`,
  },
  {
    id: 'search.index', area: 'search', name: 'Visible to search', needs: ['pages'],
    rule: 'High if the homepage or any product page we read is marked noindex.',
    run: (d) => {
      const blocked = (p) => p.robots.split(',').some((t) => /^(noindex|none)$/.test(t.trim()));
      const bad = d.pages.filter((p) => p.kind !== 'collection' && blocked(p));
      if (!bad.length) return pass('Search engines are allowed to list the pages we read.', 'Allowed');
      return { status: 'high', value: 'Blocked', headline: `${plural(bad.length, 'page')} ${pick(bad.length, 'tells', 'tell')} search engines to stay away.`, items: bad.map((p) => pageItem(p, `robots: ${p.robots}`)) };
    },
    why: 'A blocked page won’t appear in Google, however good it is.',
    owner: ['Ask whoever manages your theme whether this is on purpose.', 'Check your SEO app’s settings for anything called “noindex” or “hide from search”.'],
    dev: 'Look for a robots meta tag in theme.liquid, or a seo.hidden metafield set on the product.',
    code: `<!-- Remove this from public pages -->
<meta name="robots" content="noindex">

{{ product.metafields.seo.hidden }}`,
  },
  {
    id: 'search.title', area: 'search', name: 'Page titles', needs: ['pages'],
    rule: 'Each page we read needs its own title. Low when under half have a problem, medium at half or more.',
    run: (d) => compareField(d, 'title', 'title'),
    why: 'The title is usually the link people see in Google. If titles repeat, people can’t tell your pages apart.',
    owner: ['Open the page or product in Shopify admin.', 'Scroll to “Search engine listing” and choose Edit.', 'Write a title that names the product and your store.'],
    dev: 'Output page_title in theme.liquid and append the shop name only when it isn’t already there.',
    code: `<title>
  {{ page_title }}
  {%- unless page_title contains shop.name %} | {{ shop.name }}{% endunless %}
</title>`,
  },
  {
    id: 'search.meta', area: 'search', name: 'Search descriptions', needs: ['pages'],
    rule: 'Each page we read needs its own meta description. Low when under half have a problem, medium at half or more.',
    run: (d) => compareField(d, 'description', 'search description'),
    why: 'Google often shows this text under your link. Without it, Google picks a piece of the page for you.',
    owner: ['Open the page or product in Shopify admin.', 'Scroll to “Search engine listing” and choose Edit.', 'Write one or two sentences, up to about 155 characters.'],
    dev: 'Only output the tag when there is something to put in it.',
    code: `{% if page_description %}
  <meta name="description" content="{{ page_description | escape }}">
{% endif %}`,
  },
  {
    id: 'search.alt', area: 'search', name: 'Image descriptions', needs: ['pages', 'products'],
    rule: 'Flags images with no alt attribute, and product photos with empty alt text. Low below 20% of images, medium at 20% or more.',
    run: (d) => {
      const photos = new Set(d.products.list.flatMap((p) => p.files));
      const bad = [];
      let total = 0;
      for (const p of d.pages) {
        for (const i of p.images) {
          if (i.hidden || !i.src || i.src.startsWith('data:')) continue;
          total++;
          const file = fileName(i.src);
          if (i.alt === undefined) bad.push({ label: file || 'Image', path: p.path, note: 'No alt attribute' });
          else if (!i.alt.trim() && photos.has(file)) bad.push({ label: file, path: p.path, note: 'Product photo, empty alt text' });
        }
      }
      if (!total) return unknown('No images were found in the code of the pages we read.');
      if (!bad.length) return pass('Images on the pages we read have descriptions where needed.', plural(total, 'image'));
      return { status: share(bad.length, total) >= 0.2 ? 'medium' : 'low', value: `${bad.length} of ${total}`, headline: `${plural(bad.length, 'image')} ${pick(bad.length, 'has', 'have')} no description for people who can’t see ${pick(bad.length, 'it', 'them')}.`, items: bad };
    },
    why: 'Screen readers read this text aloud to blind shoppers, and Google Images uses it to understand the picture.',
    owner: ['Open a product in Shopify admin and choose one of its photos.', 'Choose “Add alt text” and describe what the photo shows in a few words.'],
    dev: 'Pass alt through image_tag. Use an empty alt only for decoration.',
    code: `{% assign alt = media.alt | default: product.title %}
{{ media | image_url: width: 800 | image_tag: alt: alt }}`,
  },
  {
    id: 'search.heading', area: 'search', name: 'Main headings', needs: ['pages'],
    rule: 'Each page we read needs an H1 heading. Low whenever one is missing.',
    run: (d) => {
      const bad = d.pages.filter((p) => !p.h1), n = d.pages.length;
      if (!bad.length) return pass('Every page we read has a main heading.', `${n} of ${n}`);
      return { status: 'low', value: `${bad.length} missing`, headline: `${bad.length} of the ${n} pages we read ${pick(bad.length, 'has', 'have')} no main heading.`, items: bad.map((p) => pageItem(p, 'No H1')) };
    },
    why: 'The main heading tells visitors and search engines what the page is about.',
    owner: ['This usually needs a small theme change, so pass it to a developer.', 'If the heading is part of a picture, replace it with real text.'],
    dev: 'On the homepage, a visually hidden H1 is enough if the logo is the only heading.',
    code: `{% if request.page_type == 'index' %}
  <h1 class="visually-hidden">{{ shop.name }}</h1>
{% endif %}`,
  },
  {
    id: 'search.schema', area: 'search', name: 'Google product data', needs: ['pages'],
    rule: 'Product pages we read need schema.org Product data in the page code. Medium when it is missing.',
    run: (d) => {
      const pages = d.pages.filter((p) => p.kind === 'product');
      if (!pages.length) return unknown('No product pages could be read.');
      const bad = pages.filter((p) => !p.schema.some((t) => /(^|\/)Product(Group)?$/.test(t)));
      const evidence = 'Looked in the page’s starting code. Data added later by an app would not be seen.';
      if (!bad.length) return pass('Product pages describe their product to Google.', `${pages.length} of ${pages.length}`, { evidence });
      return { status: 'medium', value: `${bad.length} without`, headline: `${bad.length} of the ${pages.length} product pages we read ${pick(bad.length, 'doesn’t', 'don’t')} describe the product to Google.`, items: bad.map((p) => pageItem(p, 'No Product data')), evidence };
    },
    why: 'This hidden data lets Google show your price and stock status directly in search results.',
    owner: ['Update your theme to its latest version, since current themes usually include this.', 'If it is still missing, ask a developer to add it.'],
    dev: 'Use the built-in filter, then validate with Google’s Rich Results Test.',
    code: `<script type="application/ld+json">
  {{ product | structured_data }}
</script>`,
  },
  {
    id: 'trust.returns', area: 'trust', name: 'Returns policy', needs: ['links'],
    rule: 'High when there is no returns or refund page at Shopify’s standard address or linked from the homepage.',
    run: policy('returns', 'returns policy', 'high'),
    why: 'People buying from you for the first time want to know what happens if it goes wrong.',
    owner: ['In Shopify admin, open Settings, then Policies.', 'Write your return policy, or start from Shopify’s template.', 'Link to it in your footer menu.'],
    dev: 'Link every published policy from the footer.',
    code: `{% for policy in shop.policies %}
  <a href="{{ policy.url }}">{{ policy.title }}</a>
{% endfor %}`,
  },
  {
    id: 'trust.shipping', area: 'trust', name: 'Shipping details', needs: ['links'],
    rule: 'Medium when there is no shipping page at Shopify’s standard address or linked from the homepage.',
    run: policy('shipping', 'shipping page', 'medium'),
    why: 'Shoppers want to know the cost and delivery time before they reach checkout.',
    owner: ['In Shopify admin, open Settings, then Policies.', 'State where you ship, how long it takes and what it costs.', 'Link to it in your footer menu.'],
    dev: 'Show the shipping policy on product pages too, not only in the footer.',
    code: `{% if shop.shipping_policy %}
  <a href="{{ shop.shipping_policy.url }}">Shipping</a>
{% endif %}`,
  },
  {
    id: 'trust.contact', area: 'trust', name: 'Way to get in touch', needs: ['links'],
    rule: 'Medium when the homepage has no contact link, email or phone number, and /pages/contact doesn’t exist.',
    run: policy('contact', 'way to contact the store', 'medium'),
    why: 'Being reachable shows there is a real business behind the store.',
    owner: ['In Shopify admin, add a page that uses the contact template.', 'Add it to your footer menu, along with an email address.'],
    dev: 'Use the native contact form so messages go to the store’s own inbox.',
    code: `{% form 'contact' %}
  <label>Email <input type="email" name="contact[email]" required></label>
  <label>Message <textarea name="contact[body]" required></textarea></label>
  <button>Send message</button>
{% endform %}`,
  },
  {
    id: 'trust.privacy', area: 'trust', name: 'Privacy policy', needs: ['links'],
    rule: 'Medium when there is no privacy page at Shopify’s standard address or linked from the homepage.',
    run: policy('privacy', 'privacy policy', 'medium'),
    why: 'You collect names, addresses and emails. Many places legally require you to explain how you use them.',
    owner: ['In Shopify admin, open Settings, then Policies.', 'Add a privacy policy and link to it in your footer menu.'],
    dev: 'Link it beside every email sign-up form as well as in the footer.',
    code: `<a href="{{ shop.privacy_policy.url }}">{{ shop.privacy_policy.title }}</a>`,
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
    why: 'A dead end makes a store feel neglected, and the visitor may not look any further.',
    owner: ['In Shopify admin, open Content, then Menus, and fix or remove the links below.', 'If a page has moved, add a redirect so old links still work.'],
    dev: 'Add URL redirects for retired handles, and check hard-coded links in section settings.',
    code: `Redirect from:  /products/old-handle
Redirect to:    /products/new-handle`,
  },
];

export const toProduct = (p) => ({
  title: String(p.title ?? ''),
  handle: String(p.handle ?? ''),
  words: wordCount(p.body_html ?? ''),
  images: p.images?.length ?? 0,
  files: (p.images ?? []).map((i) => fileName(i.src)),
  soldOut: Boolean(p.variants?.length) && p.variants.every((v) => v.available === false),
});
