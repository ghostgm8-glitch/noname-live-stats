#!/usr/bin/env bash
# Exact archives from successful Work run 51723880737; never rebuild.
set -euo pipefail
umask 077
mkdir -p frozen-evidence
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
cd "$work"
gh api "repos/$GITHUB_REPOSITORY/actions/artifacts/17824302743/zip" > candidate.zip
gh api "repos/$GITHUB_REPOSITORY/actions/artifacts/17824716674/zip" > backup.zip
printf '%s\n' 'fc849167044c9a3561ac7cae1af9e47dd4b36a04a3cb06dd563802f7f3ebe412  candidate.zip' '67b3a046335f87c6c53e194af8e52386678adc2513609fcad914a5965e07717f  backup.zip' | sha256sum -c -
unzip -q candidate.zip candidate-390.tar candidate-390.sha256
unzip -q backup.zip artifact.tar artifact.sha256
sha256sum -c candidate-390.sha256
sha256sum -c artifact.sha256
python3 - <<'PY'
import hashlib,json,re,tarfile
from pathlib import Path
for archive,folder,version,commit in [
 ('candidate-390.tar','candidate','3.9.0','3bf32a852e760562a67816b83269f40da189756d'),
 ('artifact.tar','backup','3.8.0','b99cb8a9ed002da3e94b3d86decca3406203b34b')]:
 with tarfile.open(archive) as a:
  members=a.getmembers()
  assert len(members)<3000 and sum(x.size for x in members)<100_000_000
  assert all(x.isfile() or x.isdir() for x in members)
  a.extractall(folder,filter='data')
 root=Path(folder)
 metadata=json.loads((root/'build-info.json').read_text())
 assert metadata['version']==version and metadata['commit']==commit
 worker=(root/'sw.js').read_text()
 assert re.search(r"^const RELEASE = '"+re.escape(version)+r"';$",worker,re.M)
 integrity=json.loads(re.search(r'^const INTEGRITY = (.*);$',worker,re.M)[1])
 for name,digest in integrity.items():
  file=(root/name.split('?')[0]).resolve()
  assert file.is_relative_to(root.resolve()) and file.is_file()
  assert hashlib.sha256(file.read_bytes()).hexdigest()==digest,name
 for file in root.rglob('*'):
  if file.is_file() and file.suffix in ('.js','.json','.html','.webmanifest','.css'):
   t=file.read_text()
   assert not any(v in t for v in ['svssdeyckznvmhkeynkc','d4e7bmuubpepvdbtr4gi','preview.noname-stats.ru','sb_secret_']),file
 data=json.loads((root/'public-v1.json').read_text())['data']
 assert all(s['is_published'] for s in data['seasons'])
 assert all(m['is_published'] and m['status']=='completed' for m in data['matches'])
 assert len({m['id'] for m in data['matches']})==len(data['matches'])
 if version=='3.9.0':assert len(data['matches'])==15
 print('PASS',version,len(integrity),'integrity entries;',len(data['matches']),'published matches')
PY
# Output the INNER tar hashes, not the changing transport names.
sha256sum candidate-390.tar artifact.tar | tee "$GITHUB_WORKSPACE/frozen-evidence/SHA256SUMS"
cat "$GITHUB_WORKSPACE/frozen-evidence/SHA256SUMS" >> "$GITHUB_STEP_SUMMARY"
NODE_PATH=/tmp/frozen-pw/node_modules node "$GITHUB_WORKSPACE/ops/frozen-acceptance/browser.cjs" "$work/candidate" "$GITHUB_WORKSPACE/frozen-evidence"
# No repackaging or changes to accepted archive.
sha256sum -c candidate-390.sha256
sha256sum -c artifact.sha256
