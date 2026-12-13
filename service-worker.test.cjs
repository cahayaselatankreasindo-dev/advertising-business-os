'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const source = fs.readFileSync('sw.js', 'utf8');
assert.ok(source.includes('csk-business-os-v3.2.17'), 'cache version must change with this release');
assert.ok(source.includes('if (url.origin !== self.location.origin) return;'),
  'cross-origin requests must bypass the service worker cache handler');
assert.ok(source.includes('if (resp.ok) caches.open(CACHE_NAME)'),
  'only successful HTML responses may refresh the shell cache');
assert.ok(source.includes("'./sync-safe.js'"), 'Safe Sync engine must be cached for offline app loading');
assert.ok(source.includes("'./supplier-master.js'"), 'Supplier Master UI must be cached');
assert.ok(source.includes("'./project-cost-ledger-ui.js'"), 'Project Cost Ledger UI must be cached');
assert.ok(source.includes('return cached || fetch(event.request);'),
  'static assets must use their own network request without HTML fallback');
assert.ok(!source.includes("fetch(event.request).catch(() => caches.match('./index.html'))"),
  'non-HTML requests must never receive the app shell as a fallback');

const listeners = Object.create(null);
const offlineShell = { name: 'cached-app-shell' };
let cachePuts = 0;
const caches = {
  open: async () => ({
    addAll: async () => {},
    put: async () => { cachePuts++; }
  }),
  keys: async () => [],
  delete: async () => true,
  match: async request => request === './index.html' ? offlineShell : null
};
const self = {
  location: { origin: 'https://csk.example.test' },
  addEventListener: (name, handler) => { listeners[name] = handler; },
  skipWaiting: () => {},
  clients: { claim: () => {} }
};
let fetchImpl = async () => { throw new Error('offline'); };
const context = {
  self,
  caches,
  URL,
  Promise,
  fetch: request => fetchImpl(request)
};
vm.runInNewContext(source, context);

function dispatch(request) {
  let called = false;
  let promise;
  listeners.fetch({
    request,
    respondWith(value) {
      called = true;
      promise = Promise.resolve(value);
    }
  });
  return { called, promise };
}

async function run() {
  const api = dispatch({
    method: 'GET',
    url: 'https://script.google.com/macros/s/example/exec',
    mode: 'cors',
    headers: { get: () => 'application/json' }
  });
  assert.equal(api.called, false, 'cross-origin Apps Script GET must bypass respondWith and cache');

  const post = dispatch({
    method: 'POST',
    url: 'https://csk.example.test/api',
    mode: 'cors',
    headers: { get: () => 'application/json' }
  });
  assert.equal(post.called, false, 'POST API writes must bypass the GET cache handler');

  const staticRequest = dispatch({
    method: 'GET',
    url: 'https://csk.example.test/assets/app.js',
    mode: 'cors',
    headers: { get: () => 'application/javascript' }
  });
  assert.equal(staticRequest.called, true);
  await assert.rejects(staticRequest.promise, /offline/,
    'failed static requests must not be replaced by index.html');

  const navigation = dispatch({
    method: 'GET',
    url: 'https://csk.example.test/',
    mode: 'navigate',
    headers: { get: () => 'text/html' }
  });
  assert.equal(navigation.called, true);
  assert.equal(await navigation.promise, offlineShell,
    'offline document navigation may fall back to the cached app shell');

  const failedHtml = { ok: false, clone() { return {}; } };
  fetchImpl = async () => failedHtml;
  const failedNavigation = dispatch({
    method: 'GET',
    url: 'https://csk.example.test/index.html',
    mode: 'navigate',
    headers: { get: () => 'text/html' }
  });
  assert.equal(await failedNavigation.promise, failedHtml);
  assert.equal(cachePuts, 0, 'HTTP error responses must not replace the cached app shell');

  const successfulHtml = { ok: true, clone() { return {}; } };
  fetchImpl = async () => successfulHtml;
  const successfulNavigation = dispatch({
    method: 'GET',
    url: 'https://csk.example.test/index.html',
    mode: 'navigate',
    headers: { get: () => 'text/html' }
  });
  assert.equal(await successfulNavigation.promise, successfulHtml);
  await Promise.resolve();
  await Promise.resolve();
  assert.equal(cachePuts, 1, 'successful HTML responses should refresh the shell cache');

  process.stdout.write('Service Worker cache routing and offline fallback tests passed.\n');
}

run().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
