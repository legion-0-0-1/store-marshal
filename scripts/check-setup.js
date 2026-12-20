// Tells you what is set up and what is left: npm run setup
// Add your live address to test that too: npm run setup -- https://store-marshal.YOUR-NAME.workers.dev
import { config } from '../public/js/config.js';

const line = (state, text, next) => console.log(`${{ ok: '  OK  ', todo: ' TODO ', off: '  --  ' }[state]} ${text}${next ? `\n       ${next}` : ''}`);
const key = process.env.PSI_KEY ?? '';
const get = async (url, options = {}) => {
  try { const res = await fetch(url, { signal: AbortSignal.timeout(90_000), ...options }); return { status: res.status, ok: res.ok, text: await res.text(), headers: res.headers }; } catch (e) { return { status: 0, ok: false, text: e.message }; }
};
// Turns Google's error into the one thing to do about it.
const reason = (text, api) => /API_KEY_INVALID|API key not valid/i.test(text) ? 'The key was mistyped. Copy it again from https://console.cloud.google.com/apis/credentials'
  : /API_KEY_SERVICE_BLOCKED/i.test(text) ? `The key isn't allowed to use the ${api}. Edit the key and add that API to its list.`
    : /SERVICE_DISABLED|has not been used|is disabled/i.test(text) ? `Turn on the ${api} in the same Google project (SETUP.md, part 1).`
      : /quota|RATE_LIMIT/i.test(text) ? 'Google says the limit is used up. Try again later.' : 'Google gave an unexpected answer. Try again in a few minutes.';

console.log('\nOn this computer');
if (!key) line('todo', 'Google key', 'Create it and paste it into .env (SETUP.md, part 1).');
else {
  const crux = await get(`https://chromeuxreport.googleapis.com/v1/records:queryHistoryRecord?key=${encodeURIComponent(key)}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ origin: 'https://www.wikipedia.org', formFactor: 'PHONE', metrics: ['largest_contentful_paint'] }) });
  line(crux.ok ? 'ok' : 'todo', 'Real visitor history (Chrome UX Report API)', crux.ok ? '' : reason(crux.text, 'Chrome UX Report API'));
  console.log('       Testing the speed test, which takes up to a minute.');
  const psi = await get(`https://www.googleapis.com/pagespeedonline/v5/runPagespeed?url=https%3A%2F%2Fexample.com%2F&key=${encodeURIComponent(key)}`);
  line(psi.ok ? 'ok' : 'todo', 'Speed test (PageSpeed Insights API)', psi.ok ? '' : reason(psi.text, 'PageSpeed Insights API'));
  line(config.analytics.cloudflareToken ? 'ok' : 'off', config.analytics.cloudflareToken ? 'Cloudflare Web Analytics is on' : 'Cloudflare Web Analytics is off. It’s optional (SETUP.md, part 6).');
}
const contact = await get(config.owner.contact);
line(contact.ok ? 'ok' : 'todo', `Developer offer: ${config.owner.contact}`, contact.ok ? '' : 'That page didn\'t open. Check owner.contact in public/js/config.js.');
line(config.adsense.client ? 'ok' : 'off', config.adsense.client ? 'Ads' : 'Ads are off, which is fine for now. Get your own domain before you apply (SETUP.md, part 5).');

const live = process.argv[2]?.replace(/\/+$/, '');
console.log('\nLive site');
if (!live) line('off', 'Not tested. Run this again with your live address after it.');
else {
  const site = await get(`${live}/`);
  line(site.ok && site.text.includes('Store Marshal') ? 'ok' : 'todo', `${live} opens`, site.ok ? '' : 'Look at the latest build in Cloudflare for an error.');
  if (site.ok) {
    const ask = (path) => get(`${live}/api/${path}`, { headers: { 'sec-fetch-site': 'same-origin' } });
    const page = await ask('page?site=example.com&path=%2F'), seen = Number(page.headers?.get('x-audit-status'));
    line(seen === 200 ? 'ok' : 'todo', 'It can read other websites', seen === 200 ? '' : `The test page answered ${seen || page.status}. Try a check on the site itself to be sure.`);
    const past = await ask('history?site=www.wikipedia.org');
    let said = '';
    try { said = JSON.parse(past.text).error ?? ''; } catch { /* not our own message */ }
    line(past.ok ? 'ok' : 'todo', 'It can reach Google with your key', past.ok ? '' : `${said} Add PSI_KEY as a secret in Cloudflare (SETUP.md, part 3).`);
    // A made-up key: the answer only says whether the stats page is set up.
    const stats = await get(`${live}/api/stats`, { headers: { 'sec-fetch-site': 'same-origin', authorization: 'Bearer not-the-key' } });
    line(stats.status === 401 ? 'ok' : 'off', stats.status === 401 ? 'The stats page is set up' : 'The stats page isn’t set up yet. It’s optional (SETUP.md, part 6).');
  }
}
console.log('');
