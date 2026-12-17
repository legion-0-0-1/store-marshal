// The floating bar that follows a running check around the site.
import { h, svg } from './dom.js';
import { FLOORS } from './engine/checks.js';
import { onJob, job, stopJob, startJob, jobClock, floorNote, reportUrl, interrupted, onlySpeedLeft } from './job.js';
import { isProblem } from './figures.js';

const icon = (d) => svg('svg', { viewBox: '0 0 20 20', 'aria-hidden': 'true' }, svg('path', { d }));
let dock, open = false, where = '';

const onCheckPage = () => where.startsWith('/check') && !where.startsWith('/checks');
const onItsReport = () => job && where.startsWith('/report') && new URLSearchParams(where.split('?')[1]).get('site') === (job.landed ?? job.host);

function draw() {
  const hide = !job || onCheckPage() || (onItsReport() && job.status === 'done');
  dock.hidden = hide;
  if (hide) { open = false; return; }
  const running = job.status === 'running', share = job.done / job.total;
  const title = running ? `Checking ${job.host.replace(/^www\./, '')}` : job.status === 'done' ? 'Your report is ready' : 'The check stopped';
  const bad = job.report?.results.filter(isProblem).length;
  const line = running ? h('span', {}, onlySpeedLeft(job) ? 'Speed test running, ' : `${job.done} of ${job.total} done, `, h('time', {}, jobClock(job))) : h('span', {}, job.status === 'done' ? `${job.host.replace(/^www\./, '')}: ${bad ? `${bad} things to look at` : 'nothing to fix'}` : job.error);
  const main = running ? h('a', { class: 'button quiet', href: '/check' }, 'Show') : job.status === 'done' ? h('a', { class: 'button', href: reportUrl(job) }, 'Open report') : h('a', { class: 'button', href: '/check' }, 'Try again');
  dock.className = `dock is-${job.status} ${onlySpeedLeft(job) ? 'waiting' : ''}`;
  dock.style.setProperty('--done', share);
  dock.replaceChildren(
    open ? h('div', { class: 'dock-more' },
      h('ol', {}, FLOORS.map((f) => h('li', { class: `floor-${f.id}` }, h('b', {}, String(f.n)), h('strong', {}, f.name), h('span', {}, floorNote(job.floors[f.id]))))),
      running && h('p', {}, job.early && !onItsReport() ? h('a', { href: reportUrl(job) }, 'See the first results') : null, h('button', { type: 'button', onclick: stopJob }, 'Cancel check'))) : '',
    h('div', { class: 'dock-bar' },
      h('button', { type: 'button', class: 'dock-main', 'aria-expanded': String(open), onclick: () => { open = !open; draw(); } },
        h('i', { class: 'dock-shaft', 'aria-hidden': 'true' }, h('i', {})), h('span', { class: 'dock-text' }, h('strong', {}, title), line), icon(open ? 'M5 8l5 5 5-5' : 'M5 12l5-5 5 5')),
      main,
      !running && h('button', { type: 'button', class: 'dock-close', 'aria-label': 'Dismiss', onclick: stopJob }, icon('M5 5l10 10M15 5 5 15'))));
}

export function moveDock(path) { where = path; open = false; draw(); }

export function setUpDock(el) {
  dock = el;
  const said = h('p', { class: 'sr', role: 'status' });
  el.after(said);
  let last = '';
  onJob((j) => {
    draw();
    // Only the ending is announced. Reading out every check would be noise.
    const now = j?.status ?? '';
    if (now !== last && (now === 'done' || now === 'failed')) said.textContent = now === 'done' ? `The report for ${j.host} is ready.` : j.error;
    last = now;
  });
  setInterval(() => { const t = dock.querySelector('time'); if (t && job) t.textContent = jobClock(job); }, 1000);
  // A full page reload stops a running check, so pick it up again.
  const host = interrupted();
  if (host && !onCheckPage()) try { startJob(host); } catch { /* the saved address was damaged */ }
}
