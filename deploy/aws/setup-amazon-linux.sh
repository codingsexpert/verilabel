#!/usr/bin/env bash
# First-time turnkey bootstrap for VeriLabel on Amazon Linux 2023 (Zero Docker).
set -euo pipefail

APP_DIR="${APP_DIR:-/opt/verilabel}"
REPO_URL="${REPO_URL:-https://github.com/codingsexpert/verilabel.git}"
BRANCH="${BRANCH:-main}"

echo "==> [1/6] Installing system packages (Python 3.12, Nginx, Git, Node.js 22)"
sudo dnf install -y -q python3.12 python3.12-pip nginx git openssl || sudo dnf install -y -q python3.11 python3.11-pip nginx git openssl
PY_BIN="$(command -v python3.12 || command -v python3.11)"
echo "    Using Python: $PY_BIN ($($PY_BIN --version))"
if ! command -v node >/dev/null 2>&1 || [ "$(node -v | cut -d. -f1 | tr -d v)" -lt 20 ]; then
  curl -fsSL https://rpm.nodesource.com/setup_22.x | sudo bash -
  sudo dnf install -y -q nodejs
fi

echo "==> [2/6] Cloning/updating repo in $APP_DIR"
sudo mkdir -p "$APP_DIR"
sudo chown -R "$USER:$USER" "$APP_DIR"
if [ ! -d "$APP_DIR/.git" ]; then
  git clone --branch "$BRANCH" "$REPO_URL" "$APP_DIR"
else
  cd "$APP_DIR" && git fetch origin "$BRANCH" && git pull --ff-only origin "$BRANCH"
fi

echo "==> [3/6] Setting up Python backend & .env"
cd "$APP_DIR/backend"
rm -rf .venv
"$PY_BIN" -m venv .venv
.venv/bin/pip install -q --upgrade pip
.venv/bin/pip install -q -r requirements.txt

if [ ! -f "$APP_DIR/backend/.env" ]; then
  JWT_SECRET="$(openssl rand -hex 32)"
  WH_SECRET="$(openssl rand -hex 32)"
  cp "$APP_DIR/deploy/aws/env.aws.example" "$APP_DIR/backend/.env"
  sed -i "s|REPLACE_JWT_SECRET|$JWT_SECRET|g" "$APP_DIR/backend/.env"
  sed -i "s|REPLACE_WEBHOOK_SECRET|$WH_SECRET|g" "$APP_DIR/backend/.env"
  echo "    Created backend/.env with fresh random JWT & Webhook secrets."
fi

echo "==> [4/6] Building Next.js frontend"
cd "$APP_DIR/frontend"
npm ci --no-audit --no-fund
npm run build

echo "==> [5/6] Configuring systemd services & Nginx"
sudo cp "$APP_DIR/deploy/aws/verilabel-backend.service" /etc/systemd/system/
sudo cp "$APP_DIR/deploy/aws/verilabel-frontend.service" /etc/systemd/system/
sudo sed -i "s|User=ubuntu|User=$USER|g" /etc/systemd/system/verilabel-backend.service
sudo sed -i "s|User=ubuntu|User=$USER|g" /etc/systemd/system/verilabel-frontend.service
NPM_BIN="$(command -v npm)"
sudo sed -i "s|/usr/bin/npm|$NPM_BIN|g" /etc/systemd/system/verilabel-frontend.service

sudo systemctl daemon-reload
sudo systemctl enable --now verilabel-backend verilabel-frontend

sudo cp "$APP_DIR/deploy/aws/nginx.conf" /etc/nginx/conf.d/verilabel.conf
# Disable default server block inside /etc/nginx/nginx.conf if it listens on port 80
sudo sed -i '/^\s*server\s*{/,/^\s*}/s/listen\s\+80;/listen 8080;/' /etc/nginx/nginx.conf || true
sudo nginx -t
sudo systemctl enable --now nginx
sudo systemctl restart nginx

echo "==> [6/6] Running health check"
for i in $(seq 1 15); do
  if curl -sf http://127.0.0.1/api/health > /dev/null; then
    echo "READY: VeriLabel is live on port 80!"
    echo "Health: $(curl -s http://127.0.0.1/api/health)"
    exit 0
  fi
  sleep 2
done

echo "WARNING: Health check timed out. Check logs:"
echo "  sudo journalctl -u verilabel-backend -n 30 --no-pager"
echo "  sudo journalctl -u verilabel-frontend -n 30 --no-pager"
echo "  sudo journalctl -u nginx -n 20 --no-pager"
exit 1
