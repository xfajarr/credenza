#!/usr/bin/env bash
# Unattended demo for recording: every SLOT minutes (aligned to the clock: :00 :15 :30 :45 by
# default) it seeds a fresh market, points the live dashboard at it, and runs the Rust agent with
# traffic. A recorder can start at any slot + 2 min and catch the whole story (pass, canary fail,
# model withdraws, spread jumps, next job to agent-good). After END (HH:MM, local time) it leaves
# the last market running underwriter-only. The seed reclaims the previous market's stakes first.
# Run on the server in tmux:  tmux new -d -s demo ./scripts/demo-loop.sh
set -uo pipefail
cd "$(dirname "$0")/.."
. ~/.nvm/nvm.sh >/dev/null
export PATH="$HOME/bin:$PATH"
SLOT=${SLOT:-15}
END=${END:-23:45}
export TRAFFIC_MAX_JOBS=${TRAFFIC_MAX_JOBS:-8}
AGENT=./agents-rs/target/release/credenza-agent

publish_market_json() {
  set -a; . ./.env; set +a
  aws s3 cp web/public/market.json "s3://$S3_BUCKET/market.json" --cache-control no-cache --only-show-errors
  aws cloudfront create-invalidation --distribution-id "$CLOUDFRONT_DISTRIBUTION_ID" --paths /market.json --output text --query Invalidation.Id >/dev/null
}

until [[ "$(date +%H:%M)" > "$END" ]]; do
  echo "== $(date +%T) new market"
  (cd agents && SEED_ONLY=1 MARKET=hedera npx tsx src/demo.ts 2>&1 | tail -4) || echo "seed failed"
  publish_market_json && echo "dashboard -> $(grep -o '"market": "[^"]*"' web/public/market.json)"
  now=$(date +%s); slot=$((SLOT * 60))
  run_for=$(( slot - now % slot - 20 ))
  (( run_for < 120 )) && run_for=$(( run_for + slot ))
  echo "== agent live for ${run_for}s"
  timeout "$run_for" "$AGENT" live --interval 40 || true
done
echo "== $(date +%T) loop over; underwriter-only on the last market"
exec "$AGENT" live --no-traffic --interval 30
