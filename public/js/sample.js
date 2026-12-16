// The example report: a made-up store run through the real checks, so it always matches what a live report looks like.
import { runAudit } from './engine/audit.js';

const HOST = 'yourstore.example';
const KINDS = ['Linen shirt', 'Canvas tote', 'Wool beanie', 'Denim apron', 'Cotton scarf', 'Leather belt', 'Rain jacket', 'Knit socks'];
const COLOURS = ['Navy', 'Rust', 'Moss', 'Sand', 'Plum', 'Slate', 'Cream', 'Black', 'Clay', 'Sky', 'Fern'];
const copy = 'Cut from heavyweight cloth and finished by hand, with reinforced seams and a relaxed fit that softens over time. Machine wash cold, hang to dry. Made in small batches. ';

const products = COLOURS.flatMap((colour, c) => KINDS.map((kind, k) => {
  const n = c * KINDS.length + k, title = `${colour} ${kind.toLowerCase()}`;
  return {
    title, handle: title.replaceAll(' ', '-'), body_html: n % 9 === 4 ? '' : n % 13 === 6 ? '<p>Soft and warm.</p>' : `<p>${copy}</p>`,
    images: Array.from({ length: n === 30 ? 0 : n % 6 === 1 ? 1 : 4 }, (_, i) => ({ src: `https://cdn.shopify.com/${title.replaceAll(' ', '-')}-${i}.jpg` })),
    variants: [{ available: n % 11 !== 3 }],
  };
}));
const LINKS = [['/collections/shirts', 'Shirts'], ['/collections/bags', 'Bags'], ['/pages/our-story', 'Our story'], ['/pages/size-guide', 'Size guide'], ['/pages/summer-sale', 'Summer sale'], ['/pages/gift-cards', 'Gift cards'], ['/pages/stockists', 'Stockists'], ['/pages/care', 'Care guide'], ['/pages/journal', 'Journal'], ['/pages/repairs', 'Repairs']];

const html = (title, description, body, head = '') => `<html><head><title>${title}</title>${description ? `<meta name="description" content="${description}">` : ''}${head}</head><body>${body}<script src="https://cdn.shopify.com/theme.js"></script></body></html>`;
function page(path) {
  if (path === '/') {
    return html('Yourstore | Everyday clothes, made to last', 'Hard-wearing shirts, bags and layers made in small batches. Free returns for 30 days.', `<h1>Made to last</h1>${LINKS.map(([href, text]) => `<a href="${href}">${text}</a>`).join('')}<img src="/cdn/shop/hero.jpg"><img src="/cdn/shop/banner.jpg" alt="Two people folding linen shirts">`,
      ['reviews', 'popups', 'chat', 'loyalty', 'tracking', 'heatmap', 'upsell', 'timer', 'social', 'quiz', 'bundles', 'ads'].map((n) => `<script src="https://${n}.widgets.example/app.js"></script>`).join(''));
  }
  const name = path.split('/').pop().replaceAll('-', ' '), product = path.startsWith('/products/');
  const n = products.findIndex((p) => path.endsWith(`/${p.handle}`));
  return html(`${name[0].toUpperCase()}${name.slice(1)} | Yourstore`, n % 3 === 0 || !product ? `${name[0].toUpperCase()}${name.slice(1)}, made in small batches from heavyweight cloth.` : '', `<h1>${name}</h1>`, product ? '<script type="application/ld+json">{"@type":"Product"}</script>' : '');
}

// Simple drawings stand in for the test browser's screenshots.
const screen = (step) => {
  const r = (x, y, w, h, f) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${f}"/>`;
  const parts = [r(0, 0, 120, 250, '#fff'), step > 1 && r(8, 10, 46, 8, '#22122B') + r(96, 10, 16, 8, '#22122B'), step > 3 && r(8, 130, 88, 10, '#22122B') + r(8, 146, 60, 10, '#22122B') + r(8, 166, 44, 14, '#2A4BE8'), step > 5 && r(0, 28, 120, 92, '#84CDF6') + '<circle cx="60" cy="66" r="18" fill="#22122B"/><path d="M28 120c0-28 64-28 64 0z" fill="#22122B"/>', step > 6 && r(8, 194, 49, 56, '#FF9EC6') + r(63, 194, 49, 56, '#F6D93B')];
  return `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 250">${parts.filter(Boolean).join('')}</svg>`)}`;
};
const FILES = [['Document', 1, 88], ['Stylesheet', 4, 64], ['Script', 46, 34], ['Image', 22, 92], ['Font', 4, 32], ['Other', 18, 5]];
const requests = FILES.flatMap(([resourceType, count, kb], t) => Array.from({ length: count }, (_, i) => {
  const start = t === 0 ? 0 : 280 + t * 90 + i * 62;
  return { resourceType, transferSize: kb * 1000 * (0.6 + ((i * 7) % 9) / 10), networkRequestTime: start, networkEndTime: start + 90 + ((i * 53) % 340), url: resourceType === 'Script' && i % 2 ? `https://${['reviews', 'chat', 'popups', 'loyalty'][i % 4]}.widgets.example/part-${i}.js` : `https://${HOST}/cdn/shop/${resourceType.toLowerCase()}-${i}` };
}));

function speed(store, strategy) {
  const fast = strategy === 'desktop' ? 0.45 : 1, n = (v) => ({ numericValue: v * fast });
  const spread = (a, b) => [{ proportion: a }, { proportion: b }, { proportion: 1 - a - b }];
  const refs = (score, ids = []) => ({ score, auditRefs: ids.map((id) => ({ id })) });
  return {
    loadingExperience: { metrics: {
      LARGEST_CONTENTFUL_PAINT_MS: { percentile: 3400 * fast, distributions: spread(0.58, 0.25) }, INTERACTION_TO_NEXT_PAINT: { percentile: 260 * fast, distributions: spread(0.66, 0.22) }, CUMULATIVE_LAYOUT_SHIFT_SCORE: { percentile: 6, distributions: spread(0.84, 0.1) },
      FIRST_CONTENTFUL_PAINT_MS: { percentile: 1900 * fast }, EXPERIMENTAL_TIME_TO_FIRST_BYTE: { percentile: 720 * fast },
    } },
    lighthouseResult: {
      lighthouseVersion: 'example',
      categories: { performance: refs(strategy === 'desktop' ? 0.81 : 0.46, ['unused-javascript', 'render-blocking']), accessibility: refs(0.88, ['image-alt']), 'best-practices': refs(0.92), seo: refs(0.97) },
      audits: {
        'first-contentful-paint': n(2100), 'largest-contentful-paint': n(4600), 'cumulative-layout-shift': { numericValue: 0.04 }, 'total-blocking-time': n(780), 'speed-index': n(4900),
        metrics: { details: { items: [{ timeToFirstByte: 610 * fast }] } }, 'total-byte-weight': { numericValue: requests.reduce((s, r) => s + r.transferSize, 0) },
        'network-requests': { details: { items: requests } }, 'screenshot-thumbnails': { details: { items: [1, 2, 3, 4, 5, 6, 7, 8].map((i) => ({ data: screen(i) })) } }, 'final-screenshot': { details: { data: screen(8) } },
        'lcp-breakdown-insight': { details: { items: [{ type: 'table', items: [['timeToFirstByte', 610], ['resourceLoadDelay', 1380], ['resourceLoadDuration', 1150], ['elementRenderDelay', 1460]].map(([subpart, duration]) => ({ subpart, duration })) }, { type: 'node', selector: 'section.hero > div.hero__media > img', snippet: '<img src="hero.jpg" loading="lazy" class="hero__image">' }] } },
        'third-parties-insight': { details: { items: [['Reviews widget', 410, 380], ['Live chat', 350, 610], ['Pop-up forms', 240, 290], ['Loyalty points', 130, 180], ['Ad tracking', 90, 140]].map(([entity, mainThreadTime, kb]) => ({ entity, mainThreadTime, transferSize: kb * 1000 })) } },
        'unused-javascript': { id: 'unused-javascript', title: 'Reduce unused JavaScript', score: 0, displayValue: 'Est savings of 540 KiB' }, 'render-blocking': { id: 'render-blocking', title: 'Render-blocking requests', score: 0, displayValue: 'Est savings of 620 ms' }, 'image-alt': { id: 'image-alt', title: 'Image elements do not have `[alt]` attributes', score: 0 },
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
    return { status: 200, url: `https://${HOST}${path}`, ms: 340, text: path.startsWith('/products.json') ? JSON.stringify({ products }) : page(path) };
  },
  links: async (host, paths) => paths.map((path) => ({ path, status: ['/pages/summer-sale', '/policies/shipping-policy'].includes(path) ? 404 : 200 })),
  speed: async (host, strategy) => speed(host, strategy),
  history: async () => sampleHistory(),
};
export const sampleReport = async () => ({ ...(await runAudit(HOST, sampleApi)), example: true });
