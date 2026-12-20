// The check that is running, if any. It belongs to the site rather than to a page, so people can
// browse while it works.
import { runAudit, normaliseSite, AuditError } from './engine/audit.js';
import { FLOORS, CHECKS } from './engine/checks.js';
import { createClient, saveReport } from './client.js';
import { isProblem } from './figures.js';
import { desktop, startDesktop, stopDesktop, addDesktop, onDesktop } from './desktop.js';
import { track } from './track.js';

// Sorts a failure into a few plain reasons for the stats page, without the address.
const why = (message) => [[/blocking|Too many/i, 'Site blocks automated visits'], [/returned error|took too long|secure connection|redirects/i, 'Site didn’t answer'], [/web page/i, 'Not a web page'],
  [/lost the connection/i, 'Visitor lost connection'], [/limit|busy|key/i, 'Google test limit or key'], [/./, 'Other']].find(([test]) => test.test(message))[1];
const secondsSince = (t) => (Date.now() - t) / 1000;

const listeners = new Set();
export const onJob = (fn, signal) => { listeners.add(fn); signal?.addEventListener('abort', () => listeners.delete(fn)); };
const tell = () => { for (const fn of [...listeners]) fn(job); };

// status: 'running' | 'done' | 'failed'. `early` holds the report without speed, once it's ready.
export let job = null;

const KEY = 'running';
const note = (host) => { try { if (host) sessionStorage.setItem(KEY, host); else sessionStorage.removeItem(KEY); } catch { /* storage is blocked */ } };
export const interrupted = () => { try { return sessionStorage.getItem(KEY); } catch { return null; } };

// Throws an AuditError straight away if the address can't be right.
export function startJob(input) {
  const host = normaliseSite(input);
  stopJob();
  const control = new AbortController();
  const mine = job = {
    host, control, status: 'running', began: Date.now(), ended: 0, done: 0, total: CHECKS.length, early: null, report: null, error: '',
    floors: Object.fromEntries(FLOORS.map((f) => [f.id, { left: CHECKS.filter((c) => c.area === f.id).length, known: 0, problems: 0, blanks: 0 }])),
  };
  note(host);
  track('check_start');
  const hear = (e) => {
    if (job !== mine) return;
    if (e.type === 'site') {
      mine.landed = e.host;
      mine.measuring = Date.now();
      // A moment later, so the phone test is always first in line. The report waits for that one.
      setTimeout(() => { if (job === mine && mine.status === 'running') startDesktop(e.host); }, 200);
    }
    if (e.type === 'early') mine.early = e.report;
    if (e.type === 'check') {
      const floor = mine.floors[e.result.area];
      mine.done++;
      floor.left--;
      if (isProblem(e.result)) floor.problems++;
      if (e.result.status === 'unknown') floor.blanks++; else floor.known++;
    }
    tell();
  };
  runAudit(host, createClient(control.signal), hear).then((report) => {
    if (job !== mine) return;
    // Without a Google key the two tests run one after the other on this computer.
    if (report.speed?.mobile.source === 'local' && desktop?.status === 'running') desktop.usual = (Date.now() - desktop.began) * 2;
    if (!addDesktop(report)) saveReport(report);
    Object.assign(mine, { status: 'done', report, ended: Date.now() });
    track('report_ready', '', secondsSince(mine.began));
    if (report.speedError) track('speed_failed', why(report.speedError));
  }, (e) => {
    if (job !== mine) return;
    stopDesktop();
    Object.assign(mine, { status: 'failed', error: e instanceof AuditError ? e.message : 'Something went wrong during the check. Try again.', ended: Date.now() });
    track('check_failed', why(mine.error), secondsSince(mine.began));
  }).then(() => { if (job === mine) { note(null); tell(); } });
  tell();
  return mine;
}

// Keeps the finished report complete even if nobody is looking at it when the computer test ends.
onDesktop(() => { if (job?.report) addDesktop(job.report); });

export function stopJob() {
  if (!job) return;
  const old = job;
  job = null;
  note(null);
  if (old.status === 'running') { old.control.abort(); stopDesktop(); }
  tell();
}

export const jobClock = (j) => { const s = Math.floor(((j.ended || Date.now()) - j.began) / 1000); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
// Everything but the speed test is in. Google sends nothing back until it finishes, so there is no percentage to show.
export const onlySpeedLeft = (j) => j.status === 'running' && Boolean(j.early);
export const progress = (j) => `${j.done} of ${j.total} checks done${onlySpeedLeft(j) ? '. Speed test still running' : ''}`;
export const floorNote = ({ left, known, problems, blanks }) => (left ? 'Checking' : !known ? 'Not measured' : problems ? `${problems} to look at` : blanks ? 'Partly measured' : 'All good');
export const reportUrl = (j) => `/report?site=${encodeURIComponent(j.landed ?? j.host)}`;
