// "Need a developer?" inside a report. It copies a short brief first, so nobody has to retype the findings.
import { h } from './dom.js';
import { config } from './config.js';
import { byPriority } from './engine/audit.js';
import { isProblem } from './figures.js';
import { track } from './track.js';

export function brief(report, only) {
  const all = byPriority(report.results).filter(isProblem), list = only ? all.filter((r) => r.id === only) : all.slice(0, 8);
  return [`Website: https://${report.host}`, '', 'Store Marshal found:', ...list.map((r) => `- ${r.headline}`), all.length > list.length && !only ? `- And ${all.length - list.length} more in the report` : null].filter((l) => l !== null).join('\n');
}

export function offer(report, only) {
  const { owner } = config, said = h('p', { class: 'offer-said', role: 'status' });
  const work = h('a', { href: owner.site, target: '_blank', rel: 'noopener' }, 'See my work');
  const intro = (line) => h('div', {}, h('h2', {}, 'Need a developer?'), h('p', {}, `I’m ${owner.alias} (${owner.name}). I made Store Marshal, and ${line}`), said);
  // The example business is made up, so there is nothing worth copying.
  if (report.example) return h('aside', { class: 'offer' }, intro('I can fix what it finds on your site.'), h('div', { class: 'offer-do' }, h('a', { class: 'button', href: owner.contact, target: '_blank', rel: 'noopener' }, `Contact ${owner.alias}`), work));
  const button = h('button', { type: 'button', class: 'button', onclick: async () => {
    track('developer', 'copied findings');
    try { await navigator.clipboard.writeText(brief(report, only)); said.textContent = 'Copied. Paste it into the message box on the contact page.'; } catch { said.textContent = 'We couldn’t copy the findings, so mention your website address in the message.'; }
    const tab = open(owner.contact, '_blank');
    if (tab) tab.opener = null; else location.assign(owner.contact);
  } }, 'Copy findings and contact me');
  return h('aside', { class: 'offer' }, intro(`I can help fix ${only ? 'this' : 'what it found'}.`),
    h('div', { class: 'offer-do' }, button, work));
}
