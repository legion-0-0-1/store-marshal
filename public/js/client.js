// Talks to this site's own /api, and carries a finished report from the check page to the report page.
import { AuditError } from './engine/audit.js';

async function call(route, params, signal) {
  let res;
  try { res = await fetch(`/api/${route}?${params}`, { signal }); } catch { throw new AuditError('We lost the connection. Check your internet and try again.'); }
  if (!res.ok) throw new AuditError((await res.json().catch(() => ({}))).error ?? 'Something went wrong on our side. Try again in a minute.');
  return res;
}

// Pass a signal to make every request in a check cancellable.
export const createClient = (signal) => ({
  async page(store, path) {
    const res = await call('page', new URLSearchParams({ store, path }), signal);
    const meta = (name) => res.headers.get(`x-audit-${name}`);
    return { status: Number(meta('status')), url: meta('url'), ms: Number(meta('ms')), text: await res.text() };
  },
  async links(store, paths) {
    const params = new URLSearchParams({ store });
    for (const p of paths) params.append('path', p);
    return (await call('links', params, signal)).json();
  },
  async history(store) {
    return (await call('history', new URLSearchParams({ store }), signal)).json();
  },
  async speed(store, strategy = 'mobile') {
    return (await call('speed', new URLSearchParams({ store, strategy }), signal)).json();
  },
});

const KEY = 'report:';
let memory = null;

export function saveReport(report) {
  memory = report;
  const put = (r) => sessionStorage.setItem(KEY + r.host, JSON.stringify(r));
  try { put(report); return true; } catch { /* too big: try again without pictures */ }
  const slim = structuredClone(report);
  for (const s of Object.values(slim.speed ?? {})) { s.frames = []; s.shot = null; }
  try { put(slim); return true; } catch { return false; }
}

export function loadReport(host) {
  if (memory?.host === host) return memory;
  try {
    const r = JSON.parse(sessionStorage.getItem(KEY + host));
    return r?.version === 3 ? r : null;
  } catch { return null; }
}
