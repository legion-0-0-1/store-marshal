// Writes every HTML page and ads.txt from the rules and your settings: npm run build
import { writeFile, rm } from 'node:fs/promises';
import { FLOORS, CHECKS, METRICS } from '../public/js/engine/checks.js';
import { config } from '../public/js/config.js';

const out = (name) => new URL(`../public/${name}`, import.meta.url);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const publisher = config.adsense.client.match(/^ca-(pub-\d+)$/)?.[1];
const { owner } = config;
const newTab = 'target="_blank" rel="noopener"';
// "Legion" with the real name beside it, so it's clear they are the same person.
const ownerLink = `<a href="${esc(owner.site)}" ${newTab}>${esc(owner.alias)} (${esc(owner.name)})</a>`;
const contact = `<h2>Contact</h2><p>Questions or corrections? <a href="${esc(owner.contact)}" ${newTab}>Write to ${esc(owner.alias)}</a>${config.contactEmail ? ` or email <a href="mailto:${esc(config.contactEmail)}">${esc(config.contactEmail)}</a>` : ''}.</p>`;

const mark = '<svg viewBox="0 0 32 32" aria-hidden="true"><g fill="currentColor" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"><path d="M16.0 4.0L20.1 11.4L28.4 13.0L22.6 19.1L23.6 27.5L16.0 23.9L8.4 27.5L9.4 19.1L3.6 13.0L11.9 11.4Z"/></g><g fill="currentColor"><circle cx="16.0" cy="4.0" r="2.1"/><circle cx="28.4" cy="13.0" r="2.1"/><circle cx="23.6" cy="27.5" r="2.1"/><circle cx="8.4" cy="27.5" r="2.1"/><circle cx="3.6" cy="13.0" r="2.1"/></g><path class="tick" d="M11.6 17.4l3.2 3.2 5.8-6.6" fill="none" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const brand = `<a class="brand" href="/">${mark}Store Marshal</a>`;
const colours = '<label>Colours <select id="theme"><option value="system">Match device</option><option value="light">Light</option><option value="dark">Dark</option></select></label>';
const header = `<header class="site-head">${brand}<nav aria-label="Main"><a href="/check">Check a store</a><a href="/checks">What we check</a><a href="/#developer">Need a developer?</a></nav></header>`;
const footer = `<footer class="site-foot">
    <p>Made and run by ${ownerLink}.<br>Independent, and not affiliated with Shopify or Google.</p>
    <nav aria-label="Footer"><a href="/check">Check a store</a><a href="/checks">What we check</a><a href="/about">About</a><a href="/privacy">Privacy</a></nav>
    ${colours}
  </footer>`;

const shell = ({ title, description, body, cls = 'text', head = '' }) => `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${esc(title)}</title>
  <meta name="description" content="${esc(description)}">
  <meta name="color-scheme" content="light dark">
  ${head}<link rel="icon" href="/icon.svg" type="image/svg+xml">
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Big+Shoulders:opsz,wght@10..72,100..900&family=Hanken+Grotesk:wght@400..800&display=swap">
  ${['base', 'building', 'home', 'check', 'report'].map((s) => `<link rel="stylesheet" href="/css/${s}.css">`).join('\n  ')}
  <script src="/js/theme.js"></script>
  <script type="module" src="/js/main.js"></script>
</head>
<body>
  <a class="skip" href="#main">Skip to content</a>
  <div id="view" class="${cls}">
${body}
  </div>
  <aside id="dock" class="dock" aria-label="Running check" hidden></aside>
  <div class="doors" aria-hidden="true"><i></i><i></i></div>
</body>
</html>
`;
const textPage = (title, description, body) => shell({ title: `${title} | Store Marshal`, description, body: `  ${header}
  <main id="main" class="page">
${body}
  </main>
  ${footer}` });

// A short form that takes people straight into a check from anywhere.
const ask = (id) => `<form class="ask" action="/check"><label class="sr" for="${id}">Store address</label><div class="field"><input id="${id}" name="store" type="text" inputmode="url" autocomplete="off" autocapitalize="none" spellcheck="false" placeholder="yourstore.com" required><button class="button big" type="submit">Check store</button></div></form>`;

const lcp = CHECKS.find((c) => c.id === 'speed.lcp');
const home = shell({
  title: 'Store Marshal: free Shopify store audit',
  description: 'Check any Shopify store’s Core Web Vitals, products, search listing and trust pages, and see what to fix first.',
  cls: 'home',
  body: `  <div class="hero">
    <div class="hero-copy">
      ${header}
      <main id="main">
        <h1>Get your store in order</h1>
        <p class="lead">Store Marshal inspects any Shopify store floor by floor and shows you what’s slow, broken or missing, with the steps to fix it.</p>
        ${ask('hero-store')}
        <p class="hint">Free, with no sign-up and nothing to install. Or <a href="/report?store=example">look at an example report</a>.</p>
      </main>
    </div>
    <div class="hero-building" id="building"></div>
  </div>

  <section class="feel" aria-labelledby="feel-title">
    <div class="feel-copy">
      <h2 id="feel-title">Feel what a slow store feels like</h2>
      <p>These are Google’s three Core Web Vitals. Drag the slider, then try to shop.</p>
      <div id="feel-controls"></div>
    </div>
    <div class="feel-side" id="feel-phone"></div>
  </section>

  <section class="past" aria-labelledby="past-title">
    <div class="past-copy">
      <h2 id="past-title">Google has been timing your visitors</h2>
      <p>Chrome measures how pages load for people who really visit, and Google publishes the results for stores with enough traffic. Store Marshal puts up to 40 weeks of it in your report, so you can see the week things changed.</p>
      <p class="quiet-note">This chart is an example from a made-up store.</p>
    </div>
    <div id="trend" class="past-chart"></div>
  </section>

  <section class="two" aria-label="Two ways to read a finding">
    <div class="two-owner">
      <h2>Plain words for the owner</h2>
      <p>${esc(lcp.why)}</p>
      <ol>${lcp.owner.map((s) => `<li>${esc(s)}</li>`).join('')}</ol>
    </div>
    <div class="two-dev">
      <h2>Code for the developer</h2>
      <p>${esc(lcp.dev)}</p>
      <pre tabindex="0"><code>${esc(lcp.code)}</code></pre>
    </div>
  </section>

  <section class="pages" aria-labelledby="pages-title">
    <div class="pages-copy">
      <h2 id="pages-title">Present it like you made it</h2>
      <p>One topic per page, full screen if you like. Put your name on it and download it as a PDF, web page or spreadsheet. Open any floor of the example.</p>
    </div>
    <ol class="leaves">${FLOORS.map((f) => `<li><a class="leaf floor-${f.id}" data-floor="${f.id}" href="/report?store=example#${f.id}"><span class="leaf-n">${f.n}</span><span class="leaf-name">${f.name}</span><span class="leaf-q">${esc(f.question)}</span></a></li>`).join('')}</ol>
  </section>

  <section class="beyond" aria-labelledby="beyond-title">
    <div>
      <h2 id="beyond-title">A speed test stops at speed</h2>
      <p>Store Marshal runs Google’s speed test too, then keeps going. ${CHECKS.length} checks, each with a fixed and published limit.</p>
      <p><a href="/checks">Read every check</a></p>
    </div>
    <div class="scroll"><table>
      <thead><tr><th>What you find out</th><th>Speed test alone</th><th>Store Marshal</th></tr></thead>
      <tbody>${[
        ['Lighthouse scores and Core Web Vitals', true, true],
        ['Which products are missing pictures or descriptions', false, true],
        ['Search titles and product data on several product pages', false, true],
        ['Missing store policies and dead links', false, true],
        ['What to do, for an owner and for a developer', false, true],
        ['A report you can hand to a client', false, true],
      ].map(([what, ...has]) => `<tr><th>${what}</th>${has.map((yes) => `<td><span class="has ${yes ? 'yes' : 'no'}">${yes ? 'Yes' : 'No'}</span></td>`).join('')}</tr>`).join('')}</tbody>
    </table></div>
  </section>

  <section class="faq" aria-labelledby="faq-title">
    <h2 id="faq-title">Before you ask</h2>
    <div>${[
      ['Is it really free?', 'Yes. There’s no account, no trial and no paid version of the report.'],
      ['How long does a check take?', 'Usually about a minute. Most of that is the speed test, so the product, search and trust results open within seconds while it finishes.'],
      ['Will it change anything in my store?', 'No. It only reads public pages, the same ones any shopper can open. It never logs in, adds to a cart or places an order.'],
      ['Can I check a store that isn’t mine?', 'Yes, any public Shopify store. It’s useful before a client call, or to see how a competitor is doing.'],
      ['Does it use AI?', 'No. Every check is a fixed rule with a published limit, so the same store data always gives the same answer.'],
      ['Why would some results be missing?', 'Google only publishes visitor history for stores with enough Chrome traffic, and some stores block automated requests. The report says so when that happens.'],
    ].map(([q, a]) => `<details name="faq"><summary>${q}</summary><p>${a}</p></details>`).join('')}</div>
  </section>

  <section class="hire" id="developer" aria-labelledby="hire-title">
    <div class="hire-copy">
      <h2 id="hire-title">Need a developer?</h2>
      <p>I’m ${esc(owner.alias)}, also known as ${esc(owner.name)}. I made Store Marshal, and I’m a ${esc(owner.role)}. If your report turns up something you’d rather not fix yourself, tell me about it.</p>
      <p class="actions"><a class="button big" href="${esc(owner.contact)}" ${newTab}>Contact ${esc(owner.alias)}</a><a class="button big quiet" href="${esc(owner.site)}" ${newTab}>See my work</a></p>
    </div>
    <div class="hire-lift" id="hire-lift" aria-hidden="true"></div>
  </section>

  <section class="last">
    <h2>See what your shoppers see</h2>
    ${ask('last-store')}
  </section>
  <div id="ad"></div>
  ${footer}`,
});

const check = shell({
  title: 'Check a store | Store Marshal', description: 'Enter a Shopify store address to check its speed, products, search listing and trust pages.',
  cls: 'check',
  body: `  <div class="check-side">
    ${header}
    <main id="main">
      <form id="form" action="/check" novalidate>
        <h1><label for="store">Which store should we inspect?</label></h1>
        <div class="field">
          <input id="store" name="store" type="text" inputmode="url" autocomplete="off" autocapitalize="none" spellcheck="false" placeholder="yourstore.com" aria-describedby="error hint">
          <button class="button big" type="submit">Check store</button>
        </div>
        <p id="error" class="error" role="alert"></p>
        <p id="hint" class="hint">It takes about a minute and reads public pages only. No login, no app to install.</p>
        <p id="ready" hidden><a class="button quiet"></a></p>
      </form>
      <section id="run" hidden aria-labelledby="run-title">
        <h1 id="run-title" tabindex="-1"></h1>
        <p class="lead" id="doing" aria-live="polite"></p>
        <p class="clock"><span id="clock">0:00</span><span id="count"></span></p>
        <p class="actions"><a class="button" id="open" hidden>Open report</a><a class="button" id="early" hidden>See first results</a><a class="button quiet" id="browse" href="/">Minimise and look around</a><button class="button plain" type="button" id="stop">Cancel</button></p>
        <p class="hint" id="meanwhile">The check keeps going in a small bar while you look around. Or stay and run the lift: pick the floors where people are waiting.</p>
      </section>
    </main>
    ${footer}
  </div>
  <div class="check-building" id="building"></div>`,
});

const report = shell({
  title: 'Store report | Store Marshal', description: 'A Store Marshal store report.',
  cls: 'report', head: '<meta name="robots" content="noindex">\n  ',
  body: `  <header class="topbar">
    ${brand}
    <p class="topbar-store" id="store-name"></p>
    <div class="topbar-tools" id="tools"></div>
  </header>
  <nav class="lift" id="lift" aria-label="Report pages"></nav>
  <main id="main" tabindex="-1"><noscript><p class="page">This report needs JavaScript.</p></noscript></main>
  <dialog id="detail" class="drawer" aria-labelledby="detail-title"></dialog>
  <dialog id="download" class="modal" aria-labelledby="download-title"></dialog>`,
});

const checks = textPage('What we check', 'Every Store Marshal check, the limit it uses and why it matters to shoppers.', `
<h1>What we check</h1>
<p class="lead">Store Marshal runs ${CHECKS.length} checks. Each one is a fixed rule with a published limit, so the same store data always gives the same result.</p>
<p>A problem is rated low, medium or high. The rating reflects how far past the limit the store is and how directly a shopper would notice. Where Google publishes a limit we use it, and where we chose our own, we say so.</p>
<p>We read the homepage, up to 1,000 products, six product pages spread across the catalogue and up to two collection pages. Problems elsewhere in the store won’t show up. If a store refuses some of our requests, the report says it is incomplete.</p>
<h2>Speed metrics</h2>
<div class="scroll"><table><thead><tr><th>Metric</th><th>What it tells you</th><th>Good</th><th>Poor</th></tr></thead><tbody>
${Object.values(METRICS).map((m) => `<tr><th>${m.name} (${m.short})</th><td>${m.about}</td><td>up to ${m.format(m.good)}</td><td>over ${m.format(m.poor)}</td></tr>`).join('\n')}
</tbody></table></div>
<p>Speed is measured with Lighthouse, Google’s own testing tool, on a simulated mid-range phone with a slow connection. Where Google has enough data from real Chrome visitors, the rating uses that instead. INP can only come from real visitors.</p>
<p>The Visitors floor uses the Chrome UX Report, which Google updates every Monday. Each point covers 28 days, and we ask for up to 40 weeks.</p>
<p>These are the phone limits. If you also run the computer test, its lab results are held to Lighthouse’s stricter computer limits.</p>
${FLOORS.map((f) => `<h2 class="floor-head floor-${f.id}"><span>${f.n}</span>${f.name}</h2><p>${esc(f.question)}</p>${CHECKS.filter((c) => c.area === f.id).map((c) => `<h3>${esc(c.name)}</h3><p>${esc(c.why)}</p><p class="fine">${esc(c.rule)}</p>`).join('\n')}`).join('\n')}`);

const about = textPage('About', 'What Store Marshal is, how it works and what it can’t do.', `
<h1>About Store Marshal</h1>
<p class="lead">A marshal keeps order and makes sure everything is as it should be. This one inspects Shopify stores.</p>
<h2>How it works</h2>
<p>You enter a store address. Store Marshal opens the same public pages any visitor can see, runs Google’s Lighthouse on the homepage, asks Google what real Chrome visitors have experienced there, and compares everything with a list of fixed rules. It doesn’t use AI.</p>
<h2>How to read a result</h2>
<p>Treat it as a list of things to look at. Some stores have good reasons to break a rule, and some results can be wrong when a theme is built in an unusual way. Look at the page yourself before you change anything.</p>
<p>Lab speed results move a little between runs, even when nothing on the store has changed. Compare a few runs before you decide a fix has worked.</p>
<h2>Who runs it</h2>
<p>${ownerLink} made Store Marshal and runs it. ${esc(owner.alias)} is the name ${esc(owner.name)} works under as a ${esc(owner.role)}. If you’d like a fix done for you, <a href="${esc(owner.contact)}" ${newTab}>get in touch</a>.</p>
<h2>If you own a store</h2>
<p>A check asks for about 40 public pages and loads the homepage once in a test browser, and only when someone asks for it. Store Marshal never logs in, adds to a cart or places an order. Its page requests identify themselves as “StoreMarshal”, and if your store blocks them, the check stops.</p>
${contact}`);

const privacy = textPage('Privacy', 'What Store Marshal collects and what it doesn’t.', `
<h1>Privacy</h1>
<p class="lead">You don’t need an account, and we don’t keep your reports.</p>
<h2>When you run a check</h2>
<p>The store address you enter goes to our server, which reads that store’s public pages. Google’s PageSpeed Insights may run the speed test, in which case Google receives the address too. We also ask Google’s Chrome UX Report for that store’s visitor history, which contains no information about individual people. The report is put together in your browser and we don’t save it.</p>
<p>Our hosting provider processes your IP address to deliver the site and to limit misuse.</p>
<h2>On your device</h2>
<p>Your browser holds the finished report until you close the tab. It also remembers your colour choice, your reading mode, your best lift score and the “Prepared by” name if you use them. They stay on your device.</p>
<h2>Fonts</h2>
<p>The typefaces load from Google Fonts, so Google receives your IP address when the page opens. Reports saved as a web page also load them from there.</p>
${publisher ? `<h2>Ads</h2>
<p>This site shows ads from Google AdSense. Third-party vendors, including Google, use cookies to show ads based on your visits to this and other websites. You can turn off personalised ads in <a href="https://adssettings.google.com">Google’s Ads Settings</a>, or read <a href="https://policies.google.com/technologies/partner-sites">how Google uses data from sites that use its services</a>.</p>
<p>Where the law requires it, we ask for your consent first. Downloaded reports contain no ads.</p>` : '<h2>Ads and tracking</h2><p>This site has no ads, analytics or tracking cookies.</p>'}
${contact}`);

const missing = textPage('Page not found', 'This page doesn’t exist.', `
<h1>This floor doesn’t exist</h1>
<p class="lead">The address may be mistyped, or the page may have moved.</p>
<p><a class="button big" href="/check">Check a store</a></p>`);

const files = { index: home, check, report, checks, about, privacy, 404: missing };
await Promise.all([
  ...Object.entries(files).map(([name, html]) => writeFile(out(`${name}.html`), html)),
  publisher ? writeFile(out('ads.txt'), `google.com, ${publisher}, DIRECT, f08c47fec0942fa0\n`) : rm(out('ads.txt'), { force: true }),
]);
console.log(`Pages written. Ads are ${publisher ? 'on' : 'off'}. Developer offer links to ${config.owner.contact}.`);
