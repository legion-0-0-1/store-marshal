// Starts each page, and swaps pages without a full reload so a running check is never interrupted.
import { setUpDock, moveDock } from './dock.js';
import { calm } from './dom.js';
import { mount as home } from './home.js';
import { mount as check } from './check.js';
import { mount as report } from './report.js';
import { mount as stats } from './stats.js';
import { track, pageName, startCounting } from './track.js';

const PAGES = { home, check, report, stats };
const view = document.getElementById('view'), doors = document.querySelector('.doors');
let control = null, shown = location.pathname + location.search, trip = 0;

const pause = (ms) => new Promise((r) => setTimeout(r, calm() ? 0 : ms));

function begin() {
  control?.abort();
  control = new AbortController();
  document.dispatchEvent(new Event('newpage'));
  moveDock(location.pathname + location.search);
  PAGES[view.className]?.(view, { signal: control.signal, go });
  if (view.className !== 'stats') track('view', pageName());
}

// options.doors closes the lift doors, changes page, then opens them.
async function go(url, { replace = false, doors: useDoors = false, push = true } = {}) {
  const target = new URL(url, location.href), mine = ++trip;
  let next;
  try {
    const res = await fetch(target.pathname);
    if (!(res.headers.get('content-type') ?? '').includes('html')) throw new Error('Not a page');
    next = new DOMParser().parseFromString(await res.text(), 'text/html');
  } catch { location.href = target.href; return; }
  if (mine !== trip) return;
  if (useDoors) { doors.classList.add('closed'); await pause(600); }
  if (push) history[replace ? 'replaceState' : 'pushState'](null, '', target);
  shown = target.pathname + target.search;

  const swap = () => {
    const fresh = next.getElementById('view');
    view.className = fresh.className;
    view.replaceChildren(...fresh.childNodes);
    document.title = next.title;
    scrollTo(0, 0);
    begin();
    const spot = target.hash && view.className !== 'report' && document.getElementById(target.hash.slice(1));
    if (spot) spot.scrollIntoView();
    else if (!view.contains(document.activeElement)) { const h1 = view.querySelector('h1'); h1?.setAttribute('tabindex', '-1'); h1?.focus({ preventScroll: true }); }
  };
  if (!useDoors && document.startViewTransition && !calm()) document.startViewTransition(swap);
  else swap();
  if (useDoors) { await pause(120); doors.classList.remove('closed'); }
}

document.addEventListener('click', (e) => {
  const a = e.target.closest?.('a[href]');
  if (!a || e.defaultPrevented || e.button || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey || a.target || a.hasAttribute('download')) return;
  const url = new URL(a.href);
  if (url.origin !== location.origin || /\.\w+$/.test(url.pathname)) return;
  if (url.pathname + url.search === shown && url.hash) return;
  e.preventDefault();
  go(url);
});
// Address boxes outside the check page hand over to it.
document.addEventListener('submit', (e) => {
  if (e.defaultPrevented || !e.target.matches('.ask')) return;
  e.preventDefault();
  go(`/check?site=${encodeURIComponent(new FormData(e.target).get('site'))}`);
});
addEventListener('popstate', () => { if (location.pathname + location.search !== shown) go(location.href, { push: false }); });

startCounting();
setUpDock(document.getElementById('dock'));
begin();
