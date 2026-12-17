// Small HTML reader that behaves the same in the browser, Node and Workers.
// It reads tags and attributes only. It never executes or renders a site's markup.

const NAMED = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ndash: '–', mdash: '—', rsquo: '’', lsquo: '‘', hellip: '…' };

export function decode(text = '') {
  return text.replace(/&(#x[\da-f]+|#\d+|[a-z]+);/gi, (whole, code) => {
    if (code[0] !== '#') return NAMED[code.toLowerCase()] ?? whole;
    const n = /^#x/i.test(code) ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
    return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : whole;
  });
}

export const textOf = (html = '') =>
  decode(html.replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, ' ').replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim();

export const wordCount = (html) => {
  const text = textOf(html);
  if (!text) return 0;
  // Chinese, Japanese and similar text has no spaces between words.
  const cjk = (text.match(/[぀-ヿ㐀-鿿]/g) || []).length;
  return cjk > text.length / 3 ? Math.ceil(cjk / 2) : text.split(' ').length;
};

function attributes(source) {
  const out = {};
  for (const m of source.matchAll(/([^\s"'<>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g)) {
    const key = m[1].toLowerCase();
    if (!(key in out)) out[key] = decode(m[2] ?? m[3] ?? m[4] ?? '');
  }
  return out;
}

const tags = (html, name) =>
  [...html.matchAll(new RegExp(`<${name}(?=[\\s/>])((?:"[^"]*"|'[^']*'|[^'">])*)>`, 'gi'))].map((m) => attributes(m[1]));

function jsonLdTypes(html) {
  const types = new Set();
  const visit = (node) => {
    if (Array.isArray(node)) return node.forEach(visit);
    if (!node || typeof node !== 'object') return;
    [].concat(node['@type'] ?? []).forEach((t) => types.add(String(t)));
    Object.values(node).forEach(visit);
  };
  for (const m of html.matchAll(/<script\b[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) {
    // A block that can't be parsed is the same as a missing one to a search engine.
    try { visit(JSON.parse(m[1])); } catch { /* ignore */ }
  }
  return types;
}

export function absolute(href, base) {
  try { return new URL(href, base).href; } catch { return null; }
}

// Some addresses open an empty page that sends the browser somewhere else. Returns where to, if so.
export function handOff(html, url) {
  const source = html.replace(/<!--[\s\S]*?-->|<noscript\b[\s\S]*?<\/noscript>/gi, '');
  if (/<a\s/i.test(source) || wordCount(source) > 30) return null;
  const refresh = tags(source, 'meta').find((m) => m['http-equiv']?.toLowerCase() === 'refresh')?.content?.match(/url\s*=\s*['"]?([^'"]+)/i)?.[1];
  const script = source.match(/location(?:\.href)?\s*=\s*["']([^"']+)["']|location\.(?:replace|assign)\(\s*["']([^"']+)["']/);
  const form = /onload=["'][^"']*\.submit\(/i.test(source) && tags(source, 'form')[0]?.action;
  const to = absolute(refresh ?? script?.[1] ?? script?.[2] ?? (form ? new URL('/', absolute(form, url) ?? url).href : ''), url);
  return to && /^https?:/.test(to) && to !== url ? to : null;
}

export function parsePage(html, url) {
  const source = html.replace(/<!--[\s\S]*?-->/g, '');
  const scripts = tags(source, 'script').filter((s) => s.src).map((s) => absolute(s.src, url)).filter(Boolean);
  const schema = jsonLdTypes(source);
  for (const m of source.matchAll(/itemtype=["']https?:\/\/schema\.org\/(\w+)/gi)) schema.add(m[1]);

  const markup = source
    .replace(/<(script|style|noscript|template)\b[\s\S]*?<\/\1>/gi, '')
    .replace(/<svg\b[\s\S]*?<\/svg>/gi, '');
  const meta = tags(markup, 'meta');
  const named = (n) => meta.find((m) => (m.name ?? m.property)?.toLowerCase() === n)?.content?.trim() ?? '';
  // Files the page asks for over plain http. Links to other pages don't count.
  const asked = [...scripts, ...tags(markup, 'img').map((i) => i.src), ...tags(markup, 'iframe').map((i) => i.src), ...tags(markup, 'link').filter((l) => /stylesheet/i.test(l.rel)).map((l) => l.href)];

  return {
    url,
    title: textOf(markup.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1]),
    description: named('description'),
    robots: named('robots').toLowerCase(),
    lang: tags(source, 'html')[0]?.lang?.trim() ?? '',
    viewport: named('viewport'),
    share: { title: named('og:title') || named('twitter:title'), image: named('og:image') || named('og:image:url') || named('twitter:image') },
    insecure: [...new Set(asked.filter((u) => /^http:\/\//i.test(u)))],
    // An almost empty page with scripts is one that gets built in the browser.
    shell: scripts.length > 0 && !/<h1[\s>]/i.test(markup) && (markup.match(/<a\s/gi) ?? []).length < 4 && wordCount(markup.replace(/[\s\S]*?<\/head>/i, '')) < 30,
    h1: (markup.match(/<h1[\s>]/gi) || []).length,
    images: tags(markup, 'img').map((i) => ({
      src: i.src || i['data-src'] || i.srcset?.split(/[\s,]/)[0] || '',
      alt: i.alt,
      hidden: i['aria-hidden'] === 'true' || i.role === 'presentation',
    })),
    links: [...markup.matchAll(/<a(?=[\s>])((?:"[^"]*"|'[^']*'|[^'">])*)>([\s\S]*?)<\/a>/gi)].map((m) => {
      const a = attributes(m[1]);
      return { href: a.href ?? '', text: textOf(m[2]) || a['aria-label'] || a.title || '' };
    }),
    scripts,
    schema: [...schema],
  };
}

export const fileName = (src = '') =>
  src.split(/[?#]/)[0].split('/').pop()
    .toLowerCase();
