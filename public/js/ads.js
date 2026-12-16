import { config } from './config.js';
import { h } from './dom.js';

const { client, slots } = config.adsense;
const preview = location.hostname === 'localhost' && new URLSearchParams(location.search).has('adpreview');
let loaded = false;

// Returns a labelled ad, or null when ads are off.
export function ad(name) {
  if (preview) return h('aside', { class: 'ad', 'aria-label': 'Advertisement' }, h('p', {}, 'Advertisement'), h('div', { class: 'ad-preview' }, `AdSense slot: ${name}`));
  if (!/^ca-pub-\d+$/.test(client) || !slots[name]) return null;
  if (!loaded) {
    loaded = true;
    document.head.append(h('script', { async: true, crossorigin: 'anonymous', src: `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${client}` }));
  }
  const box = h('aside', { class: 'ad', 'aria-label': 'Advertisement' }, h('p', {}, 'Advertisement'),
    h('ins', { class: 'adsbygoogle', style: 'display:block', 'data-ad-client': client, 'data-ad-slot': slots[name], 'data-ad-format': 'auto', 'data-full-width-responsive': 'true' }));
  requestAnimationFrame(() => (window.adsbygoogle = window.adsbygoogle || []).push({}));
  return box;
}
