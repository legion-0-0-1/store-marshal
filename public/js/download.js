// Every download is made in the browser from the report on screen. Nothing is uploaded.
import { h, remember, siteLink } from './dom.js';
import { byPriority } from './engine/audit.js';
import { FLOORS, CHECKS, LEVELS, SOURCES } from './engine/checks.js';
import { PAGES, floorPage, detail, siteName, niceDate } from './floors.js';
import { isProblem } from './figures.js';
import { config } from './config.js';
import { track } from './track.js';

const fileName = (report) => `${siteName(report)} website report ${new Date(report.checkedAt).toLocaleDateString('sv-SE')}`;

function save(name, type, text) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  h('a', { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

// Spreadsheets run cells that start with these characters as formulas, so they are made plain text.
const cell = (v) => { const s = String(v ?? ''); return `"${(/^[=+\-@\t\r]/.test(s) ? `'${s}` : s).replaceAll('"', '""')}"`; };
export function toCsv(report) {
  const rows = [['Website', 'Floor', 'Check', 'Rating', 'Result', 'Measured from', 'Finding', 'Item', 'Address', 'Note', 'Element']];
  for (const r of report.results) {
    const base = [siteName(report), FLOORS.find((f) => f.id === r.area).name, r.name, LEVELS[r.status], r.value, SOURCES[r.source] ?? 'Public pages', r.headline];
    if (r.items?.length) for (const i of r.items) rows.push([...base, i.label, siteLink(report.host, i) ?? '', i.note, i.code ?? '']);
    else rows.push([...base, '', '', '', '']);
  }
  return `﻿${rows.map((r) => r.map(cell).join(',')).join('\r\n')}`;
}
const toJson = (report) => JSON.stringify(report, (k, v) => (k === 'frames' || k === 'shot' ? undefined : v), 2);

async function toHtml(report, mode, by) {
  const css = (await Promise.all(['base', 'report', 'print'].map(async (f) => (await fetch(`/css/${f}.css`)).text()))).join('\n');
  const doc = document.implementation.createHTMLDocument(fileName(report));
  doc.documentElement.lang = 'en';
  doc.documentElement.dataset.theme = 'light';
  doc.head.append(h('meta', { charset: 'utf-8' }), h('meta', { name: 'viewport', content: 'width=device-width, initial-scale=1' }),
    h('link', { rel: 'stylesheet', href: 'https://fonts.googleapis.com/css2?family=Big+Shoulders:opsz,wght@10..72,100..900&family=Hanken+Grotesk:wght@400..800&display=swap' }), h('style', {}, css));
  doc.body.className = 'saved';
  const signed = by && h('p', { class: 'wall-by' }, `Prepared by ${by}`);
  const floors = PAGES.map((p) => floorPage(report, p.id, { mode, device: 'mobile', visits: report.history?.phone ? 'phone' : 'desktop', controls: (id) => (id === 'overview' ? signed : null) }));
  for (const f of floors) f.classList.remove('sweep');
  const bad = byPriority(report.results).filter(isProblem);
  doc.body.append(...floors, bad.length ? h('section', { class: 'details' }, h('h1', {}, mode === 'dev' ? 'How to fix each one' : 'What to do about each one'), bad.map((r) => detail(report, r.id, mode, { limit: 12 }))) : '',
    h('p', { class: 'closing' }, `${report.example ? 'Example report for a made-up business. ' : ''}Made with Store Marshal on ${niceDate(report.checkedAt)} from ${CHECKS.length} fixed checks of public pages. Speed: ${report.speed?.mobile ? (report.speed.mobile.source === 'local' ? 'Lighthouse lab test' : 'Google PageSpeed Insights') : 'not measured'}. Lab results vary a little between runs.`,
      // Left out when someone puts their own name on the report.
      !by && h('span', {}, ' Need a developer? ', h('a', { href: config.owner.contact }, `Contact ${config.owner.alias} (${config.owner.name})`), ', who made Store Marshal.')));
  return doc;
}
const serialise = (doc) => `<!doctype html>\n${doc.documentElement.outerHTML}`;

async function print(report, mode, by) {
  // Opened before any waiting, or the browser treats it as an unwanted pop-up.
  const win = open('', '_blank', 'width=1180,height=860');
  if (!win) throw new Error('Your browser blocked the print window. Allow pop-ups for this site and try again.');
  const doc = await toHtml(report, mode, by);
  // The request list is too long for paper. It stays in the web page version.
  for (const el of doc.querySelectorAll('.water')) el.closest('.fig').remove();
  doc.body.classList.add('paper');
  win.document.write(serialise(doc));
  win.document.close();
  await new Promise((r) => setTimeout(r, 400));
  await Promise.race([win.document.fonts.ready, new Promise((r) => setTimeout(r, 4000))]);
  fit(win.document);
  win.focus();
  win.print();
}

// Shrinks a floor that is taller than a sheet of paper, so each floor stays on one page.
function fit(doc) {
  for (const floor of doc.querySelectorAll('.floor')) {
    const inner = floor.querySelector('.stage-in'), room = floor.clientHeight;
    let zoom = 1;
    // Shrinking also makes lines longer, which frees more height, so it settles in small steps.
    while (zoom > 0.5 && inner.getBoundingClientRect().height > room) inner.style.zoom = (zoom -= 0.03).toFixed(2);
  }
}

export function downloadDialog(dialog, report, mode) {
  const by = h('input', { type: 'text', maxlength: 80, autocomplete: 'organization', placeholder: 'Your name or business' });
  by.value = remember.get('by') ?? '';
  const error = h('p', { class: 'error', role: 'alert' }), name = fileName(report);
  // Starts with whatever is on screen, but a developer may well be sending this to the owner.
  const reader = h('fieldset', { class: 'reader' }, h('legend', {}, 'Written for'), [['owner', 'Business owner', 'Steps in plain words'], ['dev', 'Developer', 'Technical advice and code']].map(([id, title, about]) =>
    h('label', {}, h('input', { type: 'radio', name: 'reader', value: id, checked: id === mode }), h('span', {}, title, h('small', {}, about)))));
  const chosen = () => reader.querySelector(':checked').value;
  const choice = (title, about, work) => h('button', { type: 'button', onclick: async () => {
    error.textContent = '';
    remember.set('by', by.value.trim());
    try { await work(by.value.trim()); track('download', title); dialog.close(); } catch (e) { error.textContent = e.message || 'The download didn’t work. Try again.'; }
  } }, title, h('small', {}, about));
  dialog.replaceChildren(
    h('button', { type: 'button', class: 'close', 'aria-label': 'Close', onclick: () => dialog.close() }, '✕'),
    h('h2', { id: 'download-title' }, 'Download report'),
    h('label', {}, 'Prepared by (optional)', by),
    reader,
    h('div', { class: 'formats' },
      choice('PDF', 'One page per floor. Choose “Save as PDF” in the print window.', (who) => print(report, chosen(), who)),
      choice('Web page', 'One file that opens in any browser.', async (who) => save(`${name}.html`, 'text/html', serialise(await toHtml(report, chosen(), who)))),
      choice('Spreadsheet', 'Every finding with the pages and elements affected (CSV).', () => save(`${name}.csv`, 'text/csv', toCsv(report))),
      choice('Raw data', 'Everything measured, for other tools (JSON).', () => save(`${name}.json`, 'application/json', toJson(report)))),
    error);
  dialog.showModal();
}
