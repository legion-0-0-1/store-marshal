// Small HTML reader that behaves the same in the browser, Node and Workers.
// It reads tags and attributes only. It never executes or renders store markup.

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

export function parsePage(html, url) {
  const source = html.replace(/<!--[\s\S]*?-->/g, '');
  const scripts = tags(source, 'script').filter((s) => s.src).map((s) => absolute(s.src, url)).filter(Boolean);
  const schema = jsonLdTypes(source);
  if (/itemtype=["']https?:\/\/schema\.org\/Product["']/i.test(source)) schema.add('Product');

  const markup = source
    .replace(/<(script|style|noscript|template)\b[\s\S]*?<\/\1>/gi, '')
    .replace(/<svg\b[\s\S]*?<\/svg>/gi, '');
  const meta = tags(markup, 'meta');
  const named = (n) => meta.find((m) => m.name?.toLowerCase() === n)?.content?.trim() ?? '';

  return {
    url,
    title: textOf(markup.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1]),
    description: named('description'),
    robots: named('robots').toLowerCase(),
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

// Shopify adds sizes to image names, so "mug_600x.jpg" and "mug.jpg" are the same photo.
export const fileName = (src = '') =>
  src.split(/[?#]/)[0].split('/').pop()
    .replace(/_(?:\d+x\d*|x\d+|pico|icon|thumb|small|compact|medium|large|grande|master)(?=\.)/i, '')
    .toLowerCase();
