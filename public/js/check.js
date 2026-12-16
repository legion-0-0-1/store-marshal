import { FLOORS } from './engine/checks.js';
import { normaliseStore } from './engine/audit.js';
import { job, onJob, startJob, stopJob, jobClock, floorNote, reportUrl } from './job.js';
import { building } from './building.js';
import { calm, remember } from './dom.js';

const DOING = {
  loading: 'Timing how long the first screen takes to appear.',
  vitals: 'Measuring LCP, layout shift and blocking time on a simulated phone.',
  visitors: 'Asking Google what real visitors have experienced.',
  weight: 'Adding up everything the homepage downloads.',
  products: 'Reading the product list.',
  search: 'Reading page titles, descriptions and product data.',
  trust: 'Looking for store policies and testing links.',
};

export function mount(view, { signal, go }) {
  const $ = (id) => view.querySelector(`#${id}`);
  const form = $('form'), run = $('run'), store = $('store');
  let turn = 0, leaving = false;

  const best = Number(remember.get('best')) || 0;
  const house = building({ signal, onscore: ({ served }) => { if (served > best && house.score.playing) remember.set('best', served); } });
  $('building').append(house.el);

  function showForm(message = '') {
    run.hidden = true;
    form.hidden = false;
    $('error').textContent = message;
    store.toggleAttribute('aria-invalid', Boolean(message));
    const ready = job?.status === 'done';
    $('ready').hidden = !ready;
    if (ready) { $('ready').querySelector('a').href = reportUrl(job); $('ready').querySelector('a').textContent = `Open the report for ${job.host.replace(/^www\./, '')}`; }
    for (const f of FLOORS) house.mark(f.id, f.measures, '');
    document.title = 'Check a store | Store Marshal';
    if (matchMedia('(hover: hover)').matches) store.focus();
  }

  function paint() {
    const open = FLOORS.filter((f) => job.floors[f.id].left > 0);
    form.hidden = true;
    run.hidden = false;
    $('run-title').textContent = job.host.replace(/^www\./, '');
    $('count').textContent = `${job.done} of ${job.total} checks done`;
    run.style.setProperty('--done', job.done / job.total);
    for (const f of FLOORS) house.mark(f.id, floorNote(job.floors[f.id]), job.floors[f.id].left ? 'busy' : 'done');
    $('early').hidden = !job.early || job.status !== 'running';
    $('early').href = reportUrl(job);
    if (job.status === 'running') $('doing').textContent = open.length ? DOING[open[turn % open.length].id] : 'Putting the report together.';
    document.title = `Checking ${job.host} | Store Marshal`;
  }

  async function finish() {
    if (leaving) return;
    leaving = true;
    const bound = reportUrl(job);
    $('browse').hidden = $('stop').hidden = $('meanwhile').hidden = true;
    // Someone in the middle of the game decides for themselves when to leave.
    if (house.score.playing) {
      $('doing').textContent = 'Your report is ready.';
      $('open').href = bound;
      $('open').hidden = false;
      $('open').focus();
      return;
    }
    $('doing').textContent = 'Done. Opening the report.';
    await new Promise((r) => setTimeout(r, calm() ? 0 : 900));
    if (!signal.aborted) go(bound, { doors: true, replace: true });
  }

  function launch(input) {
    leaving = false;
    $('browse').hidden = $('stop').hidden = $('meanwhile').hidden = false;
    $('open').hidden = true;
    try { startJob(input); } catch (e) { return showForm(e.message); }
    paint();
    $('run-title').focus();
  }

  onJob((j) => {
    if (!j) return showForm();
    if (j.status === 'failed') { store.value = j.host; return showForm(j.error); }
    paint();
    if (j.status === 'done') finish();
  }, signal);

  const clock = setInterval(() => { if (job) $('clock').textContent = jobClock(job); }, 250);
  const words = setInterval(() => { turn++; if (job?.status === 'running') paint(); }, 4200);
  signal.addEventListener('abort', () => { clearInterval(clock); clearInterval(words); });

  form.addEventListener('submit', (e) => { e.preventDefault(); launch(store.value); });
  $('stop').addEventListener('click', stopJob);

  const asked = new URLSearchParams(location.search).get('store');
  // The address is dropped from the URL so Back and Refresh don't start the same check again.
  if (asked !== null) history.replaceState(null, '', '/check');
  let host = '';
  try { host = normaliseStore(asked ?? ''); } catch { /* the form explains it */ }
  if (asked !== null && !(job?.status === 'running' && job.host === host)) { store.value = asked; launch(asked); }
  else if (job?.status === 'running') paint();
  else showForm(job?.status === 'failed' ? job.error : '');
}
