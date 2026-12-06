#!/usr/bin/env bash
# Manual deploy of the dashboard to S3 + CloudFront (https://credenza.goon4.site).
# GitHub Actions is blocked (repo owner billing lock), so this is the main path.
# Needs AWS_* / S3_BUCKET / CLOUDFRONT_DISTRIBUTION_ID in the repo-root .env.
set -euo pipefail
cd "$(dirname "$0")/.."
set -a; source .env; set +a
if command -v aws >/dev/null; then A=aws; elif command -v pipx >/dev/null; then A="pipx run --spec awscli aws"; else A="uvx --from awscli aws"; fi
(cd web && NEXT_PUBLIC_MARKET=hedera pnpm build)
$A s3 sync web/out "s3://$S3_BUCKET" --delete --exclude market.json --cache-control "public,max-age=300" --only-show-errors
# market.json is owned by whoever runs the market (scripts/demo-loop.sh on the server rewrites it every
# 15 min). Uploading the local copy would point the live dashboard at a stale market.
if [[ "${PUBLISH_MARKET:-0}" == 1 ]]; then
  $A s3 cp web/out/market.json "s3://$S3_BUCKET/market.json" --cache-control no-cache --only-show-errors
fi
$A cloudfront create-invalidation --distribution-id "$CLOUDFRONT_DISTRIBUTION_ID" --paths "/*" --query Invalidation.Id --output text
echo "deployed: https://credenza.goon4.site"
