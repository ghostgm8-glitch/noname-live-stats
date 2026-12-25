#!/usr/bin/env bash
# Owner-authorized Pages publication of one of two immutable archives.
set -euo pipefail
umask 077
[[ "$GATE" == true && "$GITHUB_REF" == refs/heads/main && "$GITHUB_RUN_ATTEMPT" == 1 ]]
case "$MODE" in
 publish)
  artifact=17824302743
  transport=fc849167044c9a3561ac7cae1af9e47dd4b36a04a3cb06dd563802f7f3ebe412
  tarfile=candidate-390.tar
  digest=91e3dfdcb583215100c87227d7a65e5954d0724365b722f02d582c5cc84a4f09
  version=3.9.0
  revision=3bf32a852e760562a67816b83269f40da189756d
  ;;
 restore)
  artifact=17824716674
  transport=67b3a046335f87c6c53e194af8e52386678adc2513609fcad914a5965e07717f
  tarfile=artifact.tar
  digest=d6e85e2626f6745c32ee83968bb9622814af227963b2bc10c2a52544394f245a
  version=3.8.0
  revision=b99cb8a9ed002da3e94b3d86decca3406203b34b
  ;;
 *) exit 2 ;;
esac
test "$CONFIRM" = "$(printf '%s' "$MODE" | tr '[:lower:]' '[:upper:]') $digest"
# Require the completed acceptance of these exact archives before either action.
gh api "repos/$GITHUB_REPOSITORY/actions/runs/51725313199" | jq -e '.conclusion=="success" and .head_branch=="codex/web-390-frozen-acceptance" and .head_sha=="bacf600729b28af31d5f652099b026f48b3f3a0e" and .path==".github/workflows/frozen-390-acceptance.yml"' >/dev/null
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
gh api "repos/$GITHUB_REPOSITORY/actions/artifacts/$artifact/zip" > "$work/archive.zip"
printf '%s  %s\n' "$transport" "$work/archive.zip" | sha256sum -c -
unzip -q "$work/archive.zip" "$tarfile" -d "$work"
printf '%s  %s\n' "$digest" "$work/$tarfile" | sha256sum -c -
python3 - "$work/$tarfile" "$version" "$revision" <<'PY'
import hashlib,json,re,sys,tarfile
from pathlib import Path
archive,version,revision=sys.argv[1:]
root=Path('public')
assert not root.exists()
with tarfile.open(archive) as a:
 members=a.getmembers()
 assert len(members)<3000 and sum(x.size for x in members)<100_000_000
 assert all(x.isfile() or x.isdir() for x in members)
 a.extractall(root,filter='data')
meta=json.loads((root/'build-info.json').read_text())
assert meta['version']==version and meta['commit']==revision
worker=(root/'sw.js').read_text()
assert re.search(r"^const RELEASE = '"+re.escape(version)+r"';$",worker,re.M)
for name,digest in json.loads(re.search(r'^const INTEGRITY = (.*);$',worker,re.M)[1]).items():
 p=(root/name.split('?')[0]).resolve()
 assert p.is_relative_to(root.resolve()) and hashlib.sha256(p.read_bytes()).hexdigest()==digest
for p in root.rglob('*'):
 if p.is_file() and p.suffix in ('.js','.json','.html','.webmanifest','.css'):
  assert not any(v in p.read_text() for v in ['svssdeyckznvmhkeynkc','d4e7bmuubpepvdbtr4gi','preview.noname-stats.ru','sb_secret_']),p
print('Verified frozen '+version)
PY
printf 'Approved archive: %s (%s) SHA-256 %s\n' "$version" "$revision" "$digest" >> "$GITHUB_STEP_SUMMARY"
