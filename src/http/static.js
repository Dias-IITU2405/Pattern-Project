'use strict';
// Раздача статических файлов (public/ и uploads/) с защитой от выхода за пределы папки.
const fs = require('node:fs');
const path = require('node:path');

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png',
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.ico': 'image/x-icon',
};

function serveStatic(req, res, url, { publicDir, uploadsDir }) {
  let rel;
  try { rel = decodeURIComponent(url.pathname); } catch { res.writeHead(400); return res.end(); }
  let base = publicDir;
  if (rel.startsWith('/uploads/')) { base = uploadsDir; rel = rel.slice('/uploads'.length); }
  if (rel === '/' || rel === '') rel = '/index.html';
  const file = path.normalize(path.join(base, rel));
  if (!file.startsWith(base + path.sep)) { res.writeHead(403); return res.end('Forbidden'); }
  fs.stat(file, (err, st) => {
    if (err || !st.isFile()) {
      if (base === publicDir && !path.extname(rel)) { // SPA: любой «путь без расширения» → index.html
        res.writeHead(200, { 'Content-Type': MIME['.html'] });
        return fs.createReadStream(path.join(publicDir, 'index.html')).pipe(res);
      }
      res.writeHead(404); return res.end('Not found');
    }
    res.writeHead(200, {
      'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream',
      'Content-Length': st.size,
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': base === uploadsDir ? 'public, max-age=86400' : 'no-cache',
    });
    fs.createReadStream(file).pipe(res);
  });
}

module.exports = { serveStatic };
