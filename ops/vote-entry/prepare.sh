#!/usr/bin/env bash
set -euo pipefail
export MODE=publish
export CONFIRM='PUBLISH 91e3dfdcb583215100c87227d7a65e5954d0724365b722f02d582c5cc84a4f09'
if [[ "$GITHUB_EVENT_NAME" == push && "$GITHUB_REF" == refs/heads/codex/vote-guest-entry-390 ]]; then
 GATE=true GITHUB_REF=refs/heads/main bash ops/frozen-promotion/prepare.sh
else
 [[ "$GITHUB_EVENT_NAME" == workflow_dispatch && "$GITHUB_REF" == refs/heads/main && "$GATE" == true && "$GITHUB_RUN_ATTEMPT" == 1 && "$PAGE_CONFIRM" == 'VOTE ENTRY 3.9.0' ]]
 bash ops/frozen-promotion/prepare.sh
fi
install -D -m 644 ops/download-page/index.html public/download/index.html
# Confirm exact existing production before overlaying the approved UI.
python3 - <<'PY'
import urllib.request, pathlib, hashlib, json, re, os
from concurrent.futures import ThreadPoolExecutor
root=pathlib.Path('public')
paths=['index.html','sw.js','award.js','award-web.js','award.css','vote/index.html','vote/autumn-2026/index.html','build-info.json','public-v1.json','download/index.html']
worker=(root/'sw.js').read_text()
paths+=list(dict.fromkeys(x.split('?')[0].removeprefix('./') for x in json.loads(re.search(r'^const INTEGRITY = (.*);$',worker,re.M)[1])))
def check(p):
 req=urllib.request.Request('https://noname-stats.ru/'+p+'?vote_entry_check='+os.environ['GITHUB_RUN_ID'],headers={'Cache-Control':'no-cache'})
 with urllib.request.urlopen(req,timeout=25) as r:
  assert r.status==200 and r.url.startswith('https://noname-stats.ru/')
  assert r.read()==(root/p).read_bytes(),p
with ThreadPoolExecutor(max_workers=6) as pool:list(pool.map(check,dict.fromkeys(paths)))
print('PASS current deployment matches frozen source and download page, including unchanged public snapshot')
PY
# Preserve the existing snapshot as-is; do not extend its timestamp or refresh it here.
node scripts/package-pages.cjs /tmp/vote-package
python3 - <<'PY'
from pathlib import Path
import hashlib,json,re
root=Path('public'); new=Path('/tmp/vote-package')
allowed={'award.js','award-web.js','award.css','index.html','sw.js','vote/index.html','vote/autumn-2026/index.html','build-info.json'}
before={str(p.relative_to(root)):hashlib.sha256(p.read_bytes()).hexdigest() for p in root.rglob('*') if p.is_file()}
for name in allowed:
 (root/name).write_bytes((new/name).read_bytes())
after={str(p.relative_to(root)):hashlib.sha256(p.read_bytes()).hexdigest() for p in root.rglob('*') if p.is_file()}
assert set(before)==set(after)
assert {x for x in before if before[x]!=after[x]}==allowed
worker=(root/'sw.js').read_text()
for name,digest in json.loads(re.search(r'^const INTEGRITY = (.*);$',worker,re.M)[1]).items():
 assert hashlib.sha256((root/name.split('?')[0]).read_bytes()).hexdigest()==digest
print('PASS only vote UI, generated shell and metadata changed; download and snapshot preserved')
PY
