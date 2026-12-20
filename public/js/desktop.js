// The computer speed test. It starts by itself alongside the phone test and belongs to the site
// rather than to a page, so it carries on while people read the report.
import { readSpeed, withVisitors, AuditError } from './engine/audit.js';
import { createClient, saveReport } from './client.js';
import { track } from './track.js';

const listeners = new Set();
export const onDesktop = (fn, signal) => { listeners.add(fn); signal?.addEventListener('abort', () => listeners.delete(fn)); };
const tell = () => { for (const fn of [...listeners]) fn(desktop); };

// Most sites finish within this. It is only used to say roughly how long is left.
export const USUAL = 60_000;

// status: 'running' | 'done' | 'failed'
export let desktop = null;
export const desktopFor = (host) => (desktop?.host === host ? desktop : null);

export function stopDesktop() {
  desktop?.control.abort();
  desktop = null;
}

export function startDesktop(host) {
  if (desktopFor(host)?.status === 'running') return;
  stopDesktop();
  const control = new AbortController();
  const mine = desktop = { host, control, status: 'running', began: Date.now(), usual: USUAL, result: null, error: '' };
  createClient(control.signal).speed(host, 'desktop').then((raw) => ({ status: 'done', result: readSpeed(raw) }))
    .catch((e) => ({ status: 'failed', error: e instanceof AuditError ? e.message : 'The computer test didn’t finish.' }))
    .then((end) => {
      if (desktop !== mine) return;
      Object.assign(mine, end);
      track(end.status === 'done' ? 'computer_ready' : 'computer_failed', '', (Date.now() - mine.began) / 1000);
      tell();
    });
  tell();
}

// Adds a finished computer test to its report. Says whether anything was added.
export function addDesktop(report) {
  const test = desktopFor(report.host);
  if (test?.status !== 'done' || report.speed?.desktop) return false;
  report.speed = { ...report.speed, desktop: withVisitors(test.result, report.history?.desktop) };
  if (!report.pending?.length) saveReport(report);
  return true;
}

// Google sends no progress, so this is an estimate and stops counting when it runs out.
export function timeLeft({ began, usual }) {
  const left = Math.ceil((began + usual - Date.now()) / 5000) * 5;
  if (left >= 60) return 'ready in about a minute';
  if (left > 5) return `ready in about ${left} seconds`;
  return left > -30 ? 'almost ready' : 'taking longer than usual, and may need up to three minutes in all';
}
