# AWS EC2 / Lightsail Deployment (Zero Docker)

Deploy VeriLabel directly on an Ubuntu 22.04/24.04 instance using `systemd` + `nginx` (no Docker required).

## 1. Install system runtimes
```bash
sudo apt update && sudo apt install -y python3 python3-venv nginx git curl
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
sudo apt install -y nodejs
```

## 2. Clone repo & build
```bash
sudo mkdir -p /opt/verilabel && sudo chown -R ubuntu:ubuntu /opt/verilabel
git clone https://github.com/codingsexpert/verilabel.git /opt/verilabel

# Backend
cd /opt/verilabel/backend
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt
cp .env.example .env   # Fill DATABASE_URL, STRIPE_*, GEMINI_API_KEY, OUTBOUND_WEBHOOK_SECRET

# Frontend
cd /opt/verilabel/frontend
npm ci
npm run build
```

## 3. Enable systemd services & Nginx
```bash
sudo cp /opt/verilabel/deploy/aws/verilabel-backend.service /etc/systemd/system/
sudo cp /opt/verilabel/deploy/aws/verilabel-frontend.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now verilabel-backend verilabel-frontend

sudo cp /opt/verilabel/deploy/aws/nginx.conf /etc/nginx/sites-available/verilabel
sudo ln -sf /etc/nginx/sites-available/verilabel /etc/nginx/sites-enabled/verilabel
sudo rm -f /etc/nginx/sites-enabled/default
sudo nginx -t && sudo systemctl reload nginx
```

## 4. Verify
```bash
curl -i http://127.0.0.1/api/health
sudo systemctl status verilabel-backend verilabel-frontend --no-pager
```

## 5. (Optional) Free HTTPS via Certbot
```bash
sudo apt install -y certbot python3-certbot-nginx
sudo certbot --nginx -d your-domain.com
```
