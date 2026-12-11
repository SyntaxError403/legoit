#!/usr/bin/env bash
# Push keys from .env to the linked Vercel project (production + preview), then redeploy.
# Usage: bash scripts/push-env.sh
set -euo pipefail
cd "$(dirname "$0")/.."

KEYS=(ANTHROPIC_API_KEY GEMINI_API_KEY VITE_SUPABASE_URL VITE_SUPABASE_PUBLISHABLE_KEY GEMINI_IMAGE_MODEL CLAUDE_MODEL)

for k in "${KEYS[@]}"; do
  v="$(grep -E "^${k}=" .env | head -1 | cut -d= -f2- | tr -d '\r\n' || true)"
  if [ -z "$v" ]; then echo "skip  $k (not set in .env)"; continue; fi
  for env in production preview; do
    vercel env rm "$k" "$env" --yes >/dev/null 2>&1 || true
    printf '%s' "$v" | vercel env add "$k" "$env" >/dev/null
  done
  echo "set   $k"
done

echo "Deploying to production…"
vercel deploy --prod --yes
