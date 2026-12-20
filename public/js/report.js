import { readSpeed, withVisitors } from './engine/audit.js';
import { loadReport } from './client.js';
import { desktopFor, startDesktop, addDesktop, onDesktop, timeLeft } from './desktop.js';
import { job, onJob } from './job.js';
import { PAGES, SPEED_PAGES, floorPage, detail, flagged, siteName } from './floors.js';
import { downloadDialog } from './download.js';
import { sampleReport, sampleApi } from './sample.js';
import { offer } from './hire.js';
import { isProblem } from './figures.js';
import { ad } from './ads.js';
import { track } from './track.js';
import { h, svg, calm, remember } from './dom.js';

const $ = (id) => document.getElementById(id);

export async function mount(view, { signal, go }) {
  const query = new URLSearchParams(location.search), asked = query.get('site') ?? query.get('store') ?? '';
  const live = job && [job.host, job.landed].includes(asked) ? job : null;
  const report = asked === 'example' ? await sampleReport() : live?.report ?? live?.early ?? loadReport(asked);
  if (asked === 'example') report.speed.desktop = withVisitors(readSpeed(await sampleApi.speed(report.host, 'desktop')), report.history?.desktop);
  if (signal.aborted) return;
  // A shared or reloaded link without a saved report runs the check again.
  if (!report) return go(asked && !live ? `/check?site=${encodeURIComponent(asked)}` : '/check', { replace: true });
  begin(report, signal);
}

function begin(report, signal) {
  const main = $('main'), lift = $('lift'), drawer = $('detail');
  const state = { mode: remember.get('mode') === 'dev' ? 'dev' : 'owner', device: 'mobile', visits: report.history?.phone ? 'phone' : 'desktop', waiting: false };
  const said = h('p', { class: 'sr', role: 'status' });
  let here = null, moving = null;
  document.title = `${siteName(report)} | Store Marshal`;

  const toggle = (label, options, value, pick) => h('div', { class: 'toggle', role: 'group', 'aria-label': label }, options.map(([id, text]) => h('button', { type: 'button', 'aria-pressed': String(id === value), onclick: () => pick(id) }, text)));
  const arrow = (d) => svg('svg', { viewBox: '0 0 20 20', 'aria-hidden': 'true' }, svg('path', { d }));

  // Fills in the speed floors when a check that is still running finishes.
  if (report.pending?.length) onJob((j) => {
    if (j?.status === 'done' && j.report.host === report.host && report.pending.length) { report = j.report; addDesktop(report); redraw(); tools(); }
    if (j?.status === 'failed' && report.pending.length) { report = { ...report, pending: [], speedError: j.error }; redraw(); }
  }, signal);

  // The computer test runs by itself. Picking Computer before it ends means "switch when it's ready".
  function pickDevice(device) {
    state.waiting = device === 'desktop' && !report.speed?.desktop;
    if (state.waiting) { if (desktopFor(report.host)?.status !== 'running') startDesktop(report.host); return refreshDevice(); }
    state.device = device;
    redraw();
  }
  function deviceNote() {
    const test = desktopFor(report.host);
    if (report.speed?.desktop) return state.fresh ? 'Computer results are ready.' : '';
    if (test?.status === 'running') return `Computer results: ${timeLeft(test)}.${state.waiting ? ' We’ll switch to them for you.' : ''}`;
    return test?.status === 'failed' ? `${test.error} Pick Computer to try again.` : '';
  }
  function deviceBar() {
    const busy = !report.speed?.desktop && desktopFor(report.host)?.status === 'running';
    const bar = toggle('Device', [['mobile', 'Phone'], ['desktop', 'Computer']], state.device, pickDevice);
    if (busy) bar.lastChild.append(h('i', { class: 'spin', 'aria-hidden': 'true' }));
    return h('div', { class: 'device' }, bar, h('p', { class: `device-note ${busy ? 'busy' : ''}` }, deviceNote()));
  }
  // Swaps only the buttons, so nobody loses their place while reading.
  function refreshDevice() {
    const old = main.querySelector('.floor:not(.leaving) .device');
    if (!old || !SPEED_PAGES.includes(here)) return;
    const at = [...old.querySelectorAll('button')].indexOf(document.activeElement), next = deviceBar();
    old.replaceWith(next);
    if (at >= 0) next.querySelectorAll('button')[at].focus();
  }
  if (!report.example && report.speed && !report.speed.desktop && !addDesktop(report) && !desktopFor(report.host)) startDesktop(report.host);
  if (report.pending?.length) addDesktop(report);
  onDesktop((test) => {
    if (test?.host !== report.host) return;
    addDesktop(report);
    if (test.status === 'running') return refreshDevice();
    state.fresh = Boolean(report.speed?.desktop);
    said.textContent = deviceNote();
    if (state.waiting && state.fresh) { state.device = 'desktop'; state.fresh = false; }
    const turned = state.waiting && state.device === 'desktop';
    state.waiting = false;
    if (turned) redraw(); else refreshDevice();
  }, signal);
  const ticking = setInterval(() => { const note = main.querySelector('.floor:not(.leaving) .device-note.busy'); if (note) note.textContent = deviceNote(); }, 1000);
  signal.addEventListener('abort', () => clearInterval(ticking));

  const ctx = () => ({
    mode: state.mode, device: state.device, visits: state.visits, open, goto,
    controls(id) {
      const i = PAGES.findIndex((p) => p.id === id), prev = PAGES[i - 1], next = PAGES[i + 1];
      return h('div', { class: 'wall-nav' },
        next ? h('button', { type: 'button', class: 'call next', onclick: () => goto(next.id) }, arrow('M4 13l6-6 6 6'), h('span', {}, next.name)) : h('button', { type: 'button', class: 'call next', onclick: openDownload }, arrow('M10 3v9M5.5 8.5 10 13l4.500-4.500M4 17h12'), h('span', {}, 'Download report')),
        prev && h('button', { type: 'button', class: 'call', onclick: () => goto(prev.id) }, arrow('M4 7l6 6 6-6'), h('span', {}, prev.name)));
    },
    extra: (id) => id === 'visitors' ? report.history?.phone && report.history.desktop && h('div', { class: 'device' }, toggle('Device', [['phone', 'Phone'], ['desktop', 'Computer']], state.visits, (v) => { state.visits = v; redraw(); })) : SPEED_PAGES.includes(id) && (report.speed || desktopFor(report.host)) && deviceBar(),
  });

  function page(id) {
    const el = floorPage(report, id, ctx()), inner = el.querySelector('.stage-in');
    if (id === 'overview' && state.mode === 'dev') inner.append(flagged(report.speed?.[state.device]) ?? '');
    if (id === 'plan') {
      if (report.results.some(isProblem)) inner.append(offer(report));
      inner.append(h('p', { class: 'again' }, h('a', { href: '/check' }, report.example ? 'Check your own site' : 'Check another site')), ad('report') ?? '');
    }
    return el;
  }

  // Going up a floor brings the next page down from above, the way it looks from inside a lift.
  function show(id, { focus = true } = {}) {
    const from = PAGES.findIndex((p) => p.id === here), to = PAGES.findIndex((p) => p.id === id);
    if (to < 0 || to === from) return;
    moving?.finish();
    const old = main.querySelector('.floor'), next = page(id);
    here = id;
    track('floor', id);
    main.append(next);
    for (const b of lift.querySelectorAll('button')) b.toggleAttribute('aria-current', b.dataset.id === id);
    lift.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest', inline: 'center' });
    if (old && !calm()) {
      const way = to > from ? 1 : -1, timing = { duration: 620, easing: 'cubic-bezier(.65,0,.2,1)' };
      old.inert = true;
      main.classList.add('moving');
      old.classList.add('leaving');
      old.animate([{ translate: '0 0' }, { translate: `0 ${way * 100}%` }], { ...timing, fill: 'forwards' });
      const a = moving = next.animate([{ translate: `0 ${way * -100}%` }, { translate: '0 0' }], timing);
      a.onfinish = () => { old.remove(); if (moving === a) { moving = null; main.classList.remove('moving'); } };
    } else old?.remove();
    if (focus) next.querySelector('h1').focus({ preventScroll: true });
    scrollTo(0, 0);
  }
  const goto = (id) => { if (id !== here) { history.pushState(null, '', `#${id}`); show(id); } };
  const step = (n) => { const p = PAGES[PAGES.findIndex((x) => x.id === here) + n]; if (p) goto(p.id); };
  function redraw() {
    moving?.finish();
    const old = main.querySelector('.floor'), top = old.querySelector('.stage').scrollTop, next = page(here);
    next.classList.remove('sweep');
    old.replaceWith(next);
    next.querySelector('.stage').scrollTop = top;
    tools();
  }

  function open(id) {
    drawer.replaceChildren(h('button', { type: 'button', class: 'close', 'aria-label': 'Close', onclick: () => drawer.close() }, svg('svg', { viewBox: '0 0 20 20', 'aria-hidden': 'true' }, svg('path', { d: 'M5 5l10 10M15 5 5 15' }))), toggle('Explain for', [['owner', 'Business owner'], ['dev', 'Developer']], state.mode, (m) => { setMode(m); open(id); }), detail(report, id, state.mode));
    drawer.querySelector('.detail-title').id = 'detail-title';
    if (isProblem(report.results.find((x) => x.id === id))) drawer.querySelector('.detail').append(offer(report, id));
    for (const pre of drawer.querySelectorAll('pre')) {
      const copy = h('button', { type: 'button', class: 'copy', onclick: async () => { try { await navigator.clipboard.writeText(pre.textContent); copy.textContent = 'Copied'; } catch { copy.textContent = 'Select the code to copy it'; } } }, 'Copy code');
      pre.after(copy);
    }
    if (!drawer.open) drawer.showModal();
    drawer.scrollTop = 0;
  }
  drawer.addEventListener('click', (e) => { if (e.target === drawer) drawer.close(); });

  const openDownload = () => downloadDialog($('download'), report, state.mode);
  function setMode(mode) { state.mode = mode; remember.set('mode', mode); track('mode', mode); redraw(); }
  function tools() {
    $('tools').replaceChildren(...[toggle('Explain for', [['owner', 'Business owner'], ['dev', 'Developer']], state.mode, setMode),
      document.fullscreenEnabled && h('button', { type: 'button', class: 'button quiet present', onclick: () => { if (document.fullscreenElement) document.exitFullscreen(); else { track('present'); document.documentElement.requestFullscreen(); } } }, document.fullscreenElement ? 'Exit full screen' : 'Present'),
      h('button', { type: 'button', class: 'button', onclick: openDownload }, 'Download')].filter(Boolean));
  }
  document.addEventListener('fullscreenchange', tools, { signal });

  $('tools').after(said);
  $('site-name').textContent = report.example ? 'Example report' : siteName(report);
  lift.append(...PAGES.map((p) => h('button', { type: 'button', class: `floor-${p.id}`, 'data-id': p.id, onclick: () => goto(p.id) }, h('b', {}, String(p.n)), h('span', {}, p.name))));
  addEventListener('popstate', () => { if (location.pathname === '/report') show(location.hash.slice(1) || 'overview'); }, { signal });
  addEventListener('keydown', (e) => {
    if (e.altKey || e.ctrlKey || e.metaKey || document.querySelector('dialog[open]') || /^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName)) return;
    if (e.key === 'ArrowRight' || e.key === 'PageDown') { e.preventDefault(); step(1); } else if (e.key === 'ArrowLeft' || e.key === 'PageUp') { e.preventDefault(); step(-1); }
  }, { signal });
  tools();
  show(PAGES.some((p) => p.id === location.hash.slice(1)) ? location.hash.slice(1) : 'overview', { focus: false });
}
