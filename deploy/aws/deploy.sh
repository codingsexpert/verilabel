#!/usr/bin/env bash
# Zero-Docker one-command deploy / update script for AWS EC2 or Lightsail (Ubuntu).
set -euo pipefail

APP_DIR="${APP_DIR:-/opt/verilabel}"
BRANCH="${BRANCH:-main}"

echo "==> Updating repository ($BRANCH) in $APP_DIR"
cd "$APP_DIR"
git fetch origin "$BRANCH"
git checkout "$BRANCH"
git pull --ff-only origin "$BRANCH"

echo "==> Installing backend dependencies"
cd "$APP_DIR/backend"
if [ ! -d ".venv" ]; then
  python3 -m venv .venv
fi
.venv/bin/pip install -q -r requirements.txt

echo "==> Building Next.js frontend"
cd "$APP_DIR/frontend"
npm ci --no-audit --no-fund
npm run build

echo "==> Restarting systemd services & reloading nginx"
sudo systemctl restart verilabel-backend
sudo systemctl restart verilabel-frontend
sudo nginx -t
sudo systemctl reload nginx

echo "==> Running post-deploy health check"
for i in $(seq 1 10); do
  if curl -sf http://127.0.0.1/api/health > /dev/null; then
    echo "DEPLOY_OK: http://127.0.0.1/api/health is healthy"
    exit 0
  fi
  sleep 2
done

echo "DEPLOY_FAILED: health check did not pass in time" >&2
exit 1
