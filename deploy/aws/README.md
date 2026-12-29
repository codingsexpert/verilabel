# AWS EC2 / Lightsail Deployment (Zero Docker)

Deploy VeriLabel directly on an Ubuntu 22.04/24.04 instance (`t3.small` or Lightsail `$10/mo`, 2 GB RAM recommended) using `systemd` + `nginx` — **no Docker required**.

## First-Time Setup (1 Command)
SSH into your Ubuntu EC2 / Lightsail instance and run:

```bash
curl -fsSL https://raw.githubusercontent.com/codingsexpert/verilabel/main/deploy/aws/setup-server.sh | bash
```

What it automatically does:
1. Installs Python 3, venv, Node.js 22, Nginx, Git, UFW, OpenSSL
2. Clones this repo to `/opt/verilabel`
3. Creates `backend/.env` with **fresh random** `AUTH_JWT_SECRET` & `OUTBOUND_WEBHOOK_SECRET`
4. Builds the Next.js production bundle
5. Configures & starts `verilabel-backend` + `verilabel-frontend` via `systemd` and reverse-proxies via Nginx (`port 80`)
6. Enables UFW firewall (`22`, `80`, `443` only) and runs a health check

## Add Your Keys (Optional — app runs out of the box in demo mode!)
```bash
nano /opt/verilabel/backend/.env
# Add DATABASE_URL (Supabase/RDS Postgres), GEMINI_API_KEY, GROQ_API_KEY, FRONTEND_URL
sudo systemctl restart verilabel-backend
```

## Future Updates (1 Command)
```bash
/opt/verilabel/deploy/aws/deploy.sh
```

## Free HTTPS (Certbot)
```bash
sudo apt install -y certbot python3-certbot-nginx
sudo certbot --nginx -d your-domain.com
```
