import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { resolveStatic, contentType } from '../server/static.js';

const ROOT = path.resolve('/srv/app');
const mounts = {
  '/': path.join(ROOT, 'client'),
  '/shared/': path.join(ROOT, 'shared'),
  '/vendor/three/': path.join(ROOT, 'node_modules/three/build'),
};

test('index is served for /', () => {
  assert.equal(resolveStatic(mounts, '/'), path.join(ROOT, 'client/index.html'));
});

test('mounted prefixes map to their directories', () => {
  assert.equal(resolveStatic(mounts, '/shared/map.js'), path.join(ROOT, 'shared/map.js'));
  assert.equal(resolveStatic(mounts, '/vendor/three/three.module.js'), path.join(ROOT, 'node_modules/three/build/three.module.js'));
  assert.equal(resolveStatic(mounts, '/js/main.js?v=2'), path.join(ROOT, 'client/js/main.js'));
});

test('path traversal is refused, including encoded forms', () => {
  for (const url of ['/../package.json', '/shared/../server/game.js', '/%2e%2e/package.json', '/shared/%2e%2e%2fserver/game.js', '/js/..%5c..%5cpackage.json']) {
    assert.equal(resolveStatic(mounts, url), null, url);
  }
});

test('null bytes and malformed encodings are refused', () => {
  assert.equal(resolveStatic(mounts, '/js/main.js%00.html'), null);
  assert.equal(resolveStatic(mounts, '/%E0%A4%A'), null);
});

test('content types', () => {
  assert.equal(contentType('a.js'), 'text/javascript; charset=utf-8');
  assert.equal(contentType('a.html'), 'text/html; charset=utf-8');
  assert.equal(contentType('a.css'), 'text/css; charset=utf-8');
  assert.equal(contentType('a.bin'), 'application/octet-stream');
});
