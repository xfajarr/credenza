#!/usr/bin/env bash
# Fallback host while AWS is unavailable: build the static export and push it to
# GitHub Pages (https://zexoverz.github.io/credenza-demo/). Needs `gh auth` as zexoverz.
# Re-run after every demo run so the hosted market.json points at the latest contract.
set -euo pipefail
cd "$(dirname "$0")/.."
NEXT_PUBLIC_MARKET=hedera NEXT_PUBLIC_BASE_PATH=/credenza-demo pnpm build
D=$(mktemp -d); cp -r out/. "$D"/; touch "$D/.nojekyll"
cd "$D" && git init -q -b gh-pages && git add -A
git -c user.name=zexoverz -c user.email=50091513+zexoverz@users.noreply.github.com commit -qm "deploy: credenza dashboard"
git push -q -f https://github.com/zexoverz/credenza-demo.git gh-pages
echo "deployed: https://zexoverz.github.io/credenza-demo/"
