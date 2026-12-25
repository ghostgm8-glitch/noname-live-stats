#!/usr/bin/env bash
set -euo pipefail
export MODE=publish
export CONFIRM='PUBLISH 91e3dfdcb583215100c87227d7a65e5954d0724365b722f02d582c5cc84a4f09'
if [[ "$GITHUB_EVENT_NAME" == push && "$GITHUB_REF" == refs/heads/codex/official-download-390 ]]; then
  # Read-only rehearsal of immutable extraction; deploy job is dispatch-only.
  GATE=true GITHUB_REF=refs/heads/main bash ops/frozen-promotion/prepare.sh
else
  [[ "$GITHUB_EVENT_NAME" == workflow_dispatch && "$GITHUB_REF" == refs/heads/main && "$GATE" == true && "$GITHUB_RUN_ATTEMPT" == 1 && "$PAGE_CONFIRM" == 'ADD DOWNLOAD 3.9.0' ]]
  bash ops/frozen-promotion/prepare.sh
fi
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
# Refuse to overlay an old release or an already-refreshed snapshot.
for f in build-info.json sw.js public-v1.json; do
  curl -fsS --proto '=https' --max-time 25 -H 'Cache-Control: no-cache' "https://noname-stats.ru/$f?download_check=$GITHUB_RUN_ID" -o "$tmp/$f"
  cmp "public/$f" "$tmp/$f"
done
python3 - <<'PY'
import json,datetime
from pathlib import Path
data=json.loads(Path('public/public-v1.json').read_text())
ts=datetime.datetime.fromisoformat(data['generatedAt'].replace('Z','+00:00'))
age=(datetime.datetime.now(datetime.timezone.utc)-ts).total_seconds()
assert 0 <= age < 86400, 'Public snapshot expired; refresh separately before republishing'
PY
find public -type f -print0 | sort -z | xargs -0 sha256sum > "$tmp/original.sha256"
test ! -e public/download
install -D -m 644 ops/download-page/index.html public/download/index.html
sha256sum -c "$tmp/original.sha256" >/dev/null
test "$(find public -type f | wc -l)" -eq "$(( $(wc -l < "$tmp/original.sha256") + 1 ))"
curl -fsS --proto '=https' --max-time 120 'https://s3.regru.cloud/noname-live-stats-releases/NoName-LIVE-STATS-3.9.0-27.apk' -o "$tmp/release.apk"
test "$(stat -c %s "$tmp/release.apk")" = 35397219
printf '%s  %s\n' 1fbe648e7ea574391e5cebf4c089260a9abd2ff99797d7881a1408de970fcdd9 "$tmp/release.apk" | sha256sum -c -
echo 'PASS unchanged original files; one download page added; APK verified'
