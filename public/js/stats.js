// The private stats page: what Store Marshal's own counter saw. Opens only with the owner's stats key.
import { h } from './dom.js';
import { bar } from './figures.js';
import { FLOORS } from './engine/checks.js';
import { counted, countMe, declined } from './track.js';

const KEY = 'statsKey';
const RANGES = [[1, 'Today'], [7, '7 days'], [30, '30 days'], [90, '90 days']];
const FLOW = [['view', 'Pages opened'], ['check_start', 'Started a check'], ['report_ready', 'Got a report'], ['computer_ready', 'Got computer results'], ['download', 'Downloaded a report'], ['developer', 'Clicked your contact or portfolio']];
const PLACES = { overview: 'Overview', fixes: 'Fix list', ...Object.fromEntries(FLOORS.map((f) => [f.id, f.name])) };
const PAGES = { home: 'Home', check: 'Check a website', report: 'Reports', example: 'Example report', checks: 'What we check', about: 'About', privacy: 'Privacy', 404: 'Page not found' };
const country = (() => { try { const names = new Intl.DisplayNames(['en'], { type: 'region' }); return (code) => names.of(code); } catch { return (code) => code; } })();

const count = (n) => Math.round(n).toLocaleString('en');
const store = { get: () => { try { return sessionStorage.getItem(KEY) ?? ''; } catch { return ''; } }, set: (v) => { try { sessionStorage.setItem(KEY, v); } catch { /* blocked */ } } };

function section(title, note, rows, label = (k) => k || 'Unknown') {
  const list = rows.filter((r) => r.n > 0), most = Math.max(1, ...list.map((r) => r.n));
  return h('section', { class: 'stat-block' }, h('h2', {}, title), note && h('p', { class: 'fine' }, note),
    list.length ? h('ol', { class: 'bars' }, list.map((r) => bar({ name: label(r.key), value: h('strong', {}, count(r.n)), share: r.n / most })))
      : h('p', { class: 'fine' }, 'Nothing yet.'));
}

function render(data) {
  const sum = (name) => data.totals.filter((t) => t.name === name).reduce((a, t) => a + t.n, 0);
  const by = (name) => data.totals.filter((t) => t.name === name).map((t) => ({ key: t.detail, n: t.n })).sort((a, b) => b.n - a.n);
  const ready = data.totals.filter((t) => t.name === 'report_ready'), readyN = sum('report_ready'), started = sum('check_start');
  const seconds = readyN ? ready.reduce((a, t) => a + t.total, 0) / readyN : 0;
  const flow = FLOW.map(([key, name]) => ({ key: name, n: sum(key) }));
  const days = [...new Set(data.daily.map((d) => d.day))];
  const day = (d, name) => data.daily.find((x) => x.day === d && x.name === name)?.n ?? 0;
  const tiles = [['Pages opened', count(sum('view'))], ['Checks started', count(started)],
    ['Reports finished', started ? `${count(readyN)} (${Math.round((readyN / started) * 100)}%)` : count(readyN)],
    ['Average time to a report', seconds ? `${Math.round(seconds)} s` : 'None yet'], ['Downloads', count(sum('download'))], ['Developer clicks', count(sum('developer'))]];
  return [
    h('ul', { class: 'stat-tiles' }, tiles.map(([name, value]) => h('li', {}, h('strong', {}, value), h('span', {}, name)))),
    section('From visit to contact', 'Each step is counted on its own, so these are totals, not the same people moving along.', flow, (k) => k),
    section('Why checks stopped', null, by('check_failed')),
    section('Tests that didn’t finish', null, [{ key: 'Phone speed test', n: sum('speed_failed') }, { key: 'Computer speed test', n: sum('computer_failed') }], (k) => k),
    section('Downloads', null, by('download')),
    section('Floors people opened', 'Opening a report counts its first floor.', by('floor'), (k) => PLACES[k] ?? k),
    section('Pages people opened', null, by('view'), (k) => PAGES[k] ?? k),
    section('Where visitors came from', 'Only the first page of a visit says where it came from.', data.from, (k) => k || 'Typed in, bookmark or unknown'),
    section('Countries', null, data.country, (k) => (k ? country(k) : 'Unknown')),
    section('Devices', null, data.device, (k) => (k ? k[0].toUpperCase() + k.slice(1) : 'Unknown')),
    section('Report settings', null, [...by('mode').map((r) => ({ ...r, key: r.key === 'dev' ? 'Switched to Developer' : 'Switched to Business owner' })), { key: 'Presented full screen', n: sum('present') }], (k) => k),
    days.length > 0 && h('section', { class: 'stat-block' }, h('h2', {}, 'Day by day'), h('div', { class: 'scroll' }, h('table', { class: 'day-table' },
      h('thead', {}, h('tr', {}, ['Day', 'Pages opened', 'Checks started', 'Reports'].map((t) => h('th', { scope: 'col' }, t)))),
      h('tbody', {}, days.reverse().map((d) => h('tr', {}, h('th', { scope: 'row' }, new Date(`${d}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })),
        ['view', 'check_start', 'report_ready'].map((n) => h('td', {}, count(day(d, n)))))))))),
  ];
}

export function mount(view, { signal }) {
  const form = view.querySelector('#stats-key'), input = form.querySelector('input'), out = view.querySelector('#stats-out'), say = view.querySelector('#stats-said');
  const ranges = view.querySelector('#stats-range'), me = view.querySelector('#count-me');
  let days = 7, key = store.get();

  me.checked = counted();
  // The browser's own privacy setting wins over the box, so say so rather than leave the owner wondering.
  if (declined()) me.closest('p').after(h('p', { class: 'fine' }, 'This browser asks websites not to track it (Do Not Track or Global Privacy Control), so it is never counted, whatever the box says.'));
  me.addEventListener('change', () => countMe(me.checked), { signal });

  async function load() {
    if (!key) return;
    form.hidden = true;
    ranges.hidden = false;
    say.textContent = 'Loading…';
    try {
      const res = await fetch(`/api/stats?days=${days}`, { headers: { authorization: `Bearer ${key}` }, signal });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (res.status === 401) { key = ''; store.set(''); form.hidden = false; ranges.hidden = true; input.focus(); }
        say.textContent = data.error ?? 'The stats didn’t load. Try again in a minute.';
        out.replaceChildren();
        return;
      }
      say.textContent = `Last ${days === 1 ? '24 hours' : `${days} days`}.`;
      out.replaceChildren(...render(data).filter(Boolean));
    } catch (e) { if (e.name !== 'AbortError') say.textContent = 'The stats didn’t load. Check your connection and try again.'; }
  }

  ranges.replaceChildren(...RANGES.map(([n, label]) => h('button', { type: 'button', 'aria-pressed': String(n === days), onclick: (e) => {
    days = n;
    for (const b of ranges.children) b.setAttribute('aria-pressed', String(b === e.currentTarget));
    load();
  } }, label)));
  form.addEventListener('submit', (e) => { e.preventDefault(); key = input.value.trim(); store.set(key); input.value = ''; load(); }, { signal });
  load();
}
