// The example report: a made-up bicycle workshop run through the real checks, so it always matches what a live report looks like.
import { runAudit } from './engine/audit.js';

const HOST = 'yoursite.example';
const PAGES = {
  '/': ['Pedal & Co | Bicycle repairs and servicing', 'Same-day bicycle repairs, from punctures to full services. Book online or walk in.'],
  '/services': ['Services | Pedal & Co', 'Every repair we offer, how long it takes and what it costs.'],
  '/prices': ['Pedal & Co', ''],
  '/guides/fix-a-puncture': ['How to fix a puncture | Pedal & Co', 'Six steps, two tyre levers and about ten minutes.'],
  '/about-us': ['About us | Pedal & Co', 'Three mechanics, one workshop, open since 2014.'],
  '/book': ['Pedal & Co', ''],
  '/contact': ['Contact | Pedal & Co', ''],
};
const LINKS = [['/services', 'Services'], ['/prices', 'Prices'], ['/guides/fix-a-puncture', 'Fix a puncture'], ['/about-us', 'About us'], ['/book', 'Book a repair'], ['/contact', 'Contact'], ['/winter-offer', 'Winter offer'], ['/guides/choose-a-lock', 'Choose a lock'], ['/guides/clean-a-chain', 'Clean a chain'], ['/reviews', 'Reviews'], ['/gift-cards', 'Gift cards'], ['/jobs', 'Work with us']];
const TOOLS = ['reviews', 'popups', 'chat', 'booking', 'tracking', 'heatmap', 'maps', 'timer', 'social', 'survey', 'calls', 'ads'];

function page(path) {
  const [title, description] = PAGES[path] ?? [`${path} | Pedal & Co`, ''], home = path === '/';
  return `<html lang="en"><head><title>${title}</title><meta name="viewport" content="width=device-width, initial-scale=1">${description ? `<meta name="description" content="${description}">` : ''}${home ? `<meta property="og:title" content="${title}">${TOOLS.map((n) => `<script src="https://${n}.widgets.example/app.js"></script>`).join('')}` : ''}</head>
    <body>${path === '/prices' ? '' : `<h1>${title.split(' | ')[0]}</h1>`}${home ? `${LINKS.map(([href, text]) => `<a href="${href}">${text}</a>`).join('')}<img src="/img/workshop.jpg"><img src="/img/team.jpg" alt="Three mechanics at a workbench">` : `<img src="/img${path}.jpg" alt="${title}">`}</body></html>`;
}

// Simple drawings stand in for the test browser's screenshots.
const screen = (step) => {
  const r = (x, y, w, h, f) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${f}"/>`;
  const parts = [r(0, 0, 120, 250, '#fff'), step > 1 && r(8, 10, 46, 8, '#22122B') + r(96, 10, 16, 8, '#22122B'), step > 3 && r(8, 130, 88, 10, '#22122B') + r(8, 146, 60, 10, '#22122B') + r(8, 166, 44, 14, '#2A4BE8'), step > 5 && r(0, 28, 120, 92, '#84CDF6') + '<circle cx="60" cy="66" r="18" fill="#22122B"/><path d="M28 120c0-28 64-28 64 0z" fill="#22122B"/>', step > 6 && r(8, 194, 49, 56, '#FF9EC6') + r(63, 194, 49, 56, '#F6D93B')];
  return `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 250">${parts.filter(Boolean).join('')}</svg>`)}`;
};
const wideScreen = (step) => {
  const r = (x, y, w, h, f) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${f}"/>`;
  const parts = [r(0, 0, 250, 174, '#fff'), step > 1 && r(12, 9, 46, 8, '#22122B') + r(150, 10, 24, 5, '#22122B') + r(182, 10, 24, 5, '#22122B') + r(214, 10, 24, 5, '#22122B'), step > 2 && r(12, 44, 84, 12, '#22122B') + r(12, 62, 62, 12, '#22122B') + r(12, 86, 44, 14, '#2A4BE8'),
    step > 4 && r(112, 26, 138, 92, '#84CDF6') + '<circle cx="181" cy="62" r="17" fill="#22122B"/><path d="M147 118c0-23 16-32 34-32s34 9 34 32z" fill="#22122B"/>', step > 5 && r(12, 130, 50, 44, '#FF9EC6') + r(71, 130, 50, 44, '#F6D93B') + r(130, 130, 50, 44, '#A6E3C6') + r(189, 130, 50, 44, '#84CDF6')];
  return `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 250 174">${parts.filter(Boolean).join('')}</svg>`)}`;
};
const FILES = [['Document', 1, 88], ['Stylesheet', 4, 64], ['Script', 46, 34], ['Image', 22, 92], ['Font', 4, 32], ['Other', 18, 5]];
const requests = FILES.flatMap(([resourceType, count, kb], t) => Array.from({ length: count }, (_, i) => {
  const start = t === 0 ? 0 : 280 + t * 90 + i * 62;
  return { resourceType, transferSize: kb * 1000 * (0.6 + ((i * 7) % 9) / 10), networkRequestTime: start, networkEndTime: start + 90 + ((i * 53) % 340), url: resourceType === 'Script' && i % 2 ? `https://${['reviews', 'chat', 'popups', 'booking'][i % 4]}.widgets.example/part-${i}.js` : `https://${HOST}/assets/${resourceType.toLowerCase()}-${i}` };
}));

// What the test browser would flag on the homepage.
const found = (id, title, details) => ({ [id]: { id, title, score: 0, scoreDisplayMode: 'binary', details: { items: details } } });
const faint = (nodeLabel, selector, has, text, behind) => ({ node: { nodeLabel, selector, explanation: `Element has insufficient color contrast of ${has} (foreground color: ${text}, background color: ${behind}, font size: 10.5pt (14px), font weight: normal). Expected contrast ratio of 4.5:1` } });
const FOUND = {
  ...found('color-contrast', 'Background and foreground colors do not have a sufficient contrast ratio.', [
    faint('Open today until 6 pm', 'header > p.hours', 2.8, '#9a9aa5', '#ffffff'), faint('From 12 for a puncture', 'li.price > small', 2.8, '#9a9aa5', '#ffffff'), faint('Prices include parts', 'section.prices > p.note', 2.8, '#9a9aa5', '#ffffff'),
    faint('Book a repair', 'a.button.yellow', 1.9, '#ffffff', '#f0b429'), faint('See all guides', 'a.button.yellow', 1.9, '#ffffff', '#f0b429'), faint('Registered in England', 'footer > small', 3.4, '#6f7f95', '#1d2a3c')]),
  ...found('button-name', 'Buttons do not have an accessible name', [{ node: { nodeLabel: '', selector: 'header > button.menu', snippet: '<button class="menu">' } }]),
  ...found('label', 'Form elements do not have associated labels', [{ node: { nodeLabel: '', selector: 'form.newsletter > input', snippet: '<input type="email" name="email">' } }]),
  ...found('target-size', 'Touch targets do not have sufficient size or spacing.', [['Instagram', 18], ['Facebook', 18], ['Terms', 16]].map(([nodeLabel, px]) => ({ node: { nodeLabel, selector: `footer a.${nodeLabel.toLowerCase()}`, explanation: `Target has insufficient size (${px}px by ${px}px, should be at least 24px by 24px)` } }))),
  ...found('errors-in-console', 'Browser errors were logged to the console', [{ description: 'TypeError: Cannot read properties of null (reading \'classList\')', sourceLocation: { url: `https://${HOST}/assets/menu.js` } }]),
  ...found('image-delivery-insight', 'Improve image delivery', [['workshop.jpg', 610], ['team.jpg', 240], ['guides-banner.png', 130]].map(([name, kb]) => ({ url: `https://${HOST}/img/${name}`, wastedBytes: kb * 1000 }))),
};

function speed(site, strategy) {
  const draw = strategy === 'desktop' ? wideScreen : screen, fast = strategy === 'desktop' ? 0.45 : 1, n = (v) => ({ numericValue: v * fast });
  const spread = (a, b) => [{ proportion: a }, { proportion: b }, { proportion: 1 - a - b }];
  const refs = (score, ids = []) => ({ score, auditRefs: ids.map((id) => ({ id })) });
  return {
    loadingExperience: { metrics: {
      LARGEST_CONTENTFUL_PAINT_MS: { percentile: 3400 * fast, distributions: spread(0.58, 0.25) }, INTERACTION_TO_NEXT_PAINT: { percentile: 260 * fast, distributions: spread(0.66, 0.22) }, CUMULATIVE_LAYOUT_SHIFT_SCORE: { percentile: 6, distributions: spread(0.84, 0.1) },
      FIRST_CONTENTFUL_PAINT_MS: { percentile: 1900 * fast }, EXPERIMENTAL_TIME_TO_FIRST_BYTE: { percentile: 720 * fast },
    } },
    lighthouseResult: {
      lighthouseVersion: 'example',
      categories: { performance: refs(strategy === 'desktop' ? 0.81 : 0.46, ['unused-javascript', 'render-blocking']), accessibility: refs(0.78, ['color-contrast', 'button-name', 'label', 'target-size', 'image-alt']), 'best-practices': refs(0.92, ['errors-in-console']), seo: refs(0.97) },
      audits: {
        'first-contentful-paint': n(2100), 'largest-contentful-paint': n(4600), 'cumulative-layout-shift': { numericValue: 0.04 }, 'total-blocking-time': n(780), 'speed-index': n(4900),
        metrics: { details: { items: [{ timeToFirstByte: 610 * fast }] } }, 'total-byte-weight': { numericValue: requests.reduce((s, r) => s + r.transferSize, 0) },
        'network-requests': { details: { items: requests } }, 'screenshot-thumbnails': { details: { items: [1, 2, 3, 4, 5, 6, 7, 8].map((i) => ({ data: draw(i) })) } }, 'final-screenshot': { details: { data: draw(8) } },
        'lcp-breakdown-insight': { details: { items: [{ type: 'table', items: [['timeToFirstByte', 610], ['resourceLoadDelay', 1380], ['resourceLoadDuration', 1150], ['elementRenderDelay', 1460]].map(([subpart, duration]) => ({ subpart, duration })) }, { type: 'node', selector: 'section.hero > div.hero__media > img', snippet: '<img src="hero.jpg" loading="lazy" class="hero__image">' }] } },
        'third-parties-insight': { details: { items: [['Reviews widget', 410, 380], ['Live chat', 350, 610], ['Pop-up forms', 240, 290], ['Booking form', 130, 180], ['Ad tracking', 90, 140]].map(([entity, mainThreadTime, kb]) => ({ entity, mainThreadTime, transferSize: kb * 1000 })) } },
        ...FOUND, 'unused-javascript': { id: 'unused-javascript', title: 'Reduce unused JavaScript', score: 0, displayValue: 'Est savings of 540 KiB', details: { items: [['reviews', 210], ['chat', 190], ['popups', 110]].map(([name, kb]) => ({ url: `https://${name}.widgets.example/app.js`, wastedBytes: kb * 1000 })) } }, 'render-blocking': { id: 'render-blocking', title: 'Render-blocking requests', score: 0, displayValue: 'Est savings of 620 ms' }, 'image-alt': { id: 'image-alt', title: 'Image elements do not have `[alt]` attributes', score: 0 },
      },
    },
  };
}

// Forty weeks that tell a believable story: steady, then slower after a change in week 24.
export function sampleHistory() {
  const weeks = Array.from({ length: 40 }, (_, i) => { const d = new Date(Date.UTC(2026, 2, 14) + i * 7 * 864e5); return { lastDate: { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate() } }; });
  const wave = (i, n) => Math.sin(i * 0.9 + n) * 0.03 + Math.sin(i * 0.37 + n * 2) * 0.03;
  const step = (i, at, by) => by / (1 + Math.exp(-(i - at) / 1.6));
  const metric = (base, by, n, round = Math.round) => {
    const p75s = weeks.map((_, i) => round(base * (1 + wave(i, n) + step(i, 26, by))));
    const good = weeks.map((_, i) => Math.max(0.3, Math.min(0.93, 0.8 - wave(i, n) - step(i, 26, by) * 0.55)));
    return { percentilesTimeseries: { p75s }, histogramTimeseries: [{ densities: good }, { densities: good.map((g) => (1 - g) * 0.6) }, { densities: good.map((g) => (1 - g) * 0.4) }] };
  };
  const record = (slow, arrivals) => ({ record: { collectionPeriods: weeks, metrics: {
    largest_contentful_paint: metric(2450 * slow, 0.42, 1), interaction_to_next_paint: metric(215 * slow, 0.22, 2), cumulative_layout_shift: metric(0.07, -0.2, 3, (v) => v.toFixed(2)),
    first_contentful_paint: metric(1620 * slow, 0.18, 4), experimental_time_to_first_byte: metric(690 * slow, 0.05, 5), round_trip_time: metric(118 * slow, 0, 6),
    navigation_types: { fractionTimeseries: Object.fromEntries(Object.entries(arrivals).map(([k, v]) => [k, { fractions: weeks.map(() => v) }])) },
  } } });
  return {
    phone: record(1, { navigate: 0.61, navigate_cache: 0.05, reload: 0.06, restore: 0.04, back_forward: 0.15, back_forward_cache: 0.08, prerender: 0.01 }),
    desktop: record(0.68, { navigate: 0.66, navigate_cache: 0.07, reload: 0.08, restore: 0.03, back_forward: 0.1, back_forward_cache: 0.05, prerender: 0.01 }),
    all: { record: { metrics: { form_factors: { fractionTimeseries: { phone: { fractions: [0.74] }, desktop: { fractions: [0.23] }, tablet: { fractions: [0.03] } } } } } },
  };
}

export const sampleApi = {
  async page(host, path) {
    return { status: 200, url: `https://${HOST}${path}`, ms: 340, robots: '', headers: { hsts: true, frame: false, nosniff: true, referrer: false }, text: path === '/robots.txt' ? 'User-agent: *\nAllow: /' : page(path) };
  },
  links: async (host, paths) => paths.map((path) => ({ path, status: path !== '/winter-offer' && (PAGES[path] || LINKS.some(([href]) => href === path)) ? 200 : 404 })),
  secure: async () => ({ upgrades: true }),
  speed: async (host, strategy) => speed(host, strategy),
  history: async () => sampleHistory(),
};
export const sampleReport = async () => ({ ...(await runAudit(HOST, sampleApi)), example: true });
