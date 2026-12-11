import path from 'node:path';
import fs from 'node:fs';
import { pipeline } from 'node:stream';

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
};

export const contentType = (file) => TYPES[path.extname(file).toLowerCase()] ?? 'application/octet-stream';

/**
 * Maps a request URL to a file inside one of the mounted directories.
 * Returns null for anything that could escape its mount (traversal, null bytes, bad encoding).
 * mounts: { '/prefix/': absoluteDir } — the longest matching prefix wins; '/' is the fallback.
 */
export function resolveStatic(mounts, url) {
  let pathname;
  try {
    pathname = decodeURIComponent(url.split('?')[0].split('#')[0]);
  } catch {
    return null;
  }
  if (pathname.includes('\0') || pathname.includes('\\')) return null;
  if (pathname === '/') pathname = '/index.html';

  const prefix = Object.keys(mounts)
    .filter((p) => pathname.startsWith(p))
    .sort((a, b) => b.length - a.length)[0];
  if (!prefix) return null;

  const root = path.resolve(mounts[prefix]);
  const target = path.resolve(root, '.' + path.posix.normalize('/' + pathname.slice(prefix.length)));
  const rel = path.relative(root, target);
  if (rel.startsWith('..') || path.isAbsolute(rel) || pathname.split('/').includes('..')) return null;
  return target;
}

export function serveStatic(mounts, req, res) {
  const file = resolveStatic(mounts, req.url);
  if (!file) return notFound(res);
  fs.stat(file, (err, stat) => {
    if (err || !stat.isFile()) return notFound(res);
    res.writeHead(200, {
      'Content-Type': contentType(file),
      'Content-Length': stat.size,
      'Cache-Control': 'no-cache',
      'X-Content-Type-Options': 'nosniff',
    });
    if (req.method === 'HEAD') return res.end();
    // pipeline destroys the response on read errors (EACCES, file removed after stat) instead of
    // emitting an unhandled 'error' that would crash the server.
    pipeline(fs.createReadStream(file), res, (pipeErr) => {
      if (pipeErr) res.destroy();
    });
  });
}

function notFound(res) {
  res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
  res.end('Not found');
}
