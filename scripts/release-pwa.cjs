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
const version = check ? current : process.argv[2];
assert.match(version ?? '', /^\d+\.\d+\.\d+(?:[.-][\da-z]+)*$/, 'Supply a release version or --check');
const names = ['npr-engine.js', 'npr-ui.js', 'npr.css', 'highlights-ui.js', 'highlights.css'];
const html = read('index.html').toString();
const nextHTML = html.replace(/(href|src)="\.\/(npr-(?:engine|ui)\.js|npr\.css|highlights-ui\.js|highlights\.css)(?:\?v=[^"]+)?"(?:(?: integrity="[^"]+")?)/g,
  (_tag, attribute, name) => attribute + '="./' + name + '?v=' + version + '" integrity="sha256-' + createHash('sha256').update(read(name)).digest('base64') + '"');
const fingerprint = data => createHash('sha256').update(data).digest('hex');
const integrity = Object.fromEntries([
  ['./index.html', fingerprint(nextHTML)],
  ...names.map(name => ['./' + name + '?v=' + version, fingerprint(read(name))]),
]);
const nextWorker = worker.replace(/^const RELEASE = '[^']+';$/m, "const RELEASE = '" + version + "';")
  .replace(/^const INTEGRITY = .+;$/m, 'const INTEGRITY = ' + JSON.stringify(integrity) + ';');
if (check) {
  assert.equal(nextHTML, html, 'HTML references do not match the build');
  assert.equal(nextWorker, worker, 'Service Worker hashes do not match the build');
  console.log('PWA release ' + version + ': matching HTML, CSS and JavaScript fingerprints');
} else {
  assert.ok(current !== version || worker.includes('const INTEGRITY = {};'), 'Use a new version when shell files change');
  write('index.html', nextHTML);
  write('sw.js', nextWorker);
}
