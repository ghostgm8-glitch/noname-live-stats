const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { cpSync, mkdirSync, readFileSync, writeFileSync } = require('node:fs');
const { join, resolve } = require('node:path');

const source = resolve(__dirname, '..');
const destination = resolve(process.argv[2] || 'public');
const { GITHUB_SHA: commit, GITHUB_RUN_ID: run } = process.env;
assert.match(commit ?? '', /^[a-f0-9]{40}$/);
assert.match(run ?? '', /^[1-9][0-9]*$/);
assert.notEqual(destination, source);
execFileSync(process.execPath, [join(source, 'scripts/release-pwa.cjs'), '--check'], { stdio: 'inherit' });
const version = readFileSync(join(source, 'sw.js'), 'utf8').match(/^const RELEASE = '([^']+)';$/m)?.[1];
assert.ok(version);
mkdirSync(destination, { recursive: false });
const assets = ['hall.js','award.css','award.js','award-web.js','yc-session.html','yc-session.js','gateway-check.html','gateway-check.js','session-check.html','session-check.js','connection.html', 'connection.css', 'connection.js', 'index.html', 'npr-engine.js', 'npr-ui.js', 'archive.js', 'npr.css', 'home-ui.js', 'premium-ui.js', 'sw.js', 'manifest.webmanifest', 'highlights-ui.js',
  'highlights.css','club-account.js','club-account.css','club-web-push.js','pwa-install.js','mobile.css','network.js','personal-center.js','personal-center.css','releases.json'];
for (const asset of assets) cpSync(join(source, asset), join(destination, asset));
mkdirSync(join(destination, 'icons'));
for (const icon of ['icon-192.png', 'icon-512.png', 'icon-512-maskable.png', 'noname-mark.png','notification-badge.png','apple-touch-icon.png','favicon.png']) {
  cpSync(join(source, 'icons', icon), join(destination, 'icons', icon));
}
writeFileSync(join(destination, 'build-info.json'), JSON.stringify({ version, commit, run }) + '\n');
writeFileSync(join(destination, '.nojekyll'), '');

const voteShell=readFileSync(join(source,'index.html'),'utf8').replace(/<script>[\s\S]*?<\/script>|(src|href)="\.\//g,(match,attr)=>attr?attr+'="/':match);
for(const part of ['vote','vote/autumn-2026']){
 mkdirSync(join(destination,part),{recursive:true});
 writeFileSync(join(destination,part,'index.html'),voteShell);
}
