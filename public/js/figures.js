// The infographics. Each takes a finished report and returns an element, so the live report
// and the downloads show exactly the same thing.
import { h, svg, siteLink } from './dom.js';
import { METRICS, FLOORS, limits, rate, isOwn } from './engine/checks.js';
import { trendPicker, trendChart, wayNote } from './trend.js';
import { metricDial, scoreDial, scoreRating, badge } from './dial.js';

export const TONE = { high: 'poor', medium: 'fair', low: 'fair', pass: 'good', unknown: 'none' };
export const isProblem = (r) => ['high', 'medium', 'low'].includes(r.status);
export const size = (b) => (b >= 1e6 ? `${(b / 1e6).toFixed(1)} MB` : `${Math.round(b / 1e3).toLocaleString('en')} KB`);
export const ms = (v) => (v >= 1000 ? `${(v / 1000).toFixed(1)} s` : `${Math.round(v)} ms`);
const percent = (v) => `${Math.round(v * 100)}%`;
const figure = (title, note, ...body) => h('figure', { class: 'fig' }, h('figcaption', {}, h('h2', {}, title), note && h('p', {}, note)), body);
const part = (text) => { try { const u = new URL(text); return (u.pathname.split('/').filter(Boolean).pop() || u.host) + (u.search ? '?…' : ''); } catch { return text; } };

// A plain bar on a shared scale, with its name and value written out.
export const bar = ({ name, sub, value, share, tone, limit }) => h('li', { class: `bar ${tone ? `is-${tone}` : ''}` },
  h('span', { class: 'bar-name' }, name, sub && h('small', {}, sub)),
  h('span', { class: 'bar-track' }, h('i', { vars: { '--w': `${Math.max(0.4, share * 100)}%` } }), limit !== undefined && h('b', { vars: { '--at': `${limit * 100}%` }, title: 'Good limit' })),
  h('span', { class: 'bar-value' }, value));

const speedOf = (report, device) => report.speed?.[device] ?? null;
const stillMeasuring = () => h('div', { class: 'blank measuring' }, h('div', { class: 'measuring-bars', 'aria-hidden': 'true' }, [0, 1, 2, 3, 4].map((i) => h('i', { vars: { '--i': i } }))), h('h2', {}, 'Still measuring speed'), h('p', {}, 'Lighthouse is loading the homepage on a simulated phone, which usually takes one to two minutes. This page fills in by itself when it’s done, so look around the other floors.'));
const noSpeed = (report) => report.pending?.includes('speed') ? stillMeasuring() : h('div', { class: 'blank' }, h('h2', {}, 'Speed wasn’t measured'), h('p', {}, report.speedError ?? 'The speed test didn’t return a result.'));

function scores(speed) {
  return h('div', { class: 'scores' }, speed.scores.map((s) => h('div', { class: 'score' }, scoreDial(s.score), h('strong', {}, String(s.score)), h('span', {}, s.name), badge(scoreRating(s.score)))));
}

export function overview(report, { device, goto }) {
  const speed = speedOf(report, device);
  const rows = FLOORS.map((f) => {
    const list = report.results.filter((r) => r.area === f.id), bad = list.filter(isProblem).length, known = list.filter((r) => r.status !== 'unknown').length;
    const body = [h('span', { class: 'mini-n' }, String(f.n)), h('strong', {}, f.name),
      h('span', { class: 'pips', 'aria-hidden': 'true' }, list.map((r) => h('i', { class: `is-${TONE[r.status]}` }))),
      h('span', {}, list.some((r) => r.pending) ? 'Still checking' : !known ? 'Not measured' : bad ? `${bad} to look at` : 'All good')];
    return h('li', {}, goto ? h('button', { type: 'button', class: `mini floor-${f.id}`, onclick: () => goto(f.id) }, body) : h('div', { class: `mini floor-${f.id}` }, body));
  });
  return [
    h('div', { class: `over ${device === 'desktop' ? 'wide' : ''}` },
      speed?.shot && h('figure', { class: `shot ${device === 'desktop' ? 'wide' : ''}` }, h('div', { class: device === 'desktop' ? 'monitor' : 'phone' }, h('img', { src: speed.shot, alt: 'The homepage in the test browser' })), h('figcaption', {}, 'What a first-time visitor gets, pop-ups included')),
      h('div', { class: 'over-main' }, speed ? figure('Lighthouse scores', `Out of 100, measured on a simulated ${device === 'mobile' ? 'phone' : 'computer'}.`, scores(speed)) : noSpeed(report))),
    h('ol', { class: 'minis' }, rows),
  ];
}

export function loading(report, { device }) {
  const speed = speedOf(report, device);
  if (!speed) return [noSpeed(report)];
  const keys = ['ttfb', 'fcp', 'si', 'lcp'].filter((k) => Number.isFinite(speed.lab[k]));
  const real = (k) => speed.field?.[k]?.p75;
  const max = Math.max(...keys.map((k) => Math.max(speed.lab[k], limits(k, { device }).good))) * 1.04;
  return [
    speed.frames.length > 1 && figure('How the first screen fills in', 'Evenly spaced moments from the test, first to last.', h('ol', { class: `film ${device === 'desktop' ? 'wide' : ''}` }, speed.frames.map((src, i) => h('li', { vars: { '--i': i } }, h('img', { src, alt: `Moment ${i + 1} of ${speed.frames.length}` }))))),
    figure('What happens when', `Times from one test run, on one scale. The mark on each bar is the limit for “good”.${keys.some(real) ? ' Real visitors use all kinds of phones and connections, so their times differ.' : ''}`, h('ol', { class: 'bars' }, keys.map((k) => {
      const m = METRICS[k], v = speed.lab[k];
      return bar({ name: m.plain, sub: [`${m.name} (${m.short})`, real(k) !== undefined && h('span', { class: 'bar-real' }, `Real visitors: ${m.format(real(k))}`)], value: [h('strong', {}, m.format(v)), badge(rate(k, v, { device }))], share: v / max, limit: limits(k, { device }).good / max, tone: rate(k, v, { device }) });
    }))),
  ];
}

function vital(key, speed, device) {
  const m = METRICS[key], real = speed.field?.[key], value = real?.p75 ?? speed.lab[key];
  const name = h('h3', {}, m.short, h('small', {}, m.name));
  if (!Number.isFinite(value)) {
    return h('div', { class: 'vital empty' }, name, h('p', { class: 'vital-blank' }, speed.source === 'local' ? 'Only real visitors can produce this number. It appears once a Google key is added.' : 'Google doesn’t have enough visitors for this site yet.'), h('p', { class: 'vital-about' }, m.about));
  }
  const how = { device, real: Boolean(real) }, rating = rate(key, value, how), share = real?.share?.length === 3 ? real.share : null;
  return h('div', { class: 'vital' }, name, metricDial(key, value, how), h('strong', { class: 'vital-value' }, m.format(value)), badge(rating), h('p', { class: 'vital-about' }, m.about),
    share && h('div', { class: 'split', role: 'img', 'aria-label': `Good for ${percent(share[0])} of visits, needs work for ${percent(share[1])}, poor for ${percent(share[2])}` }, ['good', 'fair', 'poor'].map((t, i) => h('i', { class: `is-${t}`, vars: { '--w': share[i] } }, share[i] > 0.14 ? percent(share[i]) : ''))),
    h('p', { class: 'vital-source' }, real ? [h('strong', {}, 'Real visitors'), ` ${speed.field.scope === 'homepage' ? 'to the homepage' : 'to the whole site'}, 28 days`] : [h('strong', {}, 'Test run'), ', one simulated load']));
}

function allMetrics(speed, device) {
  return figure('Every speed metric', 'The test run is one controlled load. Real visitors are the 75th percentile over 28 days.', h('div', { class: 'scroll' }, h('table', {},
    h('thead', {}, h('tr', {}, ['Metric', 'Test run', 'Real visitors', 'Good in a test', 'Poor in a test'].map((t) => h('th', {}, t)))),
    h('tbody', {}, Object.entries(METRICS).map(([k, m]) => {
      const cell = (v, real) => h('td', {}, Number.isFinite(v) ? badge(rate(k, v, { device, real }), m.format(v)) : 'No data'), lab = limits(k, { device });
      return h('tr', {}, h('th', {}, `${m.name} (${m.short})`), cell(speed.lab[k]), cell(speed.field?.[k]?.p75, true), h('td', {}, `up to ${m.format(lab.good)}`), h('td', {}, `over ${m.format(lab.poor)}`));
    })))));
}

export function vitals(report, { device, mode }) {
  const speed = speedOf(report, device);
  if (!speed) return [noSpeed(report)];
  const total = speed.lcpParts.reduce((n, p) => n + p.ms, 0);
  return [
    h('div', { class: 'vitals' }, ['lcp', 'inp', 'cls', 'tbt'].map((k) => vital(k, speed, device))),
    total > 0 && figure('Where the wait for the main content goes', 'Each step’s share of the LCP time, as observed in the test browser.',
      h('div', { class: 'strip', 'aria-hidden': 'true' }, speed.lcpParts.map((p, i) => h('i', { vars: { '--w': p.ms / total, '--i': i } }))),
      h('ol', { class: 'steps' }, speed.lcpParts.map((p, i) => h('li', { vars: { '--i': i } }, h('strong', {}, percent(p.ms / total)), h('span', {}, p.name)))),
      mode === 'dev' && speed.lcpElement && h('div', { class: 'element' }, h('h3', {}, 'LCP element'), h('pre', {}, h('code', {}, `${speed.lcpElement.selector}\n${speed.lcpElement.snippet}`)))),
    mode === 'dev' && allMetrics(speed, device),
  ];
}

export const cruxLink = (host, device = 'phone') => `https://cruxvis.withgoogle.com/#/?view=cwvsummary&url=${encodeURIComponent(`https://${host}/`)}&identifier=origin&device=${device.toUpperCase()}&periodStart=0&periodEnd=-1&display=p75s`;
const ARRIVALS = { navigate: 'Opened a page', navigate_cache: 'Opened from browser cache', back_forward: 'Back or forward, reloaded', back_forward_cache: 'Back or forward, instant', reload: 'Refreshed', restore: 'Reopened tab', prerender: 'Loaded ahead, instant' };

export function visitors(report, { open, visits = 'phone' }) {
  const source = !report.example && h('a', { class: 'button quiet', href: cruxLink(report.host, visits), target: '_blank', rel: 'noopener' }, 'Open in Google’s CrUX Vis');
  if (!report.history) return [h('div', { class: 'blank' }, h('h2', {}, 'Visitor history isn’t in this report'), h('p', {}, report.historyError ?? 'Google didn’t return any history.'), h('p', {}, 'You can still see what Google has for this site in its own viewer.'), source)];
  const { history } = report, device = history[visits] ?? history.phone ?? history.desktop;
  const list = (title, note, data, names) => data && figure(title, note, h('ol', { class: 'bars slim' }, Object.entries(data).filter(([k, v]) => names[k] && v >= 0.005).sort((a, b) => b[1] - a[1]).map(([k, v]) => bar({ name: names[k], value: h('strong', {}, percent(v)), share: v }))));
  const trip = device.metrics.rtt?.p75.findLast((v) => v !== null);
  return [
    figure('How it has felt to real visitors', 'Recorded by Chrome on real devices across the whole site. Each point covers four weeks.',
      open ? trendPicker(device) : h('div', { class: 'trend-grid' }, ['lcp', 'inp', 'cls'].filter((k) => device.metrics[k]).map((k) => h('div', {}, h('h3', {}, METRICS[k].name, ' ', wayNote(device.metrics[k].p75, k)), trendChart(device, k, { live: false }))))),
    h('div', { class: 'weigh' },
      list('What they browse on', 'Share of visits, latest four weeks.', history.devices, { phone: 'Phone', desktop: 'Computer', tablet: 'Tablet' }),
      list('How pages get opened', 'Instant ones never have to load again.', device.arrivals, ARRIVALS)),
    trip && h('p', { class: 'quiet-note' }, `Three in four visits had a network delay of ${Math.round(trip)} ms or less. The higher it is, the more every extra file costs.`),
    source,
  ];
}

function waterfall(speed, host) {
  const rows = speed.waterfall, from = Math.min(...rows.map((r) => r.start)), span = Math.max(...rows.map((r) => r.end)) - from || 1;
  const own = (url) => isOwn(url, host);
  return figure(`First ${rows.length} requests`, 'In the order they started, with times as observed in the test browser.', h('p', { class: 'key' }, h('i', { class: 'own' }), 'The site and its hosting', h('i', {}), 'Outside companies'),
    h('ol', { class: 'water' }, rows.map((r) => h('li', { class: own(r.url) ? 'own' : '', title: r.url }, h('span', {}, part(r.url)), h('span', { class: 'water-track' }, h('i', { vars: { '--x': `${((r.start - from) / span) * 100}%`, '--w': `${Math.max(0.5, ((r.end - r.start) / span) * 100)}%` } })), h('span', {}, ms(r.end - r.start)), h('span', {}, size(r.bytes))))));
}

export function weight(report, { device, mode }) {
  const speed = speedOf(report, device);
  if (!speed) return [noSpeed(report)];
  const { bytes, requests, types } = speed.weight, top = types[0]?.bytes || 1, third = speed.thirdParties.filter((t) => t.ms >= 1), busiest = Math.max(1, ...third.map((t) => t.ms));
  return [
    h('div', { class: 'weigh' },
      figure('What the homepage downloads', `${requests.toLocaleString('en')} requests in total.`, h('p', { class: 'total' }, size(bytes)),
        h('ol', { class: 'bars slim' }, types.map((t) => bar({ name: t.name, sub: `${t.files.toLocaleString('en')} ${t.files === 1 ? 'file' : 'files'}`, value: h('strong', {}, size(t.bytes)), share: t.bytes / top })))),
      third.length > 0 && figure('Outside companies', `How long each one keeps the ${device === 'desktop' ? 'computer' : 'phone'} busy.`, h('ol', { class: 'bars slim' }, third.slice(0, mode === 'dev' ? 12 : 7).map((t) => bar({ name: t.name.replaceAll('/', '/\u200B'), sub: size(t.bytes), value: h('strong', {}, ms(t.ms)), share: t.ms / busiest }))))),
    mode === 'dev' && speed.waterfall.length > 0 && waterfall(speed, report.host),
  ];
}

const HURDLES = { 'access.contrast': 'Faint text', 'access.names': 'No name for screen readers', 'access.targets': 'Hard to tap', 'access.alt': 'Image without a description' };
export function access(report) {
  const by = (id) => report.results.find((r) => r.id === id), rows = Object.entries(HURDLES).map(([id, name]) => ({ name, r: by(id), n: isProblem(by(id)) ? by(id).items.length : 0 }));
  const most = Math.max(1, ...rows.map((x) => x.n)), known = rows.filter((x) => x.r.status !== 'unknown');
  // The same two colours often fail in many places, and one change fixes them all.
  const pairs = new Map();
  for (const i of by('access.contrast').items) if (i.colours) { const key = i.colours.join(); pairs.set(key, { ...i, places: (pairs.get(key)?.places ?? 0) + 1, label: [pairs.get(key)?.label, i.label].find((l) => /\p{L}{3}/u.test(l ?? '')) ?? i.label }); }
  const samples = [...pairs.values()].sort((a, b) => b.places - a.places).slice(0, 6);
  return [
    !report.speed?.mobile && noSpeed(report),
    known.length > 0 && figure('Where people get stuck', 'How many times each one turned up. Image descriptions come from every page we read, the rest from the homepage.', h('ol', { class: 'bars' }, known.map(({ name, r, n }) =>
      bar({ name, value: h('strong', {}, n ? n.toLocaleString('en') : 'None'), share: n / most, tone: TONE[r.status] })))),
    samples.length > 0 && figure('Text that is hard to read', 'Shown in its own colours. One colour change fixes every place that uses the pair.', h('ul', { class: 'samples' }, samples.map((s) =>
      h('li', {}, h('p', { vars: { '--words': s.colours[0], '--behind': s.colours[1] } }, cut(s.label, 44)), h('small', {}, s.note), h('small', {}, `In ${s.places.toLocaleString('en')} ${s.places === 1 ? 'place' : 'places'}`))))),
  ];
}

const cut = (text, n) => (text.length > n ? `${text.slice(0, n).replace(/\s+\S*$/, '')} …` : text);
export function search(report) {
  const { pages, host } = report;
  const preview = (p) => h('div', { class: 'result' }, h('span', { class: 'result-url' }, host.replace(/^www\./, '') + p.path.replace(/\/$/, '').replaceAll('/', ' › ')), h('strong', {}, p.title ? cut(p.title, 60) : 'No page title'), h('p', {}, p.description ? cut(p.description, 155) : 'No description, so Google will pick its own text from the page.'));
  const shown = [pages[0], pages.find((p) => p.kind === 'page' && p.title)].filter(Boolean);
  const mark = (ok) => h('td', {}, badge(ok ? 'good' : 'poor', ok ? 'Yes' : 'Missing'));
  return [
    figure('How it looks in search results', 'Built from the page’s own title and description. Google sometimes rewrites them.', h('div', { class: 'results' }, shown.map(preview))),
    figure('What search engines find on each page', null, h('div', { class: 'scroll' }, h('table', {}, h('thead', {}, h('tr', {}, ['Page', 'Title', 'Description', 'Main heading', 'Link preview', 'Structured data'].map((t) => h('th', {}, t)))),
      h('tbody', {}, pages.map((p) => h('tr', {}, h('th', {}, p.kind === 'home' ? 'Homepage' : p.path), mark(p.title), mark(p.description), p.h1 === null ? h('td', { class: 'na' }, 'Not in the code') : mark(p.h1), mark(p.share), mark(p.schema))))))),
  ];
}

export function trust(report) {
  const names = { contact: 'Contact', about: 'About', privacy: 'Privacy' }, secure = report.results.find((r) => r.id === 'trust.secure').status, text = { found: 'Found', missing: 'Not found', unknown: 'Couldn’t confirm' }, tone = { found: 'good', missing: 'poor', unknown: 'none' };
  const links = report.linkTest ?? [], broken = links.filter((l) => l.status === 404 || l.status === 410), fine = links.filter((l) => l.status >= 200 && l.status < 400);
  return [
    report.basics && figure('What makes people trust a site', null, h('ul', { class: 'trustdoors' }, h('li', { class: secure === 'pass' ? 'found' : secure === 'unknown' ? 'unknown' : 'missing' }, h('span', { class: 'leaf-door', 'aria-hidden': 'true' }), h('strong', {}, 'Security'), badge(TONE[secure], secure === 'pass' ? 'Always on' : secure === 'unknown' ? text.unknown : 'Not always on')), Object.entries(names).map(([key, name]) => {
      const p = report.basics[key], href = p.status === 'found' && siteLink(report.host, p);
      return h('li', { class: p.status }, h('span', { class: 'leaf-door', 'aria-hidden': 'true' }), h('strong', {}, name), badge(tone[p.status], text[p.status]), href && h('a', { href, target: '_blank', rel: 'noopener' }, 'Open page'));
    }))),
    links.length > 0 && figure('Homepage links', `${links.length} tested. ${fine.length} work, ${broken.length ? `${broken.length} ${broken.length === 1 ? 'leads' : 'lead'} to a missing page` : 'none lead to a missing page'}${links.length - fine.length - broken.length ? ` and ${links.length - fine.length - broken.length} couldn’t be confirmed` : ''}.`,
      h('ul', { class: 'linkdots' }, links.map((l) => {
        const t = broken.includes(l) ? 'poor' : fine.includes(l) ? 'good' : 'none';
        return h('li', { class: `is-${t}`, title: `${l.text || l.path}: ${l.status || 'no answer'}` });
      })),
      broken.length > 0 && h('ul', { class: 'plain' }, broken.map((l) => h('li', {}, badge('poor', l.text || l.path), h('code', {}, l.path))))),
  ];
}
