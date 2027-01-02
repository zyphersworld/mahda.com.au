// Serves this repo the way the live site does (gzip, "check every time", ETag and 304 on everything but web pages, a
// version stamp on the game page), and writes what it sent to a log.
// Extra addresses for the tests: POST /__test {"version":"2","slow":8000,"cut":true,"rate":500000} changes how the
// game page is sent ("rate" is bytes a second, like a phone hotspot; the log then says how much really went out).
import { createServer } from 'node:http';
import { createServer as createTls } from 'node:https';
import { createHash } from 'node:crypto';
import { appendFileSync, existsSync, readFileSync, statSync } from 'node:fs';
import { extname, join, resolve } from 'node:path';
import { gzipSync } from 'node:zlib';
const root = resolve(process.argv[2]);
const log = process.argv[3];
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };
let mode = {};
const packed = new Map();
function handle(req, res) {
  const url = new URL(req.url, 'http://x');
  if (url.pathname === '/__test') {
    let b = '';
    req.on('data', (d) => { b += d; }).on('end', () => { mode = JSON.parse(b || '{}'); res.end('ok'); });
    return;
  }
  let file = join(root, decodeURIComponent(url.pathname));
  if (!file.startsWith(root)) { res.writeHead(403).end(); return; }
  if (existsSync(file) && statSync(file).isDirectory()) {
    if (!url.pathname.endsWith('/')) { res.writeHead(307, { location: `${url.pathname}/${url.search}` }).end(); return; }
    file = join(file, 'index.html');
  }
  const note = (status, bytes) => appendFileSync(log, `${JSON.stringify({ path: url.pathname, status, bytes })}\n`);
  if (!existsSync(file)) { res.writeHead(404, { 'content-type': 'text/html' }).end('<!doctype html>Not found'); note(404, 0); return; }
  const game = url.pathname === '/s2/play/';
  const key = `${file}|${game ? mode.version || '' : ''}`;
  if (!packed.has(key)) {
    let body = readFileSync(file);
    if (game && mode.version) body = Buffer.from(body.toString('utf8').replace('<meta charset="utf-8">', `<meta charset="utf-8"><meta name="test-version" content="${mode.version}">`));
    packed.set(key, { etag: `"${createHash('md5').update(body).digest('hex')}"`, gz: gzipSync(body, { level: 6 }) });
  }
  const { etag, gz } = packed.get(key);
  const html = extname(file) === '.html';
  const head = { 'cache-control': 'public, max-age=0, must-revalidate', ...(html ? {} : { etag: `W/${etag}` }), ...(game ? { 'x-page-version': etag.slice(1, 17) } : {}), 'content-type': types[extname(file)] || 'application/octet-stream', vary: 'accept-encoding' };
  if (!html && [etag, `W/${etag}`].includes(req.headers['if-none-match'])) { res.writeHead(304, head).end(); note(304, 0); return; }
  res.writeHead(200, { ...head, 'content-encoding': 'gzip', 'content-length': gz.length });
  if (req.method === 'HEAD') { res.end(); note(200, 0); return; }
  if (game && mode.rate) {
    let at = 0;
    const tick = setInterval(() => { const next = gz.subarray(at, at + mode.rate / 20); at += next.length; res.write(next); if (at >= gz.length) { clearInterval(tick); res.end(); } }, 50);
    res.on('close', () => { clearInterval(tick); note(200, at); });
    return;
  }
  note(200, gz.length);
  if (game && mode.cut) { res.write(gz.subarray(0, gz.length >> 1), () => setTimeout(() => res.destroy(), 200)); return; }
  if (game && mode.slow) { res.write(gz.subarray(0, 1000)); setTimeout(() => res.end(gz.subarray(1000)), mode.slow); return; }
  res.end(gz);
}
createServer(handle).listen(8080, '127.0.0.1');
if (process.env.TLS_KEY) createTls({ key: readFileSync(process.env.TLS_KEY), cert: readFileSync(process.env.TLS_CERT) }, handle).listen(8443, '127.0.0.1');
