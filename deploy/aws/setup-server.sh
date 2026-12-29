#!/usr/bin/env bash
# First-time turnkey bootstrap for VeriLabel on AWS EC2 / Lightsail (Ubuntu 22.04/24.04, Zero Docker).
set -euo pipefail

APP_DIR="${APP_DIR:-/opt/verilabel}"
REPO_URL="${REPO_URL:-https://github.com/codingsexpert/verilabel.git}"
BRANCH="${BRANCH:-main}"

echo "==> [1/6] Installing system packages (Python, Nginx, Git, Node.js 22)"
sudo apt-get update -qq
sudo apt-get install -y -qq python3 python3-venv nginx git curl ufw openssl
if ! command -v node >/dev/null 2>&1 || [ "$(node -v | cut -d. -f1 | tr -d v)" -lt 20 ]; then
  curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
  sudo apt-get install -y -qq nodejs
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
python3 -m venv .venv
.venv/bin/pip install -q --upgrade pip
.venv/bin/pip install -q -r requirements.txt

if [ ! -f "$APP_DIR/backend/.env" ]; then
  JWT_SECRET="$(openssl rand -hex 32)"
  WH_SECRET="$(openssl rand -hex 32)"
  cp "$APP_DIR/deploy/aws/.env.aws.example" "$APP_DIR/backend/.env"
  sed -i "s|REPLACE_JWT_SECRET|$JWT_SECRET|g" "$APP_DIR/backend/.env"
  sed -i "s|REPLACE_WEBHOOK_SECRET|$WH_SECRET|g" "$APP_DIR/backend/.env"
  echo "    Created backend/.env with fresh random JWT & Webhook secrets."
  echo "    NOTE: Edit $APP_DIR/backend/.env to add DATABASE_URL, GEMINI_API_KEY, GROQ_API_KEY, FRONTEND_URL."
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
sudo systemctl daemon-reload
sudo systemctl enable --now verilabel-backend verilabel-frontend

sudo cp "$APP_DIR/deploy/aws/nginx.conf" /etc/nginx/sites-available/verilabel
sudo ln -sf /etc/nginx/sites-available/verilabel /etc/nginx/sites-enabled/verilabel
sudo rm -f /etc/nginx/sites-enabled/default
sudo nginx -t && sudo systemctl reload nginx

echo "==> [6/6] Firewall (UFW) & Health Check"
sudo ufw allow OpenSSH >/dev/null || true
sudo ufw allow 'Nginx Full' >/dev/null || true
sudo ufw --force enable >/dev/null || true

for i in $(seq 1 12); do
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
exit 1
