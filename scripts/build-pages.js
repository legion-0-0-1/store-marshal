// Writes every HTML page and ads.txt from the rules and your settings: npm run build
import { writeFile, rm } from 'node:fs/promises';
import { FLOORS, CHECKS, METRICS } from '../public/js/engine/checks.js';
import { config } from '../public/js/config.js';

const out = (name) => new URL(`../public/${name}`, import.meta.url);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const publisher = config.adsense.client.match(/^ca-(pub-\d+)$/)?.[1];
const { owner } = config, site = config.site.replace(/\/$/, '');
const newTab = 'target="_blank" rel="noopener"';
// "Legion" with the real name beside it, so it's clear they are the same person.
const ownerLink = `<a href="${esc(owner.site)}" ${newTab}>${esc(owner.alias)} (${esc(owner.name)})</a>`;
const contact = `<h2>Contact</h2><p>Questions or corrections? <a href="${esc(owner.contact)}" ${newTab}>Write to ${esc(owner.alias)}</a>${config.contactEmail ? ` or email <a href="mailto:${esc(config.contactEmail)}">${esc(config.contactEmail)}</a>` : ''}.</p>`;

const mark = '<svg viewBox="0 0 32 32" aria-hidden="true"><g fill="currentColor" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"><path d="M16.0 4.0L20.1 11.4L28.4 13.0L22.6 19.1L23.6 27.5L16.0 23.9L8.4 27.5L9.4 19.1L3.6 13.0L11.9 11.4Z"/></g><g fill="currentColor"><circle cx="16.0" cy="4.0" r="2.1"/><circle cx="28.4" cy="13.0" r="2.1"/><circle cx="23.6" cy="27.5" r="2.1"/><circle cx="8.4" cy="27.5" r="2.1"/><circle cx="3.6" cy="13.0" r="2.1"/></g><path class="tick" d="M11.6 17.4l3.2 3.2 5.8-6.6" fill="none" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const brand = `<a class="brand" href="/">${mark}Store Marshal</a>`;
const colours = '<label>Colours <select id="theme"><option value="system">Match device</option><option value="light">Light</option><option value="dark">Dark</option></select></label>';
const header = `<header class="site-head">${brand}<nav aria-label="Main"><a href="/check">Check a website</a><a href="/checks">What we check</a><a href="/#developer">Need a developer?</a></nav></header>`;
const footer = `<footer class="site-foot">
    <p>Made and run by ${ownerLink}.<br>Independent, and not affiliated with Google.</p>
    <nav aria-label="Footer"><a href="/check">Check a website</a><a href="/checks">What we check</a><a href="/about">About</a><a href="/privacy">Privacy</a></nav>
    ${colours}
  </footer>`;

// `path` is the page's public address. Pages without one, like reports, stay out of search results.
const shell = ({ title, description, body, path, cls = 'text' }) => `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${esc(title)}</title>
  <meta name="description" content="${esc(description)}">
  <meta name="color-scheme" content="light dark">
  ${path ? `<link rel="canonical" href="${site}${path}">` : '<meta name="robots" content="noindex">'}
  <meta property="og:type" content="website">
  <meta property="og:site_name" content="Store Marshal">
  <meta property="og:title" content="${esc(title)}">
  <meta property="og:description" content="${esc(description)}">
${path ? `  <meta property="og:url" content="${site}${path}">\n` : ''}  <meta property="og:image" content="${site}/share.png">
  <meta property="og:image:width" content="1200">
  <meta property="og:image:height" content="630">
  <meta property="og:image:alt" content="Store Marshal: a building with one coloured floor for each part of a website check">
  <meta name="twitter:card" content="summary_large_image">
  <link rel="icon" href="/icon.svg" type="image/svg+xml">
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
const textPage = (title, description, body, path, cls) => shell({ path, cls, title: `${title} | Store Marshal`, description, body: `  ${header}
  <main id="main" class="page">
${body}
  </main>
  ${footer}` });

// A short form that takes people straight into a check from anywhere.
const ask = (id) => `<form class="ask" action="/check"><label class="sr" for="${id}">Website address</label><div class="field"><input id="${id}" name="site" type="text" inputmode="url" autocomplete="off" autocapitalize="none" spellcheck="false" placeholder="yoursite.com" required><button class="button big" type="submit">Check site</button></div></form>`;

const lcp = CHECKS.find((c) => c.id === 'speed.lcp');
const home = shell({
  title: 'Store Marshal: free website audit',
  description: 'Check any website’s speed, accessibility, search listing and security, and see what to fix first.',
  path: '/', cls: 'home',
  body: `  <div class="hero">
    <div class="hero-copy">
      ${header}
      <main id="main">
        <h1>Get your website in order</h1>
        <p class="lead">Store Marshal inspects any website floor by floor and shows you what’s slow, broken or missing, with the steps to fix it.</p>
        ${ask('hero-site')}
        <p class="hint">Free, with no sign-up and nothing to install. Or <a href="/report?site=example">look at an example report</a>.</p>
      </main>
    </div>
    <div class="hero-building" id="building"></div>
  </div>

  <section class="feel" aria-labelledby="feel-title">
    <div class="feel-copy">
      <h2 id="feel-title">Feel what a slow website feels like</h2>
      <p>These are Google’s three Core Web Vitals. Drag the slider, then try to buy the bag.</p>
      <div id="feel-controls"></div>
    </div>
    <div class="feel-side" id="feel-phone"></div>
  </section>

  <section class="past" aria-labelledby="past-title">
    <div class="past-copy">
      <h2 id="past-title">Google has been timing your visitors</h2>
      <p>Chrome measures how pages load for people who really visit, and Google publishes the results for sites with enough traffic. Store Marshal puts up to 40 weeks of it in your report, so you can see the week things changed.</p>
      <p class="quiet-note">This chart is an example from a made-up business.</p>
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
    <ol class="leaves">${FLOORS.map((f) => `<li><a class="leaf floor-${f.id}" data-floor="${f.id}" href="/report?site=example#${f.id}"><span class="leaf-n">${f.n}</span><span class="leaf-name">${f.name}</span><span class="leaf-q">${esc(f.question)}</span></a></li>`).join('')}</ol>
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
        ['Speed for real visitors, week by week', false, true],
        ['Titles, descriptions and headings on several pages', false, true],
        ['Dead links, and missing contact or privacy pages', false, true],
        ['What to do, for an owner and for a developer', false, true],
        ['A report you can hand to a client', false, true],
      ].map(([what, ...has]) => `<tr><th>${what}</th>${has.map((yes) => `<td><span class="has ${yes ? 'yes' : 'no'}">${yes ? 'Yes' : 'No'}</span></td>`).join('')}</tr>`).join('')}</tbody>
    </table></div>
  </section>

  <section class="faq" aria-labelledby="faq-title">
    <h2 id="faq-title">Before you ask</h2>
    <div>${[
      ['Is it really free?', 'Yes. There’s no account, no trial and no paid version of the report.'],
      ['How long does a check take?', 'Usually one to two minutes, and up to three for a heavy site. Nearly all of that is Google’s speed test, so you can open the search and trust results within seconds while it finishes.'],
      ['Which websites does it work with?', 'Any public one: shops, blogs, portfolios, news, schools, apps. It doesn’t matter what it was built with, because the checks read the same page code a browser does.'],
      ['Will it change anything on my site?', 'No. It only reads public pages, the same ones any visitor can open. It never logs in, fills in a form or places an order.'],
      ['Can I check a site that isn’t mine?', 'Yes, as long as it’s public. It’s useful before a client call, or to see how a competitor is doing.'],
      ['Does it use AI?', 'No. Every check is a fixed rule with a published limit, so the same page always gives the same answer.'],
      ['Why would some results be missing?', 'Google only publishes visitor history for sites with enough Chrome traffic, and some sites block automated requests or build their pages in the browser. The report says so when that happens.'],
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
    <h2>See what your visitors see</h2>
    ${ask('last-site')}
  </section>
  <div id="ad"></div>
  ${footer}`,
});

const check = shell({
  title: 'Check a website | Store Marshal', description: 'Enter a website address to check its speed, accessibility, search listing and security.',
  path: '/check', cls: 'check',
  body: `  <div class="check-side">
    ${header}
    <main id="main">
      <form id="form" action="/check" novalidate>
        <h1><label for="site">Which website should we inspect?</label></h1>
        <div class="field">
          <input id="site" name="site" type="text" inputmode="url" autocomplete="off" autocapitalize="none" spellcheck="false" placeholder="yoursite.com" aria-describedby="error hint">
          <button class="button big" type="submit">Check site</button>
        </div>
        <p id="error" class="error" role="alert"></p>
        <p id="hint" class="hint">It usually takes one to two minutes and reads public pages only. No login, nothing to install.</p>
        <p id="ready" hidden><a class="button quiet"></a></p>
      </form>
      <section id="run" hidden aria-labelledby="run-title">
        <h1 id="run-title" tabindex="-1"></h1>
        <p class="lead" id="doing" aria-live="polite"></p>
        <p class="clock"><span id="clock">0:00</span><span id="count"></span></p>
        <dl class="tests" id="tests" hidden><div><dt>Phone speed</dt><dd id="phone-test"></dd></div><div><dt>Computer speed</dt><dd id="computer-test"></dd></div></dl>
        <p class="actions"><a class="button" id="open" hidden>Open report</a><a class="button" id="early" hidden>See first results</a><a class="button quiet" id="browse" href="/">Minimise and look around</a><button class="button plain" type="button" id="stop">Cancel</button></p>
        <p class="hint" id="meanwhile">The check keeps going in a small bar while you look around. Or stay and run the lift: pick the floors where people are waiting.</p>
      </section>
    </main>
    ${footer}
  </div>
  <div class="check-building" id="building"></div>`,
});

const report = shell({
  title: 'Website report | Store Marshal', description: 'A free check of a website: speed, accessibility, search listing and security, with what to fix first.',
  cls: 'report',
  body: `  <header class="topbar">
    ${brand}
    <p class="topbar-site" id="site-name"></p>
    <div class="topbar-tools" id="tools"></div>
  </header>
  <nav class="lift" id="lift" aria-label="Report pages"></nav>
  <main id="main" tabindex="-1"><noscript><p class="page">This report needs JavaScript.</p></noscript></main>
  <dialog id="detail" class="drawer" aria-labelledby="detail-title"></dialog>
  <dialog id="download" class="modal" aria-labelledby="download-title"></dialog>`,
});

const checks = textPage('What we check', 'Every Store Marshal check, the limit it uses and why it matters to visitors.', `
<h1>What we check</h1>
<p class="lead">Store Marshal runs ${CHECKS.length} checks. Each one is a fixed rule with a published limit, so the same page always gives the same result.</p>
<p>A problem is rated low, medium or high. The rating reflects how far past the limit the site is and how directly a visitor would notice. Where Google publishes a limit we use it, and where we chose our own, we say so.</p>
<p>We read the homepage and up to six pages it links to, picked from different parts of the site. Problems elsewhere won’t show up. If a site refuses some of our requests, the report says it is incomplete.</p>
<p>The accessibility checks find common problems, not all of them. They can’t tell you whether a site is easy to use with a screen reader, or whether it meets a legal standard.</p>
<h2>Speed metrics</h2>
<div class="scroll"><table><thead><tr><th>Metric</th><th>What it tells you</th><th>Good</th><th>Poor</th></tr></thead><tbody>
${Object.values(METRICS).map((m) => `<tr><th>${m.name} (${m.short})</th><td>${m.about}</td><td>up to ${m.format(m.good)}</td><td>over ${m.format(m.poor)}</td></tr>`).join('\n')}
</tbody></table></div>
<p>Speed is measured with Lighthouse, Google’s own testing tool, on a simulated mid-range phone with a slow connection. Where Google has enough data from real Chrome visitors, the rating uses that instead. INP can only come from real visitors.</p>
<p>The Visitors floor uses the Chrome UX Report, which Google updates every Monday. Each point covers 28 days, and we ask for up to 40 weeks.</p>
<p>The same test also runs on a simulated computer, and the report lets you switch between the two. These are the phone limits. Computer test results are held to Lighthouse’s stricter computer limits, and the ratings always use the phone.</p>
${FLOORS.map((f) => `<h2 class="floor-head floor-${f.id}"><span>${f.n}</span>${f.name}</h2><p>${esc(f.question)}</p>${CHECKS.filter((c) => c.area === f.id).map((c) => `<h3>${esc(c.name)}</h3><p>${esc(c.why)}</p><p class="fine">${esc(c.rule)}</p>`).join('\n')}`).join('\n')}`, '/checks');

const about = textPage('About', 'What Store Marshal is, how it works and what it can’t do.', `
<h1>About Store Marshal</h1>
<p class="lead">A marshal keeps order and makes sure everything is as it should be. This one inspects websites.</p>
<h2>How it works</h2>
<p>You enter a website address. Store Marshal opens the same public pages any visitor can see, runs Google’s Lighthouse on the homepage, asks Google what real Chrome visitors have experienced there, and compares everything with a list of fixed rules. It doesn’t use AI.</p>
<h2>How to read a result</h2>
<p>Treat it as a list of things to look at. Some sites have good reasons to break a rule, and some results can be wrong when a site is built in an unusual way. Look at the page yourself before you change anything.</p>
<p>Lab speed results move a little between runs, even when nothing on the site has changed. Compare a few runs before you decide a fix has worked.</p>
<h2>Who runs it</h2>
<p>${ownerLink} made Store Marshal and runs it. ${esc(owner.alias)} is the name ${esc(owner.name)} works under as a ${esc(owner.role)}. If you’d like a fix done for you, <a href="${esc(owner.contact)}" ${newTab}>get in touch</a>.</p>
<h2>If someone checks your site</h2>
<p>A check makes about 40 requests for public pages and loads the homepage twice in a test browser, as a phone and as a computer, and only when someone asks for it. Store Marshal never logs in, fills in a form or places an order. Its page requests identify themselves as “StoreMarshal”, and if your site blocks them, the check stops.</p>
${contact}`, '/about');

const { counter, cloudflareToken } = config.analytics, counting = counter || cloudflareToken;
const countingText = counting ? `<h2>Counting visits</h2>
<p>We count visits and what people do here, such as how many checks start and finish and which downloads people choose, to see what works and what doesn’t.${cloudflareToken ? ' We use Cloudflare Web Analytics and our own counter.' : ''} ${cloudflareToken ? 'Neither uses' : 'It doesn’t use'} cookies or stores anything on your device, and ${cloudflareToken ? 'neither records' : 'it doesn’t record'} the address you check, your IP address or anything else that tells you apart from other visitors.</p>
<p>What we keep is the page or action, the site that sent you (its name only), your country and whether you use a phone, tablet or computer. ${cloudflareToken ? 'Cloudflare Web Analytics also measures how fast our pages load for you. ' : ''}Counts are kept for three months.</p>
<p>If your browser sends Global Privacy Control or Do Not Track, we don’t count you at all.</p>` : '';
const privacy = textPage('Privacy', 'What Store Marshal collects and what it doesn’t.', `
<h1>Privacy</h1>
<p class="lead">You don’t need an account, and we don’t keep your reports.</p>
<h2>When you run a check</h2>
<p>The website address you enter goes to our server, which reads that site’s public pages. Google’s PageSpeed Insights may run the speed test, in which case Google receives the address too. We also ask Google’s Chrome UX Report for that site’s visitor history, which contains no information about individual people. The report is put together in your browser and we don’t save it.</p>
<p>Our hosting provider processes your IP address to deliver the site and to limit misuse.</p>
<h2>On your device</h2>
<p>Your browser holds the finished report until you close the tab. It also remembers your colour choice, your reading mode, your best lift score and the “Prepared by” name if you use them. They stay on your device.</p>
${countingText}
<h2>Fonts</h2>
<p>The typefaces load from Google Fonts, so Google receives your IP address when the page opens. Reports saved as a web page also load them from there.</p>
${publisher ? `<h2>Ads</h2>
<p>This site shows ads from Google AdSense. Third-party vendors, including Google, use cookies to show ads based on your visits to this and other websites. You can turn off personalised ads in <a href="https://adssettings.google.com">Google’s Ads Settings</a>, or read <a href="https://policies.google.com/technologies/partner-sites">how Google uses data from sites that use its services</a>.</p>
<p>Where the law requires it, we ask for your consent first. Downloaded reports contain no ads.</p>` : counting ? '<h2>Ads</h2><p>This site has no ads and no tracking cookies.</p>' : '<h2>Ads and tracking</h2><p>This site has no ads, analytics or tracking cookies.</p>'}
${contact}`, '/privacy');

// Private: only opens with the stats key, and stays out of search results.
const stats = textPage('Visitor stats', 'What Store Marshal’s own counter saw.', `
<h1>Visitor stats</h1>
<p class="lead">What Store Marshal’s own counter saw. Each step is a total, so it shows where people stop, not who they are.</p>
<form id="stats-key" class="stats-key"><label for="stats-key-input">Stats key</label><div class="field"><input id="stats-key-input" type="password" autocomplete="current-password" required><button class="button" type="submit">Show stats</button></div></form>
<div id="stats-range" class="toggle" role="group" aria-label="Time range" hidden></div>
<p id="stats-said" class="fine" role="status"></p>
<div id="stats-out"></div>
<p class="stats-me"><label><input id="count-me" type="checkbox"> Count my own visits in this browser</label></p>
<p class="fine">For visitors, pages, countries and devices, open Web Analytics in your Cloudflare dashboard.</p>`, undefined, 'stats');

const missing = textPage('Page not found', 'This page doesn’t exist.', `
<h1>This floor doesn’t exist</h1>
<p class="lead">The address may be mistyped, or the page may have moved.</p>
<p><a class="button big" href="/check">Check a website</a></p>`);

const files = { index: home, check, report, checks, about, privacy, stats, 404: missing };
await Promise.all([
  ...Object.entries(files).map(([name, html]) => writeFile(out(`${name}.html`), html)),
  publisher ? writeFile(out('ads.txt'), `google.com, ${publisher}, DIRECT, f08c47fec0942fa0\n`) : rm(out('ads.txt'), { force: true }),
]);
console.log(`Pages written. Ads are ${publisher ? 'on' : 'off'}. Developer offer links to ${config.owner.contact}.`);
