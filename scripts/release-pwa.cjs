const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { readFileSync, writeFileSync } = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');
const read = file => readFileSync(path.join(root, file));
const write = (file, data) => writeFileSync(path.join(root, file), data);
const worker = read('sw.js').toString();
const current = worker.match(/^const RELEASE = '([^']+)';$/m)?.[1];
const check = process.argv[2] === '--check';
const rebuild = process.argv[3] === '--rebuild';
const version = check ? current : process.argv[2];
assert.match(version ?? '', /^\d+\.\d+\.\d+(?:[.-][\da-z]+)*$/, 'Supply a release version or --check');
const names = ['hall.js','award.css','award.js','award-web.js','npr-engine.js', 'npr-ui.js', 'archive.js', 'npr.css', 'home-ui.js', 'premium-ui.js', 'highlights-ui.js', 'highlights.css', 'club-account.js',
  'club-account.css', 'club-web-push.js', 'pwa-install.js', 'mobile.css', 'network.js','personal-center.js', 'personal-center.css', 'releases.json'];
const iconNames = ['icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-512-maskable.png',
  'icons/apple-touch-icon.png', 'icons/favicon.png'];
const assetReferences = ['manifest.webmanifest', ...iconNames];
// 3.9.0 vote-entry hotfix: old controlling workers must not serve old vote UI at the new shell's URLs.
const assetVersion = name => version === '3.9.0' && ['award.js','award-web.js','award.css'].includes(name) ? version + '&r=vote-entry-1' : version;
const assetPaths = new RegExp('"\\./(' + assetReferences.map(name => name.replaceAll('.', '\\.')).join('|') + ')(?:\\?v=[^"]+)?"', 'g');
const versionAssets = data => data.replace(assetPaths, (_match, name) => '"./' + name + '?v=' + version + '"');
const manifest = read('manifest.webmanifest').toString();
const nextManifest = versionAssets(manifest);
const html = read('index.html').toString();
const references = new RegExp('(href|src)="\\./(' + names.map(name=>name.replaceAll('.','\\.')).join('|') + ')(?:\\?v=[^"]+)?"(?: integrity="[^"]+")?','g');
const inlineHashes=[...html.matchAll(/<script>([\s\S]*?)<\/script>/g)]
  .map(match=>"'sha256-"+createHash('sha256').update(match[1]).digest('base64')+"'");
const policy=[
  "default-src 'self'","script-src 'self' "+inlineHashes.join(' '),
  "style-src 'self' 'unsafe-inline'","connect-src 'self' https://odswnpydcbkqveqyulbi.supabase.co https://functions.yandexcloud.net/d4evqqehmqkulibcirir",
  "img-src 'self' https: data: blob:","media-src 'self' blob: https://s3.regru.cloud","worker-src 'self'",
  "object-src 'none'","frame-src 'none'","base-uri 'none'","form-action 'none'",
].join('; ');
const secured=html.replace(/<meta http-equiv="Content-Security-Policy" content="[^"]*">/, '<meta http-equiv="Content-Security-Policy" content="'+policy+'">');
assert.ok(secured.includes('Content-Security-Policy'));
const nextHTML = versionAssets(secured).replace(references,
  (_tag, attribute, name) => attribute + '="./' + name + '?v=' + assetVersion(name) + '" integrity="sha256-' + createHash('sha256').update(read(name)).digest('base64') + '"');
const fingerprint = data => createHash('sha256').update(data).digest('hex');
const integrity = Object.fromEntries([
  ['./index.html', fingerprint(nextHTML)],
  ...names.map(name => ['./' + name + '?v=' + assetVersion(name), fingerprint(read(name))]),
  ['./manifest.webmanifest?v=' + version, fingerprint(nextManifest)],
  ...iconNames.map(name => ['./' + name + '?v=' + version, fingerprint(read(name))]),
]);
const nextWorker = worker.replace(/^const RELEASE = '[^']+';$/m, "const RELEASE = '" + version + "';")
  .replace(/^const INTEGRITY = .+;$/m, 'const INTEGRITY = ' + JSON.stringify(integrity) + ';');
if (check) {
  assert.equal(nextHTML, html, 'HTML references do not match the build');
  assert.equal(nextManifest, manifest, 'Manifest icon references do not match the build');
  assert.match(html, /rel="icon"[^>]+href="\.\/icons\/favicon\.png\?v=/, 'Favicon is not linked');
  assert.equal(nextWorker, worker, 'Service Worker hashes do not match the build');
  console.log('PWA release ' + version + ': matching HTML, CSS and JavaScript fingerprints');
} else {
  assert.ok(current !== version || rebuild || worker.includes('const INTEGRITY = {};'), 'Supply a new version or pass --rebuild to refresh the same release');
  write('index.html', nextHTML);
  write('manifest.webmanifest', nextManifest);
  write('sw.js', nextWorker);
}
