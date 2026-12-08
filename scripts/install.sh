#!/usr/bin/env bash
set -Eeuo pipefail

log() { printf '\033[1;32m[DatingBot]\033[0m %s\n' "$*"; }
warn() { printf '\033[1;33m[Warning]\033[0m %s\n' "$*" >&2; }
die() { printf '\033[1;31m[Error]\033[0m %s\n' "$*" >&2; exit 1; }

if [[ ${EUID:-$(id -u)} -ne 0 ]]; then
  die "Run this installer with sudo or as root."
fi

if [[ -r /etc/os-release ]]; then
  . /etc/os-release
  [[ ${ID:-} == ubuntu ]] || die "This installer supports Ubuntu only."
else
  die "Unable to detect Ubuntu version."
fi

ARCH=$(dpkg --print-architecture)
case "$ARCH" in amd64|arm64) ;; *) die "Unsupported architecture: $ARCH" ;; esac

TTY_IN=/dev/tty
prompt() {
  local message=$1 default_value=${2:-} value=""
  if [[ -r "$TTY_IN" ]]; then
    if [[ -n "$default_value" ]]; then
      read -r -p "$message [$default_value]: " value < "$TTY_IN" || true
    else
      read -r -p "$message: " value < "$TTY_IN" || true
    fi
  else
    value=${default_value}
  fi
  printf '%s' "${value:-$default_value}"
}
prompt_secret() {
  local message=$1 value=""
  if [[ -r "$TTY_IN" ]]; then
    read -r -s -p "$message: " value < "$TTY_IN" || true
    printf '\n' >&2
  fi
  printf '%s' "$value"
}

log "Detecting Ubuntu ${VERSION_ID:-unknown} on ${ARCH}"
export DEBIAN_FRONTEND=noninteractive
apt-get update -y
apt-get install -y ca-certificates curl gnupg git openssl ufw jq openssh-server

if ! command -v docker >/dev/null 2>&1; then
  install -m 0755 -d /etc/apt/keyrings
  curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
  chmod a+r /etc/apt/keyrings/docker.asc
  . /etc/os-release
  cat > /etc/apt/sources.list.d/docker.sources <<EOF
Types: deb
URIs: https://download.docker.com/linux/ubuntu
Suites: ${UBUNTU_CODENAME:-${VERSION_CODENAME}}
Components: stable
Architectures: ${ARCH}
Signed-By: /etc/apt/keyrings/docker.asc
EOF
  apt-get update -y
  apt-get install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
fi
systemctl enable --now docker

GITHUB_REPOSITORY=${GITHUB_REPOSITORY:-$(prompt 'GitHub repository (owner/repository)' 'rahma/datingbot')}
RELEASE_TAG=${RELEASE_TAG:-latest}
INSTALL_DIR=${INSTALL_DIR:-/opt/datingbot}
APP_NAME=${APP_NAME:-$(prompt 'Application name' 'Nexora')}
BOT_USERNAME=${TELEGRAM_BOT_USERNAME:-$(prompt 'Telegram bot username (without @)' 'datingbot')}
BOT_TOKEN=${TELEGRAM_BOT_TOKEN:-$(prompt_secret 'Telegram bot API token')}
OWNER_ID=${MAIN_OWNER_TELEGRAM_ID:-$(prompt 'Permanent Main Owner Telegram numeric ID' '')}
ADMIN_EMAIL=${ADMIN_SEED_EMAIL:-$(prompt 'Admin seed email' 'admin@example.com')}
ADMIN_PASSWORD=${ADMIN_SEED_PASSWORD:-$(prompt_secret 'Admin seed password')}

[[ "$BOT_TOKEN" =~ ^[0-9]+:[A-Za-z0-9_-]+$ ]] || die "Invalid Telegram bot token format."
[[ "$OWNER_ID" =~ ^[0-9]{5,20}$ ]] || die "Invalid Main Owner Telegram numeric ID."
[[ "$ADMIN_EMAIL" =~ ^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$ ]] || die "Invalid admin email."
[[ ${#ADMIN_PASSWORD} -ge 12 ]] || die "Admin password must contain at least 12 characters."

ACCESS_MODE=${ACCESS_MODE:-$(prompt 'Admin access mode: ip or domain' 'domain')}
PANEL_PORT=${PANEL_PORT:-$(prompt 'Admin HTTPS/HTTP port' '443')}
[[ "$PANEL_PORT" =~ ^[0-9]+$ ]] || die "Invalid panel port."

PUBLIC_IP=$(curl -4fsS https://api.ipify.org 2>/dev/null || hostname -I | awk '{print $1}')
DOMAIN_NAME=""
PUBLIC_SCHEME=""
if [[ "${ACCESS_MODE,,}" == domain ]]; then
  DOMAIN_NAME=${DOMAIN_NAME:-$(prompt 'Domain name (example admin.example.com)' '')}
  [[ "$DOMAIN_NAME" =~ ^([a-zA-Z0-9]([a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?\.)+[A-Za-z]{2,63}$ ]] || die "Invalid domain name."
  DOMAIN_IP=$(getent ahostsv4 "$DOMAIN_NAME" | awk 'NR==1 {print $1}')
  [[ -n "$DOMAIN_IP" ]] || die "DNS lookup failed for $DOMAIN_NAME."
  [[ "$DOMAIN_IP" == "$PUBLIC_IP" ]] || die "DNS $DOMAIN_NAME resolves to $DOMAIN_IP, but this server public IP is $PUBLIC_IP."
  PUBLIC_SCHEME="https"
elif [[ "${ACCESS_MODE,,}" == ip ]]; then
  PUBLIC_SCHEME="https"
else
  die "ACCESS_MODE must be ip or domain."
fi

JWT_ACCESS_SECRET=$(openssl rand -hex 32)
JWT_REFRESH_SECRET=$(openssl rand -hex 32)
ENCRYPTION_KEY=$(openssl rand -hex 32)
INTERNAL_SERVICE_SECRET=$(openssl rand -hex 32)
TELEGRAM_WEBHOOK_SECRET=$(openssl rand -hex 32)

mkdir -p "$INSTALL_DIR"
cd "$INSTALL_DIR"

if [[ -d .git ]]; then
  git fetch --prune origin
  if [[ "$RELEASE_TAG" == latest ]]; then
    git checkout main >/dev/null 2>&1 || git checkout master >/dev/null 2>&1 || true
    git pull --ff-only
  else
    git checkout "$RELEASE_TAG"
  fi
else
  rm -rf "$INSTALL_DIR"/.download
  mkdir -p "$INSTALL_DIR"/.download
  if [[ "$RELEASE_TAG" == latest ]]; then
    DOWNLOAD_URL="https://api.github.com/repos/${GITHUB_REPOSITORY}/releases/latest"
    TAG=$(curl -fsSL "$DOWNLOAD_URL" | jq -r '.tag_name // empty')
  else
    TAG="$RELEASE_TAG"
  fi
  if [[ -n "$TAG" ]]; then
    curl -fL "https://github.com/${GITHUB_REPOSITORY}/archive/refs/tags/${TAG}.tar.gz" -o "$INSTALL_DIR"/.download/release.tar.gz
  else
    curl -fL "https://github.com/${GITHUB_REPOSITORY}/archive/refs/heads/main.tar.gz" -o "$INSTALL_DIR"/.download/release.tar.gz
  fi
  tar -xzf "$INSTALL_DIR"/.download/release.tar.gz --strip-components=1 -C "$INSTALL_DIR"
fi

cat > .env <<EOF
NODE_ENV=production
PORT=4000
APP_NAME=$APP_NAME
APP_URL=${PUBLIC_SCHEME}://${DOMAIN_NAME:-$PUBLIC_IP}:${PANEL_PORT}
ADMIN_URL=${PUBLIC_SCHEME}://${DOMAIN_NAME:-$PUBLIC_IP}:${PANEL_PORT}
MONGODB_URI=mongodb://mongodb:27017/datingbot?replicaSet=rs0
MONGODB_MAX_POOL_SIZE=20
MONGODB_MIN_POOL_SIZE=2
REDIS_URL=redis://redis:6379
REDIS_KEY_PREFIX=datingbot:
TELEGRAM_BOT_TOKEN=$BOT_TOKEN
TELEGRAM_BOT_USERNAME=$BOT_USERNAME
TELEGRAM_WEBHOOK_DOMAIN=
TELEGRAM_WEBHOOK_SECRET=$TELEGRAM_WEBHOOK_SECRET
TELEGRAM_USE_WEBHOOK=false
MAIN_OWNER_TELEGRAM_ID=$OWNER_ID
JWT_ACCESS_SECRET=$JWT_ACCESS_SECRET
JWT_REFRESH_SECRET=$JWT_REFRESH_SECRET
JWT_ACCESS_EXPIRES_IN=15m
JWT_REFRESH_EXPIRES_IN=7d
ENCRYPTION_KEY=$ENCRYPTION_KEY
INTERNAL_SERVICE_SECRET=$INTERNAL_SERVICE_SECRET
BCRYPT_ROUNDS=12
RATE_LIMIT_WINDOW_MS=900000
RATE_LIMIT_MAX_REQUESTS=150
LOG_LEVEL=info
ADMIN_SEED_EMAIL=$ADMIN_EMAIL
ADMIN_SEED_PASSWORD=$ADMIN_PASSWORD
NEXT_PUBLIC_API_URL=/api/v1
INTERNAL_API_URL=http://backend:4000/api/v1
EOF
chmod 600 .env

mkdir -p certbot/www certbot/conf nginx

if [[ "${ACCESS_MODE,,}" == domain ]]; then
  cat > nginx/server.conf <<EOF
server {
    listen 80;
    server_name ${DOMAIN_NAME};
    client_max_body_size 5m;
    location /.well-known/acme-challenge/ { root /var/www/certbot; }
    location / { proxy_pass http://admin:3000; proxy_set_header Host \$host; proxy_set_header X-Forwarded-Proto \$scheme; }
}
EOF
else
  openssl req -x509 -nodes -newkey rsa:2048 -days 3650 \
    -subj "/CN=${PUBLIC_IP}" \
    -keyout certbot/conf/selfsigned.key -out certbot/conf/selfsigned.crt >/dev/null 2>&1
  cat > nginx/server.conf <<EOF
server {
    listen ${PANEL_PORT} ssl;
    http2 on;
    server_name _;
    ssl_certificate /selfsigned/selfsigned.crt;
    ssl_certificate_key /selfsigned/selfsigned.key;
    ssl_protocols TLSv1.2 TLSv1.3;
    client_max_body_size 5m;
    add_header Strict-Transport-Security "max-age=31536000" always;
    add_header X-Frame-Options "DENY" always;
    add_header X-Content-Type-Options "nosniff" always;
    add_header Referrer-Policy "strict-origin-when-cross-origin" always;

    location /api/v1/ { proxy_pass http://backend:4000; proxy_set_header Host \$host; proxy_set_header X-Forwarded-Proto \$scheme; proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for; }
    location /telegram/webhook { proxy_pass http://backend:4000/telegram/webhook; proxy_set_header Host \$host; proxy_set_header X-Forwarded-Proto \$scheme; }
    location /uploads/ { proxy_pass http://backend:4000/uploads/; add_header X-Content-Type-Options "nosniff" always; }
    location /socket.io/ { proxy_pass http://backend:4000/socket.io/; proxy_http_version 1.1; proxy_set_header Upgrade \$http_upgrade; proxy_set_header Connection "upgrade"; }
    location / { proxy_pass http://admin:3000; proxy_set_header Host \$host; proxy_set_header X-Forwarded-Proto \$scheme; proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for; }
}
EOF
fi

cp nginx/server.conf nginx/runtime.conf
cat > docker-compose.override.yml <<EOF
services:
  nginx:
    ports:
      - "80:80"
      - "${PANEL_PORT}:${PANEL_PORT}"
    volumes:
      - ./nginx/server.conf:/etc/nginx/conf.d/default.conf:ro
      - ./certbot/www:/var/www/certbot:ro
      - ./certbot/conf:/etc/letsencrypt:ro
      - ./certbot/conf:/selfsigned:ro
EOF

ufw allow OpenSSH >/dev/null 2>&1 || true
ufw allow 80/tcp >/dev/null 2>&1 || true
ufw allow "${PANEL_PORT}/tcp" >/dev/null 2>&1 || true
ufw --force enable >/dev/null 2>&1 || true

docker compose -f docker-compose.prod.yml -f docker-compose.override.yml up -d --build

if [[ "${ACCESS_MODE,,}" == domain ]]; then
  sleep 5
  docker compose -f docker-compose.prod.yml -f docker-compose.override.yml run --rm --entrypoint certbot certbot certonly --webroot -w /var/www/certbot --agree-tos --register-unsafely-without-email --no-eff-email -d "$DOMAIN_NAME"

  cat > nginx/server.conf <<EOF
server {
    listen 80;
    server_name ${DOMAIN_NAME};
    location /.well-known/acme-challenge/ { root /var/www/certbot; }
    location / { return 301 https://\$host:${PANEL_PORT}\$request_uri; }
}
server {
    listen ${PANEL_PORT} ssl;
    http2 on;
    server_name ${DOMAIN_NAME};
    ssl_certificate /etc/letsencrypt/live/${DOMAIN_NAME}/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/${DOMAIN_NAME}/privkey.pem;
    ssl_protocols TLSv1.2 TLSv1.3;
    client_max_body_size 5m;
    add_header Strict-Transport-Security "max-age=31536000" always;
    add_header X-Frame-Options "DENY" always;
    add_header X-Content-Type-Options "nosniff" always;
    add_header Referrer-Policy "strict-origin-when-cross-origin" always;
    location /api/v1/ { proxy_pass http://backend:4000; proxy_set_header Host \$host; proxy_set_header X-Forwarded-Proto \$scheme; proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for; }
    location /telegram/webhook { proxy_pass http://backend:4000/telegram/webhook; proxy_set_header Host \$host; proxy_set_header X-Forwarded-Proto \$scheme; }
    location /uploads/ { proxy_pass http://backend:4000/uploads/; add_header X-Content-Type-Options "nosniff" always; }
    location /socket.io/ { proxy_pass http://backend:4000/socket.io/; proxy_http_version 1.1; proxy_set_header Upgrade \$http_upgrade; proxy_set_header Connection "upgrade"; }
    location / { proxy_pass http://admin:3000; proxy_set_header Host \$host; proxy_set_header X-Forwarded-Proto \$scheme; proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for; }
}
EOF
  docker compose -f docker-compose.prod.yml -f docker-compose.override.yml restart nginx
fi

cat > /etc/systemd/system/datingbot.service <<EOF
[Unit]
Description=DatingBot Docker Compose Application
Requires=docker.service
After=docker.service network-online.target

[Service]
Type=oneshot
RemainAfterExit=yes
WorkingDirectory=$INSTALL_DIR
ExecStart=/usr/bin/docker compose -f docker-compose.prod.yml -f docker-compose.override.yml up -d
ExecStop=/usr/bin/docker compose -f docker-compose.prod.yml -f docker-compose.override.yml stop
TimeoutStartSec=0

[Install]
WantedBy=multi-user.target
EOF
systemctl daemon-reload
systemctl enable --now datingbot.service

for i in {1..30}; do
  if curl -fsS "http://127.0.0.1:${PANEL_PORT}/health/live" >/dev/null 2>&1 || curl -fkSs "https://127.0.0.1:${PANEL_PORT}/health/live" >/dev/null 2>&1; then
    log "Installation health check passed."
    printf '\nAdmin panel: %s://%s:%s\n' "$PUBLIC_SCHEME" "${DOMAIN_NAME:-$PUBLIC_IP}" "$PANEL_PORT"
    exit 0
  fi
  sleep 2
done

die "Installation completed but health verification timed out. Check: docker compose -f docker-compose.prod.yml -f docker-compose.override.yml ps"
