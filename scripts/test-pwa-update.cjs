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

function offerInstallation() {
  const event = new Event('beforeinstallprompt', { cancelable: true });
  event.prompt = async () => {
    window.installPromptCalls = (window.installPromptCalls ?? 0) + 1;
    window.installPromptHadUserActivation = navigator.userActivation.isActive;
  };
  event.userChoice = Promise.resolve({ outcome: 'accepted' });
  return !window.dispatchEvent(event);
}

async function checkUpdate() {
  cpSync(project, nextRoot, { recursive: true, filter: source => path.basename(source) !== '.git' && path.basename(source) !== 'node_modules' });
  const engine = path.join(nextRoot, 'npr-engine.js');
  writeFileSync(engine, readFileSync(engine, 'utf8') + '\n// Different release fingerprint.\n');
  execFileSync(process.execPath, [path.join(nextRoot, 'scripts/release-pwa.cjs'), next]);
  await new Promise(resolve => server.listen(0, 'localhost', resolve));
  const host = 'http://localhost:' + server.address().port;
  const browser = await chromium.launch(process.env.NONAME_CHROMIUM ? { executablePath: process.env.NONAME_CHROMIUM, args: ['--no-sandbox'] } : {});
  try {
    const context = await browser.newContext({
      viewport:{width:390,height:844},isMobile:true,hasTouch:true,
      userAgent:'Mozilla/5.0 (Linux; Android 15; SM-S931B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/28.0 Chrome/136.0 Mobile Safari/537.36',
    });
    await context.addInitScript(()=>{
      Object.defineProperty(navigator,'install',{configurable:true,value:undefined});
      window.addEventListener('beforeinstallprompt',event=>{
        if(event.isTrusted){event.preventDefault();event.stopImmediatePropagation();}
      },true);
    });
    await context.route('https://*.supabase.co/**', route => route.fulfill({ json: [] }));

    const earlyPage = await context.newPage();
    let resumeScript;
    const parserBlocked = new Promise(resolve => { resumeScript = resolve; });
    await earlyPage.route('**/npr-ui.js?*', async route => {
      await parserBlocked;
      await route.continue();
    });
    try {
      await earlyPage.goto(host, { waitUntil: 'commit' });
      await earlyPage.waitForFunction(() => document.querySelector('script[src*="npr-ui.js"]'));
      assert.equal(await earlyPage.evaluate(() => document.readyState), 'loading');
      assert.equal(await earlyPage.evaluate(offerInstallation), true, 'Keep a browser prompt delivered before DOMContentLoaded');
    } finally {
      resumeScript();
    }
    const earlyInstall = earlyPage.locator('header [data-pwa-install]');
    await earlyInstall.click();
    await earlyInstall.waitFor({ state: 'hidden' });
    assert.equal(await earlyPage.evaluate(() => window.installPromptCalls), 1);
    assert.equal(await earlyPage.evaluate(() => window.installPromptHadUserActivation), true);
    assert.equal(await earlyPage.getByRole('dialog').count(), 0);
    await earlyPage.waitForFunction(() => !!navigator.serviceWorker.controller);
    await earlyPage.close();

    // Run after the uncached parser test so a warm service worker cannot bypass its route.
    const smart=await context.newPage();
    await smart.setViewportSize({width:320,height:740});
    await smart.goto(host);
    await smart.evaluate(()=>{
      window.calls=[];
      Object.defineProperty(navigator,'install',{value:async function(...args){
        window.calls.push([navigator.userActivation.isActive,this===navigator,args.length]);
        if(window.calls.length===1)throw new DOMException('Cancelled','AbortError');
        if(window.calls.length===2)throw new DOMException('Unavailable','NotSupportedError');
        return {};
      }});
    });
    const direct=smart.locator('header [data-pwa-install]');
    await direct.click();
    assert.equal(await smart.locator('dialog[open]').count(),0);
    assert.equal(await direct.isEnabled(),true);
    await direct.click();
    const tip=smart.locator('dialog.install-help');
    await tip.waitFor();
    assert.match(await tip.innerText(),/Samsung Internet.*Главный экран/);
    assert.ok((await tip.boundingBox()).height<200);
    assert.ok(await tip.evaluate(el=>el.scrollWidth===el.clientWidth));
    if(process.env.INSTALL_SCREEN)await tip.screenshot({path:process.env.INSTALL_SCREEN});
    await tip.getByRole('button',{name:'Закрыть'}).click();
    await smart.locator('[data-tab=more]').click();
    await smart.locator('#pwaInstallBtn').click();
    await smart.locator('#pwaInstallBtn').waitFor({state:'hidden'});
    assert.deepEqual(await smart.evaluate(()=>window.calls),Array(3).fill([true,true,0]));
    assert.equal(await smart.locator('[data-pwa-install]:not(.hidden)').count(),0);
    await smart.close();
    console.log('PASS navigator.install simulation, cancellation, unavailable API, More and compact Samsung help');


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
    const topInstall = page.locator('header [data-pwa-install]');
    await topInstall.waitFor({state:'visible'});
    await topInstall.click();
    const help = page.getByRole('dialog',{name:'Установка NoName'});
    assert.match(await help.innerText(),/Samsung Internet.*Главный экран/);
    await help.getByRole('button',{name:'Закрыть'}).click();

    await page.locator('[data-tab=more]').click();
    await page.locator('#pwaInstallBtn').waitFor({state:'visible'});
    await page.locator('#pwaInstallBtn').click();
    await help.waitFor({state:'visible'});
    const nativeInstall = help.getByRole('button',{name:'Установить приложение'});
    assert.equal(await nativeInstall.isVisible(),false);
    assert.equal(await page.evaluate(offerInstallation),true);
    assert.equal(await page.evaluate(()=>window.installPromptCalls),undefined,'Wait for a new click inside the dialog');
    await nativeInstall.click();
    await topInstall.waitFor({state:'hidden'});
    assert.equal(await page.evaluate(()=>window.installPromptCalls),1);
    assert.equal(await page.evaluate(()=>window.installPromptHadUserActivation),true);
    await help.waitFor({state:'hidden'});
    assert.equal(await page.locator('#pwaInstallBtn').isVisible(),false);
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
    await page.locator('#pwaMoreCheck').click();
    await page.getByText('Обновление подготовлено. Нажми «Обновить приложение».',{exact:true}).waitFor();
    await page.locator('#pwaMoreApply').click();
    await page.waitForFunction(version => window.NoNameNPR &&
      document.querySelector('script[src*="npr-engine.js"]')?.src.endsWith('?v=' + version), next);
    const caches = await cacheNames();
    assert.ok(caches.includes('unrelated-app'));
    assert.equal(caches.filter(key => key.startsWith('noname-public-shell-')).length, 1);
    assert.ok(caches.some(key => key.startsWith('noname-public-shell-' + next + '-')));

    await context.setOffline(true);
    await page.reload({ waitUntil: 'domcontentloaded' });
    assert.ok(await page.evaluate(() => !!window.NoNameNPR), 'Offline shell keeps a working local engine');
    assert.equal(await page.evaluate(async () => !!await caches.match('/api/test')), false);
    assert.deepEqual(errors, []);
    console.log('PASS: early install prompt, Samsung help with late install prompt, update activation, and offline shell.');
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
