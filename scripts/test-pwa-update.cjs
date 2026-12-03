const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } = require('node:fs');
const { createServer } = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { chromium } = require(process.env.NONAME_PLAYWRIGHT || 'playwright');

const project = path.resolve(__dirname, '..');
const tempDir = mkdtempSync(path.join(os.tmpdir(), 'noname-update-'));
const nextRoot = path.join(tempDir, 'next');
const types = { '.html': 'text/html', '.js': 'application/javascript', '.css': 'text/css', '.webmanifest': 'application/manifest+json', '.png': 'image/png' };
const current = readFileSync(path.join(project, 'sw.js'), 'utf8').match(/^const RELEASE = '([^']+)'/m)[1];
const next = current + '-test';
let release = 'current';
const server = createServer((request, response) => {
  const url = new URL(request.url, 'http://localhost');
  if (process.env.NONAME_TEST_DEBUG) console.log(release, url.pathname + url.search);
  if (url.pathname === '/api/test') return response.end('live data');
  const filename = url.pathname === '/' ? '/index.html' : url.pathname;
  const root = release === 'current' || release === 'mixed' && filename === '/npr-engine.js' ? project : nextRoot;
  try {
    const body = readFileSync(path.join(root, filename));
    response.writeHead(200, { 'Content-Type': types[path.extname(filename)] || 'text/plain',
      'Content-Length': body.length, 'Connection': 'close', 'Cache-Control': 'no-store' }).end(body);
  } catch {
    response.writeHead(404).end();
  }
});

async function checkUpdate() {
  cpSync(project, nextRoot, { recursive: true, filter: source => path.basename(source) !== '.git' && path.basename(source) !== 'node_modules' });
  const engine = path.join(nextRoot, 'npr-engine.js');
  writeFileSync(engine, readFileSync(engine, 'utf8') + '\n// Different release fingerprint.\n');
  execFileSync(process.execPath, [path.join(nextRoot, 'scripts/release-pwa.cjs'), next]);
  await new Promise(resolve => server.listen(0, 'localhost', resolve));
  const host = 'http://localhost:' + server.address().port;
  const browser = await chromium.launch(process.env.NONAME_CHROMIUM ? { executablePath: process.env.NONAME_CHROMIUM, args: ['--no-sandbox'] } : {});
  try {
    const context = await browser.newContext();
    await context.route('https://*.supabase.co/**', route => route.fulfill({ json: [] }));
    const page = await context.newPage();
    const errors = [];
    if (process.env.NONAME_TEST_DEBUG) {
      page.on('console', message => console.log(message.text()));
      const cdp = await context.newCDPSession(page);
      await cdp.send('ServiceWorker.enable');
      cdp.on('ServiceWorker.workerErrorReported', error => console.log(error));
      cdp.on('ServiceWorker.workerVersionUpdated', event => console.log(event.versions.map(worker => worker.status)));
    }
    page.on('pageerror', error => errors.push(error.message));
    const shellVersion = () => page.locator('script[src*="npr-engine.js"]').getAttribute('src');
    const cacheNames = () => page.evaluate(() => caches.keys());
    await page.goto(host + '/?match=link');
    await page.waitForFunction(() => !!navigator.serviceWorker.controller);
    await page.evaluate(async () => {
      await caches.open('unrelated-app');
      await fetch('/api/test');
    });
    assert.equal(await page.evaluate(async () => !!await caches.match('/api/test')), false, 'API response stays out of Cache Storage');
    assert.match(await shellVersion(), new RegExp('v=' + current.replaceAll('.', '\\.') + '$'));

    release = 'mixed';
    const failState = await page.evaluate(async () => {
      const registration = await navigator.serviceWorker.ready;
      const finished = new Promise(resolve => registration.addEventListener('updatefound', () => {
        const worker = registration.installing;
        worker.addEventListener('statechange', () => {
          if (worker.state === 'redundant' || worker.state === 'installed') resolve(worker.state);
        });
      }, { once: true }));
      await registration.update();
      return finished;
    });
    assert.equal(failState, 'redundant', 'Reject a deploy with a mismatched engine hash');
    assert.equal(await page.locator('#pwaUpdateBtn').isVisible(), false);
    await page.reload();
    assert.ok((await shellVersion()).endsWith('?v=' + current));

    release = 'next';
    await page.evaluate(async () => (await navigator.serviceWorker.ready).update());
    await page.locator('#pwaUpdateBtn').waitFor({ state: 'visible', timeout: 12000 });
    assert.ok((await shellVersion()).endsWith('?v=' + current), 'Old shell stays coherent while the new version waits');
    await page.locator('#pwaUpdateBtn').click();
    await page.waitForFunction(version => document.querySelector('script[src*="npr-engine.js"]')?.src.endsWith('?v=' + version), next);
    assert.ok(await page.evaluate(() => !!window.NoNameNPR));
    const caches = await cacheNames();
    assert.ok(caches.includes('unrelated-app'));
    assert.equal(caches.filter(key => key.startsWith('noname-public-shell-')).length, 1);
    assert.ok(caches.some(key => key.startsWith('noname-public-shell-' + next + '-')));

    await context.setOffline(true);
    await page.reload({ waitUntil: 'domcontentloaded' });
    assert.ok(await page.evaluate(() => !!window.NoNameNPR), 'Offline shell keeps a working local engine');
    assert.equal(await page.evaluate(async () => !!await caches.match('/api/test')), false);
    assert.deepEqual(errors, []);
    console.log('PASS: inconsistent deployment rejection, update prompt and activation, cache isolation, and offline shell.');
  } finally {
    await browser.close();
  }
}

checkUpdate().catch(error => {
  console.error(error);
  process.exitCode = 1;
}).finally(() => {
  server.close();
  rmSync(tempDir, { recursive: true, force: true });
});
