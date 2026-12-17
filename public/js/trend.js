// Weekly history of what real visitors experienced. Used in the report and on the landing page.
import { h, svg } from './dom.js';
import { METRICS, CORE, rate, direction } from './engine/checks.js';
import { badge } from './dial.js';

const day = (iso, year) => new Date(`${iso}T00:00:00Z`).toLocaleDateString('en', { day: 'numeric', month: 'short', ...(year && { year: 'numeric' }), timeZone: 'UTC' });
const WAY = { better: 'Improving', worse: 'Getting worse', steady: 'Steady', unknown: 'Too new to tell' };
const pct = (v) => `${Math.round(v * 100)}%`;

export function wayNote(series, key) {
  const d = direction(series, key);
  const arrow = { better: 'M4 5l8 7M12 6v6H6', worse: 'M4 12l8-7M6 5h6v6', steady: 'M3 8h10' }[d.way];
  return h('span', { class: `way ${d.way}` }, arrow && svg('svg', { viewBox: '0 0 16 16', 'aria-hidden': 'true' }, svg('path', { d: arrow })), WAY[d.way]);
}

// One metric over time. Labels are HTML rather than SVG text, so they stay readable at any width.
export function trendChart(device, key, { live = true, view = 'p75' } = {}) {
  const m = METRICS[key], data = device.metrics[key], { weeks } = device, n = weeks.length;
  const x = (i) => (n < 2 ? 50 : (i / (n - 1)) * 100);
  const summary = h('p', { class: 'trend-tip', 'aria-hidden': 'true' });
  let plot, show;

  if (view === 'share') {
    plot = h('div', { class: 'weeks' }, weeks.map((_, i) => h('span', {}, ['good', 'fair', 'poor'].map((t, b) => h('i', { class: `is-${t}`, vars: { '--h': data.share[b]?.[i] ?? 0 } })))));
    show = (i) => [day(weeks[i], true), ['Good', 'Needs work', 'Poor'].map((t, b) => h('span', { class: `share is-${['good', 'fair', 'poor'][b]}` }, `${t} `, h('b', {}, data.share[b]?.[i] === null ? 'no data' : pct(data.share[b][i]))))];
  } else {
    const known = data.p75.filter((v) => v !== null), top = Math.max(m.good * 1.5, ...known.map((v) => v * 1.18)), y = (v) => 100 - (v / top) * 100;
    // A week without data leaves a gap instead of a made-up line.
    let path = '', pen = false;
    data.p75.forEach((v, i) => { if (v === null) pen = false; else { path += `${pen ? 'L' : 'M'}${x(i).toFixed(2)} ${y(v).toFixed(2)}`; pen = true; } });
    const end = data.p75.findLastIndex((v) => v !== null);
    plot = h('div', { class: 'trend-plot' },
      h('div', { class: 'band good', vars: { '--from': `${y(m.good)}%`, '--to': '100%' } }, h('span', {}, `Good, up to ${m.format(m.good)}`)),
      top > m.good && h('div', { class: 'band fair', vars: { '--from': `${Math.max(0, y(m.poor))}%`, '--to': `${y(m.good)}%` } }, h('span', {}, 'Needs work')),
      top > m.poor * 1.04 && h('div', { class: 'band poor', vars: { '--from': '0%', '--to': `${y(m.poor)}%` } }, y(m.poor) > 13 && h('span', {}, `Poor, over ${m.format(m.poor)}`)),
      svg('svg', { viewBox: '0 0 100 100', preserveAspectRatio: 'none', 'aria-hidden': 'true' }, svg('path', { d: path, pathLength: 1 })),
      end >= 0 && h('b', { class: 'trend-dot', vars: { '--x': `${x(end)}%`, '--y': `${y(data.p75[end])}%` } }));
    show = (i) => [day(weeks[i], true), data.p75[i] === null ? 'No data' : badge(rate(key, data.p75[i]), m.format(data.p75[i]))];
    if (live) plot.append(h('b', { class: 'trend-dot probe', hidden: true }));
    plot.at = (i) => {
      const dot = plot.querySelector('.probe'), v = data.p75[i];
      dot.hidden = v === null;
      if (v !== null) { dot.style.setProperty('--x', `${x(i)}%`); dot.style.setProperty('--y', `${y(v)}%`); }
    };
  }

  const final = data.p75.findLast((v) => v !== null), start = data.p75.find((v) => v !== null);
  const box = h('div', { class: 'trend-box', role: 'img', tabindex: live && '0', 'aria-label': `${m.name}: ${m.format(start)} in the week to ${day(weeks[0], true)}, ${m.format(final)} in the week to ${day(weeks.at(-1), true)}. ${WAY[direction(data.p75, key).way]}.` }, plot);
  const reset = () => { summary.replaceChildren('Latest point, the four weeks up to ', ...[show(n - 1)].flat(2)); plot.querySelector?.('.probe')?.setAttribute('hidden', ''); };
  if (live) {
    let at = n - 1;
    const move = (i) => { at = Math.max(0, Math.min(n - 1, i)); summary.replaceChildren('The four weeks up to ', ...[show(at)].flat(2)); plot.at?.(at); };
    box.addEventListener('pointermove', (e) => { const r = box.getBoundingClientRect(); move(Math.round(((e.clientX - r.left) / r.width) * (n - 1))); });
    box.addEventListener('pointerleave', reset);
    box.addEventListener('blur', reset);
    box.addEventListener('keydown', (e) => { const by = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (by) { e.preventDefault(); e.stopPropagation(); move(at + by); } });
  }
  reset();
  return h('div', { class: 'trend' }, live && summary, box, h('p', { class: 'trend-axis' }, h('span', {}, day(weeks[0], true)), h('span', {}, day(weeks[Math.floor((n - 1) / 2)])), h('span', {}, day(weeks.at(-1), true))));
}

// The chart with buttons for each metric. Remembers nothing: the caller decides where it lives.
export function trendPicker(device, keys = [...CORE, 'fcp', 'ttfb']) {
  const have = keys.filter((k) => device.metrics[k]), stage = h('div', {});
  let key = have[0], view = 'p75';
  const tabs = h('div', { class: 'trend-tabs', role: 'group', 'aria-label': 'Metric' }, have.map((k) => {
    const series = device.metrics[k].p75, now = series.findLast((v) => v !== null);
    return h('button', { type: 'button', 'data-key': k, onclick: () => { key = k; draw(); } }, h('span', {}, METRICS[k].short), h('strong', {}, METRICS[k].format(now)), badge(rate(k, now)), wayNote(series, k));
  }));
  const views = h('div', { class: 'toggle', role: 'group', 'aria-label': 'Show' }, [['p75', 'Typical visit'], ['share', 'All visits']].map(([id, text]) => h('button', { type: 'button', 'data-view': id, onclick: () => { view = id; draw(); } }, text)));
  const note = h('p', { class: 'quiet-note' });
  function draw() {
    for (const b of tabs.children) b.setAttribute('aria-pressed', b.dataset.key === key);
    for (const b of views.children) b.setAttribute('aria-pressed', b.dataset.view === view);
    note.textContent = view === 'p75' ? `${METRICS[key].name}. Three in four visits were this good or better.` : `${METRICS[key].name}. How every visit was split between good, needs work and poor.`;
    stage.replaceChildren(trendChart(device, key, { view }));
  }
  draw();
  return h('div', { class: 'trend-picker' }, tabs, h('div', { class: 'trend-head' }, note, views), stage);
}
