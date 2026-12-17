#!/usr/bin/env bash
# Build and (re)start VFI Pulse on the server. Run as the app user from the app folder:
#   cd /opt/vfi-pulse && bash deploy/deploy.sh
set -euo pipefail
cd "$(dirname "$0")/.."

if [[ ! -f .env ]]; then echo "✖ .env missing in $(pwd) — copy .env.example and fill it in"; exit 1; fi
mkdir -p logs

echo "▸ Installing dependencies"
npm ci --no-audit --no-fund

echo "▸ Building client and server"
npm run build

echo "▸ (Re)starting with PM2"
pm2 startOrReload ecosystem.config.cjs --update-env
pm2 save

sleep 3
if curl -fsS http://127.0.0.1:4000/api/health >/dev/null; then
  echo "✔ VFI Pulse is up:"; curl -s http://127.0.0.1:4000/api/health; echo
else
  echo "✖ Health check failed — see: pm2 logs vfi-pulse --lines 100"; exit 1
fi
