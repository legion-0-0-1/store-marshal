// Runs Store Marshal on your own computer: npm run dev
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { lookup } from 'node:dns/promises';
import { BlockList, isIPv6 } from 'node:net';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Readable } from 'node:stream';
import { createApi } from './src/api.js';
import { lighthouse } from './src/lighthouse.js';
import { memoryStore } from './src/stats.js';

const PUBLIC = fileURLToPath(new URL('./public', import.meta.url));
const PORT = Number(process.env.PORT) || 4600;
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.txt': 'text/plain; charset=utf-8' };

// Refuse addresses that point back into this computer or its network.
const reserved = new BlockList();
for (const [net, bits] of [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['224.0.0.0', 3]]) reserved.addSubnet(net, bits, 'ipv4');
for (const [net, bits] of [['::', 127], ['fc00::', 7], ['fe80::', 10], ['ff00::', 8]]) reserved.addSubnet(net, bits, 'ipv6');

async function checkHost(host) {
  for (const { address } of await lookup(host, { all: true })) {
    if (reserved.check(address, isIPv6(address) ? 'ipv6' : 'ipv4')) throw new Error('Private address');
  }
}

// Counts are kept in memory here. Open /stats with the key "local", or STATS_KEY if .env has one.
const counts = memoryStore();
const api = createApi({ fetch, checkHost, psiKey: process.env.PSI_KEY, lighthouse, record: counts.record, stats: { key: process.env.STATS_KEY || 'local', query: counts.query } });

const readBody = (req) => new Promise((done, fail) => {
  let text = '';
  req.setEncoding('utf8');
  req.on('data', (part) => { text += part; if (text.length > 4000) req.destroy(); });
  req.on('end', () => done(text));
  req.on('error', fail);
});

async function serveFile(pathname, res) {
  let path = decodeURIComponent(pathname);
  if (path.endsWith('/')) path += 'index.html';
  else if (!extname(path)) path += '.html';
  const file = normalize(join(PUBLIC, path));
  if (!file.startsWith(PUBLIC + sep)) { res.writeHead(404).end(); return; }
  try {
    const body = await readFile(file);
    res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream', 'cache-control': 'no-cache', 'x-content-type-options': 'nosniff' }).end(body);
  } catch {
    res.writeHead(404, { 'content-type': TYPES['.html'] }).end(await readFile(join(PUBLIC, '404.html')));
  }
}

createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://localhost:${PORT}`);
    if (!url.pathname.startsWith('/api/')) return await serveFile(url.pathname, res);
    const gone = new AbortController();
    res.on('close', () => gone.abort());
    const body = req.method === 'POST' ? await readBody(req) : undefined;
    const out = await api(new Request(url, { method: req.method, body, signal: gone.signal, headers: { 'sec-fetch-site': req.headers['sec-fetch-site'] ?? '', authorization: req.headers.authorization ?? '' } }));
    res.writeHead(out.status, Object.fromEntries(out.headers));
    if (!out.body) return res.end();
    Readable.fromWeb(out.body).on('error', () => res.destroy()).pipe(res);
  } catch {
    if (!res.headersSent) res.writeHead(400);
    res.end();
  }
}).listen(PORT, '127.0.0.1', () => {
  console.log(`Store Marshal is running at http://localhost:${PORT}`);
  if (!process.env.PSI_KEY) console.log('No PSI_KEY in .env: speed is measured on this computer, without data from real visitors.');
});
