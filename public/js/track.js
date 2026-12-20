// Counts what people do here, such as checks started and finished and which downloads they choose,
// so the owner can see what works. No cookies, nothing stored on the device, nothing that tells one
// visitor from another, and never the address that was checked. The privacy page says the same.
import { config } from './config.js';

const SKIP = 'uncounted';
// Browsers that send Global Privacy Control or Do Not Track are never counted.
export const declined = () => navigator.globalPrivacyControl === true || navigator.doNotTrack === '1';
// The owner can switch counting off for their own browser on the stats page.
export const counted = () => { try { return !localStorage.getItem(SKIP); } catch { return true; } };
export const countMe = (yes) => { try { if (yes) localStorage.removeItem(SKIP); else localStorage.setItem(SKIP, '1'); } catch { /* storage is blocked */ } };
const allowed = () => !declined() && counted();

const device = () => { const side = Math.min(screen.width, screen.height); return side < 600 ? 'phone' : side < 1000 ? 'tablet' : 'computer'; };
export function pageName() {
  if (document.title.startsWith('Page not found')) return '404';
  const name = location.pathname.replace(/\.html$/, '').replace(/^\/+|\/+$/g, '') || 'home';
  if (name === 'report' && new URLSearchParams(location.search).get('site') === 'example') return 'example';
  return name === 'index' ? 'home' : name;
}

// Only the first event carries the site that sent the visitor, and only its name.
let from = (() => { try { const r = new URL(document.referrer); return r.origin === location.origin ? '' : r.hostname.replace(/^www\./, ''); } catch { return ''; } })();

export function track(name, detail = '', value = 0) {
  if (!config.analytics.counter || !allowed()) return;
  const body = JSON.stringify({ name, detail, value: Math.round(value), page: pageName(), from, device: device() });
  from = '';
  try { navigator.sendBeacon?.('/api/event', new Blob([body], { type: 'text/plain' })); } catch { /* counting must never break the page */ }
}

let started = false;
export function startCounting() {
  if (started) return;
  started = true;
  const { cloudflareToken } = config.analytics;
  // Cloudflare Web Analytics: visitors, pages, countries, devices and real loading speed. Also cookie-free.
  if (cloudflareToken && allowed()) {
    const s = document.createElement('script');
    s.defer = true;
    s.src = 'https://static.cloudflareinsights.com/beacon.min.js';
    s.setAttribute('data-cf-beacon', JSON.stringify({ token: cloudflareToken, spa: true }));
    document.head.append(s);
  }
  const { contact, site } = config.owner, bare = (u) => u.replace(/\/+$/, '');
  document.addEventListener('click', (e) => {
    const a = e.target.closest?.('a[href]');
    if (!a) return;
    if (a.href === contact) track('developer', 'contact page');
    else if (bare(a.href) === bare(site)) track('developer', 'portfolio');
  }, true);
}
