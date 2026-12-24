#!/usr/bin/env bash
# Package the reviewed owner-only Preview server, not a public Pages build.
set -euo pipefail
umask 077
revision=$1
[[ "$revision" == '3bf32a852e760562a67816b83269f40da189756d' ]]
[[ "$(git rev-parse "$revision^{commit}")" == "$revision" ]]
[[ "$(git diff --name-only "$revision" HEAD -- index.html personal-center.js hall.js award-web.js sw.js scripts/preview/build.cjs scripts/preview/server.cjs scripts/preview/test.cjs)" == "" ]]
out=$(mktemp -d)
trap 'rm -rf "$out"' EXIT
mapfile -t assets < <(git show "$revision:sw.js" | node -e '
 const fs=require("fs"),assert=require("assert");
 const source=fs.readFileSync(0,"utf8");
 const integrity=JSON.parse(source.match(/^const INTEGRITY = (.*);$/m)[1]);
 for(const url of Object.keys(integrity)){
  const file=url.split("?")[0].slice(2);
  assert(/^\.\/[^/]/.test(url)&&/^(?:icons\/)?[\w-]+\.(?:js|html|css|webmanifest|json|png)$/.test(file));
  console.log(file);
 }
')
[[ "${#assets[@]}" -ge 20 ]]
git archive "$revision" -- "${assets[@]}" sw.js icons/noname-mark.png icons/notification-badge.png scripts/release-pwa.cjs scripts/preview/build.cjs scripts/preview/server.cjs scripts/preview/test.cjs scripts/preview/README.md | tar -xf - -C "$out"
printf '%s\n' "$revision" > "$out/REVIEWED_COMMIT"
cp ops/preview-deployment/README.md "$out/DEPLOYMENT.md"
# Exercise the exact packaged sources with synthetic auth. No credentials or external access.
(cd "$out" && node scripts/release-pwa.cjs --check && node scripts/preview/test.cjs)
mkdir -p preview-deployment-out
tar -czf preview-deployment-out/noname-preview-3.9.0-server.tar.gz -C "$out" .
(cd preview-deployment-out && sha256sum noname-preview-3.9.0-server.tar.gz > SHA256SUMS)
cat preview-deployment-out/SHA256SUMS
