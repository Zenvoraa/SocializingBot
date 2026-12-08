# Ubuntu Linux VPS Deployment Guide

> **Note:** Replace `YOUR_DOMAIN.com` and example secrets with your real domain and securely generated values before deploying.

## 1. System Requirements
- Ubuntu 22.04 LTS or 24.04 LTS (64-bit)
- Minimum 2 vCPU, 2 GB RAM (4 GB RAM recommended), 25 GB SSD
- Ports `80` (HTTP), `443` (HTTPS), and `22` (SSH) open in UFW/cloud firewall. Keep `27017` (MongoDB) and `6379` (Redis) **closed** externally.

## 2. Install Docker & Docker Compose on Ubuntu
```bash
sudo apt-get update
sudo apt-get install -y ca-certificates curl gnupg ufw
sudo install -m 0755 -d /etc/apt/keyrings
curl -fsSL https://download.docker.com/linux/ubuntu/gpg | sudo gpg --dearmor -o /etc/apt/keyrings/docker.gpg
echo \
  "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.gpg] https://download.docker.com/linux/ubuntu \
  $(. /etc/os-release && echo "$VERSION_CODENAME") stable" | \
  sudo tee /etc/apt/sources.list.d/docker.list > /dev/null
sudo apt-get update
sudo apt-get install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
sudo usermod -aG docker "$USER"
```

Configure UFW firewall:
```bash
sudo ufw allow OpenSSH
sudo ufw allow 80/tcp
sudo ufw allow 443/tcp
sudo ufw enable
```

## 3. Configure Environment Variables
```bash
cp .env.example .env
chmod 600 .env
```
Edit `.env` and set:
- `NODE_ENV=production`
- `APP_URL=https://YOUR_DOMAIN.com`
- `ADMIN_URL=https://YOUR_DOMAIN.com`
- `NEXT_PUBLIC_API_URL=https://YOUR_DOMAIN.com/api/v1`
- `INTERNAL_API_URL=http://backend:4000/api/v1`
- `TELEGRAM_BOT_TOKEN=<your_botfather_token>`
- `TELEGRAM_BOT_USERNAME=<your_bot_username>`
- `TELEGRAM_USE_WEBHOOK=true`
- `TELEGRAM_WEBHOOK_DOMAIN=https://YOUR_DOMAIN.com`
- `TELEGRAM_WEBHOOK_SECRET=$(openssl rand -hex 32)`
- `JWT_ACCESS_SECRET=$(openssl rand -hex 32)`
- `JWT_REFRESH_SECRET=$(openssl rand -hex 32)`
- `ENCRYPTION_KEY=$(openssl rand -hex 32)`
- `INTERNAL_SERVICE_SECRET=$(openssl rand -hex 32)`
- `ADMIN_SEED_EMAIL=<your_admin_email>`
- `ADMIN_SEED_PASSWORD=<strong_password>`

## 4. Build, Start & Initialize MongoDB Replica Set
```bash
mkdir -p certbot/www certbot/conf backups
docker compose -f docker-compose.prod.yml up -d --build mongodb redis
docker exec -it nexora-mongodb mongosh --eval "rs.initiate({_id:'rs0',members:[{_id:0,host:'mongodb:27017'}]})"
docker compose -f docker-compose.prod.yml up -d --build
```

## 5. Enable HTTPS with Let's Encrypt (Certbot)
1. Issue the initial certificate while `nginx/nginx.conf` (HTTP) is active:
   ```bash
   docker run --rm \
     -v "$(pwd)/certbot/www:/var/www/certbot" \
     -v "$(pwd)/certbot/conf:/etc/letsencrypt" \
     certbot/certbot certonly --webroot -w /var/www/certbot \
     -d YOUR_DOMAIN.com --email your-email@YOUR_DOMAIN.com --agree-tos --no-eff-email
   ```
2. Update `YOUR_DOMAIN.com` inside `nginx/nginx.https.conf`, replace `nginx/nginx.conf` mount or copy `nginx/nginx.https.conf` over `nginx/nginx.conf`, and reload Nginx:
   ```bash
   cp nginx/nginx.https.conf nginx/nginx.conf
   docker compose -f docker-compose.prod.yml restart nginx
   ```
3. Renew certificates automatically via cron (`certbot renew` + `docker exec nexora-nginx nginx -s reload`).

## 6. Monitoring, Logs, Restarts & Updates
- **Health check**: `./scripts/health-check.sh` or `curl -s https://YOUR_DOMAIN.com/api/v1/health`
- **Logs**: `docker compose -f docker-compose.prod.yml logs -f backend admin nginx`
- **Restart**: `docker compose -f docker-compose.prod.yml restart backend admin`
- **Zero-downtime update**:
  ```bash
  ./scripts/backup-mongodb.sh
  docker compose -f docker-compose.prod.yml build --pull
  docker compose -f docker-compose.prod.yml up -d
  ```
