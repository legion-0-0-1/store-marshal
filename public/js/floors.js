// Puts a report together: one page per floor, and the detail behind each finding.
import { h, siteLink } from './dom.js';
import { FLOORS, CHECKS, LEVELS, SOURCES } from './engine/checks.js';
import { byPriority } from './engine/audit.js';
import { badge } from './dial.js';
import { TONE, isProblem, overview, loading, vitals, visitors, weight, access, search, trust } from './figures.js';

const FIGURES = { overview, loading, vitals, visitors, weight, access, search, trust };
export const PAGES = [
  { id: 'overview', n: 0, name: 'Overview' },
  ...FLOORS,
  { id: 'plan', n: 8, name: 'Fix list', question: 'What should be fixed first?' },
];
export const SPEED_PAGES = ['overview', 'loading', 'vitals', 'weight'];
const checkOf = (r) => CHECKS.find((c) => c.id === r.id);
const floorOf = (r) => FLOORS.find((f) => f.id === r.area);
export const siteName = (report) => report.host.replace(/^www\./, '');
export const niceDate = (iso) => new Date(iso).toLocaleDateString('en', { day: 'numeric', month: 'long', year: 'numeric' });
export const level = (r) => badge(TONE[r.status], LEVELS[r.status]);

// Says plainly when a site held something back, so a short list isn't mistaken for a clean bill of health.
function gapNote({ refused: { pages, links } }) {
  const bits = [pages && `${pages} ${pages === 1 ? 'page' : 'pages'}`, links && `${links} ${links === 1 ? 'link' : 'links'}`].filter(Boolean);
  return bits.length ? `This report is incomplete: the site didn’t answer for ${bits.join(' and ')}. Wait a few minutes and check again.` : null;
}

function verdict(list, whole) {
  const bad = list.filter(isProblem), known = list.filter((r) => r.status !== 'unknown');
  if (list.some((r) => r.pending) && !whole) return known.length ? `${bad.length} of ${known.length} so far ${bad.length === 1 ? 'needs' : 'need'} attention.` : 'Still being measured.';
  if (!known.length) return 'Nothing on this floor could be measured.';
  if (!bad.length) return whole ? `All ${known.length} checks we could measure look good.` : `${known.length === 1 ? 'The one check' : `All ${known.length} checks`} measured here look${known.length === 1 ? 's' : ''} good.`;
  return `${bad.length} of ${known.length} checks ${bad.length === 1 ? 'needs' : 'need'} attention.`;
}

const finding = (r, { open, mode }, rank) => {
  const body = [rank ? h('span', { class: 'rank' }, String(rank)) : null, h('span', { class: 'finding-level' }, level(r)),
    h('span', { class: 'finding-text' }, h('strong', {}, isProblem(r) || r.status === 'unknown' ? r.headline : checkOf(r).name), r.source && h('span', { class: 'source' }, SOURCES[r.source]), rank ? h('small', {}, mode === 'dev' ? checkOf(r).dev : checkOf(r).owner[0]) : null),
    rank ? h('span', { class: `tag floor-${r.area}` }, floorOf(r).name) : h('span', { class: 'finding-value' }, r.value)];
  return h('li', {}, open && !r.pending ? h('button', { type: 'button', class: 'finding', onclick: () => open(r.id) }, body) : h('div', { class: 'finding' }, body));
};

function plan(report, ctx) {
  const bad = byPriority(report.results).filter(isProblem);
  if (!bad.length) return [h('div', { class: 'blank' }, h('h2', {}, 'Nothing to fix'), h('p', {}, 'Every check we could measure looks good.'))];
  return [h('ol', { class: 'findings ranked' }, bad.map((r, i) => finding(r, ctx, i + 1)))];
}

// ctx: mode 'owner' | 'dev', device 'mobile' | 'desktop', and for the live page: open(id), goto(id), extra(id).
export function floorPage(report, id, ctx) {
  const page = PAGES.find((p) => p.id === id);
  const list = id === 'overview' || id === 'plan' ? report.results : report.results.filter((r) => r.area === id);
  const first = byPriority(list).find(isProblem), note = id === 'overview' && gapNote(report);
  const wall = h('div', { class: 'wall' },
    h('span', { class: 'numeral', 'aria-hidden': 'true' }, String(page.n)),
    h('div', { class: 'wall-text' },
      h('h1', { tabindex: '-1', class: id === 'overview' && 'fit', vars: { '--letters': siteName(report).length } }, id === 'overview' ? siteName(report) : page.name),
      h('p', { class: 'wall-question' }, id === 'overview' ? `${report.example ? 'Example report for a made-up business. ' : report.pending?.length ? 'First results, speed still to come. ' : ''}Checked on ${niceDate(report.checkedAt)}` : page.question),
      h('p', { class: 'wall-verdict' }, verdict(list, id === 'overview' || id === 'plan')),
      id !== 'plan' && first && h('p', { class: 'wall-first' }, id === 'overview' ? `Start with this: ${first.headline}` : first.headline),
      note && h('p', { class: 'wall-note' }, note)),
    ctx.controls?.(id));
  const body = id === 'plan' ? plan(report, ctx) : FIGURES[id](report, ctx);
  const findings = id !== 'overview' && id !== 'plan' && h('section', { class: 'fig' }, h('h2', {}, 'Findings'),
    ctx.device === 'desktop' && SPEED_PAGES.includes(id) && h('p', { class: 'quiet-note' }, 'These ratings use the phone test.'),
    h('ul', { class: 'findings' }, byPriority(list).map((r) => finding(r, ctx))));
  return h('section', { class: `floor floor-${id} sweep`, 'aria-label': page.name }, wall, h('div', { class: 'stage' }, h('div', { class: 'stage-in' }, ctx.extra?.(id), body, findings)));
}

export function detail(report, id, mode, { limit = 40 } = {}) {
  const r = report.results.find((x) => x.id === id), c = checkOf(r), items = r.items ?? [], fix = isProblem(r);
  return h('article', { class: 'detail' },
    h('p', { class: 'detail-top' }, h('span', { class: `tag floor-${r.area}` }, floorOf(r).name), level(r), r.source && h('span', { class: 'source' }, SOURCES[r.source])),
    h('h2', { class: 'detail-title' }, r.headline),
    h('p', {}, c.why),
    fix && (mode === 'dev'
      ? [h('h3', {}, 'How to fix it'), h('p', {}, c.dev), c.code && h('pre', {}, h('code', {}, c.code))]
      : [h('h3', {}, 'What to do'), h('ol', {}, c.owner.map((s) => h('li', {}, s)))]),
    items.length > 0 && [h('h3', {}, fix ? `Where (${items.length.toLocaleString('en')})` : 'What we found'), h('ul', { class: 'where' }, items.slice(0, limit).map((i) => {
      const href = siteLink(report.host, i);
      return h('li', {}, href ? h('a', { href, target: '_blank', rel: 'noopener' }, i.label) : h('span', {}, i.label), i.note && h('small', {}, i.note), mode === 'dev' && i.code && h('code', {}, i.code));
    })), items.length > limit && h('p', { class: 'quiet-note' }, `And ${(items.length - limit).toLocaleString('en')} more in the spreadsheet download.`)],
    h('h3', {}, 'How this was judged'), h('p', { class: 'quiet-note' }, c.rule), r.evidence && h('p', { class: 'quiet-note' }, r.evidence));
}

// What Lighthouse flagged itself, for developers who want the raw list.
export function flagged(speed) {
  if (!speed?.flagged.length) return null;
  const groups = Object.groupBy(speed.flagged, (f) => f.category);
  return h('details', { class: 'flagged' }, h('summary', {}, `All ${speed.flagged.length} audits Lighthouse flagged`), Object.entries(groups).map(([name, list]) => [h('h3', {}, name), h('ul', { class: 'plain' }, list.map((f) => h('li', {}, f.title.replaceAll('`', ''), f.detail && h('small', {}, f.detail))))]));
}
