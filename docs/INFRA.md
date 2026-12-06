# Infra (live demo hosting)

Dashboard: **https://credenza.goon4.site** (fallback https://d3qjwu4xtd4l1s.cloudfront.net)

| Piece | Value |
|---|---|
| AWS account | 923169745054 (tag `project=credenza-hackathon` on everything) |
| S3 bucket | `credenza-web-923169745054` (ap-southeast-1, private, CloudFront OAC only) |
| CloudFront | `E36CSF6QXTR5HP` → `d3qjwu4xtd4l1s.cloudfront.net`, `/market.json` uncached |
| ACM cert | us-east-1, `credenza.goon4.site` (DNS validated) |
| IAM user | `credenza-web-deployer`, inline policy: s3 put/delete/list on the bucket + invalidation on the distribution only |
| DNS | Spaceship (goon4.site): CNAME `credenza` → CloudFront, CNAME `_7d0c…credenza` → ACM validation |

## Deploy
- **CI is currently blocked**: GitHub Actions refuses to start (xfajarr account billing lock). Use `./scripts/deploy-web.sh`.
- CI: `.github/workflows/deploy-web.yml` on push to `main` touching `web/**` or `shared/**`. Repo secrets `AWS_ACCESS_KEY_ID`/`AWS_SECRET_ACCESS_KEY`, vars `AWS_REGION`, `S3_BUCKET`, `CLOUDFRONT_DISTRIBUTION_ID`.
- Manual (keys in local `.env`):
  ```bash
  cd web && NEXT_PUBLIC_MARKET=hedera pnpm build && cd ..
  set -a; source .env; set +a; A="pipx run --spec awscli aws"
  $A s3 sync web/out s3://$S3_BUCKET --delete --exclude market.json --cache-control "public,max-age=300"
  $A s3 cp web/out/market.json s3://$S3_BUCKET/market.json --cache-control no-cache
  $A cloudfront create-invalidation --distribution-id $CLOUDFRONT_DISTRIBUTION_ID --paths "/*"
  ```
- After a new demo run rewrites `web/public/market.json`, re-upload just that file (no invalidation needed).
