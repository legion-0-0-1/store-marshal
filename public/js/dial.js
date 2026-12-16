// The half-circle indicator above a lift door, used as the gauge for every score and speed metric.
import { svg, h } from './dom.js';
import { METRICS, limits, rate } from './engine/checks.js';

const CX = 100, CY = 96, R = 78;
const point = (turn, r = R) => [CX - Math.cos(turn * Math.PI) * r, CY - Math.sin(turn * Math.PI) * r];
const arc = (from, to, r = R) => `M${point(from, r).map((n) => n.toFixed(2)).join(' ')}A${r} ${r} 0 0 1 ${point(to, r).map((n) => n.toFixed(2)).join(' ')}`;
const GAP = 0.008;

export const RATING = { good: 'Good', fair: 'Needs work', poor: 'Poor' };
const ICON = { good: 'M3.5 8.5l3 3 6-7', fair: 'M8 3.5v5.5M8 11.8v.4', poor: 'M4.5 4.5l7 7M11.5 4.5l-7 7' };
export const badge = (rating, text = RATING[rating]) => h('span', { class: `badge is-${rating}` },
  svg('svg', { viewBox: '0 0 16 16', 'aria-hidden': 'true' }, svg('path', { d: ICON[rating] ?? 'M4 8h8' })), text);

// Each rating takes a third of the arc, so the limits sit in the same place on every metric dial.
const turnOf = (key, v, how) => {
  const { good, poor } = limits(key, how);
  if (v <= good) return (v / good) / 3;
  if (v <= poor) return (1 + (v - good) / (poor - good)) / 3;
  return Math.min(0.985, (2 + (v - poor) / (poor * 2)) / 3);
};

function draw(zones, ticks, turn, rating) {
  const needle = svg('g', { class: 'needle', vars: { '--turn': `${turn * 180}deg` } }, svg('path', { d: `M${CX - R + 16} ${CY}L${CX} ${CY - 4.5}V${CY + 4.5}Z` }));
  const el = svg('svg', { class: `dial is-${rating}`, viewBox: '0 0 200 112', 'aria-hidden': 'true' },
    zones.map(([name, a, b]) => svg('path', { class: `zone ${name}${name === rating ? ' on' : ''}`, d: arc(a + GAP, b - GAP) })),
    ticks.map(([at, label]) => {
      const [x, y] = point(at, R + 13);
      return svg('text', { x, y: y + 2, 'text-anchor': at < 0.5 ? 'end' : 'start' }, label);
    }),
    needle, svg('circle', { class: 'hub', cx: CX, cy: CY, r: 7 }));
  return el;
}

const ZONES = [['good', 0, 1 / 3], ['fair', 1 / 3, 2 / 3], ['poor', 2 / 3, 1]];
export function metricDial(key, value, how) {
  const m = METRICS[key], rating = rate(key, value, how), { good, poor } = limits(key, how);
  const short = (v) => m.format(v).replace('.0 ', ' ').replace(/0$/, (z) => (key === 'cls' && /\.\d0$/.test(m.format(v)) ? '' : z));
  return draw(ZONES, [[1 / 3, short(good)], [2 / 3, short(poor)]], turnOf(key, value, how), rating);
}

export const scoreRating = (n) => (n >= 90 ? 'good' : n >= 50 ? 'fair' : 'poor');
export const scoreDial = (score) => draw([['poor', 0, 0.5], ['fair', 0.5, 0.9], ['good', 0.9, 1]], [], Math.max(0.01, Math.min(0.99, score / 100)), scoreRating(score));

// Moves an existing metric dial without redrawing it, so the needle swings.
export function moveDial(el, key, value) {
  const rating = rate(key, value);
  el.setAttribute('class', `dial is-${rating}`);
  el.querySelector('.needle').style.setProperty('--turn', `${turnOf(key, value) * 180}deg`);
  for (const z of el.querySelectorAll('.zone')) z.classList.toggle('on', z.classList.contains(rating));
  return rating;
}
