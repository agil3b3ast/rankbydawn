#!/usr/bin/env node
// Local test deploy: serves dist/ exactly as GitHub Pages would (under /<repo>/),
// with gzip and caching, and prints the URLs to open from this Mac or from a phone
// on the same Wi-Fi. Zero dependencies.
//
//   npm run deploy:local            # build + serve on port 8080
//   PORT=9000 node scripts/serve.js # serve an existing dist/
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const root = path.resolve(process.env.DIST_DIR || path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'dist'));
const port = Number(process.env.PORT || 8080);
const host = process.env.HOST || '0.0.0.0';
const prefix = `/${(process.env.BASE_PATH || 'therankofus').replace(/^\/|\/$/g, '')}/`;

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon',
  '.webp': 'image/webp', '.jpg': 'image/jpeg', '.txt': 'text/plain; charset=utf-8', '.webmanifest': 'application/manifest+json'
};
const COMPRESSIBLE = /\.(html|js|css|json|svg|txt|webmanifest)$/;

if (!fs.existsSync(path.join(root, 'index.html'))) {
  console.error(`No build found in ${root}. Run "npm run build" first.`);
  process.exit(1);
}

const gzCache = new Map(); // path -> { mtime, buf }
function gzipped(file, stat) {
  const hit = gzCache.get(file);
  if (hit && hit.mtime === stat.mtimeMs) return hit.buf;
  const buf = zlib.gzipSync(fs.readFileSync(file), { level: 6 });
  if (gzCache.size > 2000) gzCache.clear();
  gzCache.set(file, { mtime: stat.mtimeMs, buf });
  return buf;
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  if (url.pathname === '/' || url.pathname === prefix.slice(0, -1)) {
    res.writeHead(302, { location: prefix });
    return res.end();
  }
  if (!url.pathname.startsWith(prefix)) {
    res.writeHead(404, { 'content-type': 'text/plain' });
    return res.end(`Not found. The site lives at ${prefix}`);
  }
  let rel = decodeURIComponent(url.pathname.slice(prefix.length)) || 'index.html';
  if (rel.endsWith('/')) rel += 'index.html';
  const file = path.resolve(root, rel);
  if (!file.startsWith(root + path.sep)) {
    res.writeHead(403);
    return res.end();
  }
  fs.stat(file, (err, stat) => {
    if (err || !stat.isFile()) {
      res.writeHead(404, { 'content-type': 'text/plain' });
      return res.end('Not found');
    }
    const ext = path.extname(file);
    const headers = {
      'content-type': TYPES[ext] || 'application/octet-stream',
      // hashed assets are immutable; data and html must revalidate like on Pages
      'cache-control': rel.startsWith('assets/') ? 'public, max-age=31536000, immutable' : 'no-cache',
      'last-modified': stat.mtime.toUTCString()
    };
    if (req.headers['if-modified-since'] && new Date(req.headers['if-modified-since']) >= new Date(stat.mtime.toUTCString())) {
      res.writeHead(304, headers);
      return res.end();
    }
    if (COMPRESSIBLE.test(ext) && /\bgzip\b/.test(req.headers['accept-encoding'] || '')) {
      const body = gzipped(file, stat);
      res.writeHead(200, { ...headers, 'content-encoding': 'gzip', 'content-length': body.length, vary: 'accept-encoding' });
      return res.end(req.method === 'HEAD' ? undefined : body);
    }
    res.writeHead(200, { ...headers, 'content-length': stat.size });
    if (req.method === 'HEAD') return res.end();
    fs.createReadStream(file).pipe(res);
  });
});

server.listen(port, host, () => {
  const lan = Object.values(os.networkInterfaces())
    .flat()
    .filter((i) => i && i.family === 'IPv4' && !i.internal)
    .map((i) => `http://${i.address}:${port}${prefix}`);
  console.log(`GameHub local deploy serving ${root}`);
  console.log(`  This Mac:        http://localhost:${port}${prefix}`);
  for (const u of lan) console.log(`  Phone / LAN:     ${u}`);
  console.log('Press Ctrl+C to stop.');
});
