#!/usr/bin/env bash
set -Eeuo pipefail

DRY_RUN=false
CHECK_OWNER_ID=""
if [[ "${1:-}" == "--menu" ]]; then
  if [[ ${EUID:-$(id -u)} -ne 0 ]]; then exec sudo bash "$0" --menu; fi
  if [[ -f /opt/datingbot/scripts/manage.sh ]]; then exec bash /opt/datingbot/scripts/manage.sh; fi
  die "DatingBot is not installed yet. Run this installer without --menu first."
fi
for arg in "$@"; do
  if [[ "$arg" == "--dry-run" ]]; then DRY_RUN=true; fi
  if [[ "$arg" == --check-owner-id=* ]]; then CHECK_OWNER_ID=${arg#*=}; fi
done

GITHUB_REPOSITORY="Zenvoraa/SocializingBot"
RELEASE_TAG_INPUT="${RELEASE_TAG:-}"
INSTALL_DIR_INPUT="${INSTALL_DIR:-}"
APP_NAME_INPUT="${APP_NAME:-}"
ACCESS_MODE_INPUT="${ACCESS_MODE:-}"
PANEL_PORT_INPUT="${PANEL_PORT:-}"
DOMAIN_NAME_INPUT="${DOMAIN_NAME:-}"
TELEGRAM_BOT_USERNAME_INPUT="${TELEGRAM_BOT_USERNAME:-}"
TELEGRAM_BOT_TOKEN_INPUT="${TELEGRAM_BOT_TOKEN:-}"
MAIN_OWNER_TELEGRAM_ID_INPUT="${MAIN_OWNER_TELEGRAM_ID:-}"
ADMIN_SEED_EMAIL_INPUT="${ADMIN_SEED_EMAIL:-}"
ADMIN_SEED_PASSWORD_INPUT="${ADMIN_SEED_PASSWORD:-}"
RELEASE_TAG="latest"
INSTALL_DIR="/opt/datingbot"
APP_NAME="Nexora"
ACCESS_MODE="ip"
PANEL_PORT="443"
DOMAIN_NAME=""
TELEGRAM_BOT_USERNAME=""
ADMIN_SEED_EMAIL="admin@example.com"

log() { printf '\033[1;32m[DatingBot]\033[0m %s\n' "$*"; }
warn() { printf '\033[1;33m[DatingBot Warning]\033[0m %s\n' "$*" >&2; }
die() { printf '\033[1;31m[DatingBot Error]\033[0m %s\n' "$*" >&2; exit 1; }

is_valid_owner_chat_id() {
  local owner_id=$1
  [[ "$owner_id" =~ ^[0-9]{5,20}$ ]]
}

if [[ -n "$CHECK_OWNER_ID" ]]; then
  if is_valid_owner_chat_id "$CHECK_OWNER_ID"; then
    printf 'Owner Chat ID valid: %s\n' "$CHECK_OWNER_ID"
  else
    printf 'Owner Chat ID invalid: enter numeric Telegram Chat ID, not username\n' >&2
    exit 2
  fi
  exit 0
fi

if [[ ${EUID:-$(id -u)} -ne 0 ]]; then
  die "Run this installer with sudo or as root."
fi
[[ -r /etc/os-release ]] || die "Unable to detect operating system."
. /etc/os-release
[[ ${ID:-} == ubuntu ]] || die "This installer supports Ubuntu only."

ARCH=$(dpkg --print-architecture)
case "$ARCH" in amd64|arm64) ;; *) die "Unsupported architecture: $ARCH" ;; esac

load_env_file() {
  local env_file=$1 key value
  [[ -f "$env_file" ]] || return 0
  while IFS='=' read -r key value; do
    [[ -n "$key" && ${key:0:1} != '#' ]] || continue
    key=$(printf '%s' "$key" | tr -d '[:space:]')
    value=$(printf '%s' "$value" | sed 's/^"//; s/"$//')
    case "$key" in
      APP_NAME) [[ -z "${APP_NAME_ENV:-}" ]] && APP_NAME_ENV=$value ;;
      TELEGRAM_BOT_USERNAME) [[ -z "${TELEGRAM_BOT_USERNAME_ENV:-}" ]] && TELEGRAM_BOT_USERNAME_ENV=$value ;;
      TELEGRAM_BOT_TOKEN) [[ -z "${TELEGRAM_BOT_TOKEN_ENV:-}" ]] && TELEGRAM_BOT_TOKEN_ENV=$value ;;
      MAIN_OWNER_TELEGRAM_ID) [[ -z "${MAIN_OWNER_TELEGRAM_ID_ENV:-}" ]] && MAIN_OWNER_TELEGRAM_ID_ENV=$value ;;
      ADMIN_SEED_EMAIL) [[ -z "${ADMIN_SEED_EMAIL_ENV:-}" ]] && ADMIN_SEED_EMAIL_ENV=$value ;;
      ADMIN_SEED_PASSWORD) [[ -z "${ADMIN_SEED_PASSWORD_ENV:-}" ]] && ADMIN_SEED_PASSWORD_ENV=$value ;;
      JWT_ACCESS_SECRET) [[ -z "${JWT_ACCESS_SECRET_ENV:-}" ]] && JWT_ACCESS_SECRET_ENV=$value ;;
      JWT_REFRESH_SECRET) [[ -z "${JWT_REFRESH_SECRET_ENV:-}" ]] && JWT_REFRESH_SECRET_ENV=$value ;;
      ENCRYPTION_KEY) [[ -z "${ENCRYPTION_KEY_ENV:-}" ]] && ENCRYPTION_KEY_ENV=$value ;;
      INTERNAL_SERVICE_SECRET) [[ -z "${INTERNAL_SERVICE_SECRET:-}" ]] && INTERNAL_SERVICE_SECRET_ENV=$value ;;
      TELEGRAM_WEBHOOK_SECRET) [[ -z "${TELEGRAM_WEBHOOK_SECRET_ENV:-}" ]] && TELEGRAM_WEBHOOK_SECRET_ENV=$value ;;
      ADMIN_URL) [[ -z "${ADMIN_URL_ENV:-}" ]] && ADMIN_URL_ENV=$value ;;
    esac
  done < "$env_file"
}

load_config_file() {
  local conf_file=$1
  [[ -f "$conf_file" ]] || return 0
  # shellcheck disable=SC1090
  source "$conf_file"
}

mkdir -p "$INSTALL_DIR"
load_config_file "$INSTALL_DIR/datingbot.conf"
if [[ -n "${CONFIG_FILE:-}" && -f "$CONFIG_FILE" ]]; then
  load_config_file "$CONFIG_FILE"
fi
load_env_file "$INSTALL_DIR/.env"

GITHUB_REPOSITORY="Zenvoraa/SocializingBot"
RELEASE_TAG="${RELEASE_TAG_INPUT:-${RELEASE_TAG:-latest}}"
INSTALL_DIR="${INSTALL_DIR_INPUT:-${INSTALL_DIR:-/opt/datingbot}}"
APP_NAME="${APP_NAME_INPUT:-${APP_NAME:-${APP_NAME_ENV:-Nexora}}}"
ACCESS_MODE="${ACCESS_MODE_INPUT:-${ACCESS_MODE:-ip}}"
PANEL_PORT="${PANEL_PORT_INPUT:-${PANEL_PORT:-443}}"
DOMAIN_NAME="${DOMAIN_NAME_INPUT:-${DOMAIN_NAME:-}}"
TELEGRAM_BOT_USERNAME="${TELEGRAM_BOT_USERNAME_INPUT:-${TELEGRAM_BOT_USERNAME:-${TELEGRAM_BOT_USERNAME_ENV:-}}}"
TELEGRAM_BOT_TOKEN="${TELEGRAM_BOT_TOKEN_INPUT:-${TELEGRAM_BOT_TOKEN_ENV:-}}"
MAIN_OWNER_TELEGRAM_ID="${MAIN_OWNER_TELEGRAM_ID_INPUT:-${MAIN_OWNER_TELEGRAM_ID_ENV:-}}"
ADMIN_SEED_EMAIL="${ADMIN_SEED_EMAIL_INPUT:-${ADMIN_SEED_EMAIL:-${ADMIN_SEED_EMAIL_ENV:-admin@example.com}}}"
ADMIN_SEED_PASSWORD="${ADMIN_SEED_PASSWORD_INPUT:-${ADMIN_SEED_PASSWORD_ENV:-}}"
JWT_ACCESS_SECRET="${JWT_ACCESS_SECRET_ENV:-}"
JWT_REFRESH_SECRET="${JWT_REFRESH_SECRET_ENV:-}"
ENCRYPTION_KEY="${ENCRYPTION_KEY_ENV:-}"
INTERNAL_SERVICE_SECRET="${INTERNAL_SERVICE_SECRET_ENV:-}"
TELEGRAM_WEBHOOK_SECRET="${TELEGRAM_WEBHOOK_SECRET_ENV:-}"

if [[ -z "$TELEGRAM_BOT_TOKEN" || "$TELEGRAM_BOT_TOKEN" == replace_with_* ]]; then
  if [[ "$DRY_RUN" == true ]]; then
    die "TELEGRAM_BOT_TOKEN is required for an installer dry run."
  fi
  TELEGRAM_BOT_TOKEN=""
  if [[ -r /dev/tty ]]; then
    while [[ -z "$TELEGRAM_BOT_TOKEN" ]]; do
      read -r -s -p "Telegram Bot API Token: " TELEGRAM_BOT_TOKEN < /dev/tty || true
      printf '\n'
      [[ -n "$TELEGRAM_BOT_TOKEN" ]] || warn "Telegram Bot API Token is required."
    done
  else
    die "TELEGRAM_BOT_TOKEN is required. Set it in environment or /opt/datingbot/datingbot.conf."
  fi
fi
if [[ -z "$MAIN_OWNER_TELEGRAM_ID" ]]; then
  if [[ "$DRY_RUN" == true ]]; then
    die "MAIN_OWNER_TELEGRAM_ID is required for an installer dry run."
  fi
  MAIN_OWNER_TELEGRAM_ID=""
  if [[ -r /dev/tty ]]; then
    while true; do
      read -r -p "Permanent Owner Telegram Chat ID (numeric, not username): " MAIN_OWNER_TELEGRAM_ID < /dev/tty || true
      MAIN_OWNER_TELEGRAM_ID=$(printf '%s' "$MAIN_OWNER_TELEGRAM_ID" | tr -d '[:space:]')
      if is_valid_owner_chat_id "$MAIN_OWNER_TELEGRAM_ID"; then
        break
      fi
      if [[ "$MAIN_OWNER_TELEGRAM_ID" == @* || "$MAIN_OWNER_TELEGRAM_ID" == *bot* || "$MAIN_OWNER_TELEGRAM_ID" == *[a-zA-Z]* ]]; then
        warn "Enter a numeric Telegram Chat ID, not a bot username such as @$TELEGRAM_BOT_USERNAME."
      else
        warn "Owner Chat ID must contain only 5 to 20 digits."
      fi
      MAIN_OWNER_TELEGRAM_ID=""
    done
  else
    die "MAIN_OWNER_TELEGRAM_ID is required. Set it in environment or /opt/datingbot/datingbot.conf."
  fi
fi
[[ "$TELEGRAM_BOT_TOKEN" =~ ^[0-9]+:[A-Za-z0-9_-]+$ ]] || die "Invalid TELEGRAM_BOT_TOKEN format."
is_valid_owner_chat_id "$MAIN_OWNER_TELEGRAM_ID" || die "Invalid MAIN_OWNER_TELEGRAM_ID: enter a numeric Telegram Chat ID, not a username."
[[ "$ADMIN_SEED_EMAIL" =~ ^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$ ]] || die "Invalid ADMIN_SEED_EMAIL."

if [[ -z "$ADMIN_SEED_PASSWORD" || "$ADMIN_SEED_PASSWORD" == replace_with_* ]]; then
  if [[ -f "$INSTALL_DIR/.admin-credentials" ]]; then
    load_env_file "$INSTALL_DIR/.admin-credentials"
    ADMIN_SEED_PASSWORD="${ADMIN_SEED_PASSWORD_ENV:-}"
  fi
fi
if [[ -z "$ADMIN_SEED_PASSWORD" || ${#ADMIN_SEED_PASSWORD} -lt 12 ]]; then
  ADMIN_SEED_PASSWORD=$(openssl rand -base64 24 | tr -d '\n')
  mkdir -p "$INSTALL_DIR"
  printf 'ADMIN_SEED_EMAIL=%s\nADMIN_SEED_PASSWORD=%s\n' "$ADMIN_SEED_EMAIL" "$ADMIN_SEED_PASSWORD" > "$INSTALL_DIR/.admin-credentials"
  chmod 600 "$INSTALL_DIR/.admin-credentials"
fi

JWT_ACCESS_SECRET=${JWT_ACCESS_SECRET:-$(openssl rand -hex 32)}
JWT_REFRESH_SECRET=${JWT_REFRESH_SECRET:-$(openssl rand -hex 32)}
ENCRYPTION_KEY=${ENCRYPTION_KEY:-$(openssl rand -hex 32)}
INTERNAL_SERVICE_SECRET=${INTERNAL_SERVICE_SECRET:-$(openssl rand -hex 32)}
TELEGRAM_WEBHOOK_SECRET=${TELEGRAM_WEBHOOK_SECRET:-$(openssl rand -hex 32)}

for secret in JWT_ACCESS_SECRET JWT_REFRESH_SECRET ENCRYPTION_KEY INTERNAL_SERVICE_SECRET; do
  value=""
  eval 'value=$'"$secret"
  [[ ${#value} -ge 16 ]] || die "$secret is too short."
done

log "Ubuntu ${VERSION_ID:-unknown} detected on ${ARCH}."
export DEBIAN_FRONTEND=noninteractive
apt-get update -y
apt-get install -y ca-certificates curl gnupg git openssl ufw jq openssh-server

if ! command -v docker >/dev/null 2>&1; then
  install -m 0755 -d /etc/apt/keyrings
  curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
  chmod a+r /etc/apt/keyrings/docker.asc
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

if [[ -z "${TELEGRAM_BOT_USERNAME:-}" ]]; then
  TELEGRAM_BOT_USERNAME=$(curl -fsS "https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/getMe" 2>/dev/null | jq -r '.result.username // empty' || true)
fi

PUBLIC_IP=$(curl -4fsS https://api.ipify.org 2>/dev/null || hostname -I | awk '{print $1}')
[[ -n "$PUBLIC_IP" ]] || die "Unable to determine server public IP."
PANEL_PORT="${PANEL_PORT:-443}"
ACCESS_MODE="${ACCESS_MODE:-ip}"
[[ "$PANEL_PORT" =~ ^[0-9]+$ ]] || die "Invalid PANEL_PORT."

PUBLIC_SCHEME=https
if [[ "${ACCESS_MODE,,}" == domain ]]; then
  [[ -n "$DOMAIN_NAME" ]] || die "DOMAIN_NAME is required for domain access."
  [[ "$DOMAIN_NAME" =~ ^([a-zA-Z0-9]([a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?\.)+[A-Za-z]{2,63}$ ]] || die "Invalid DOMAIN_NAME."
  DOMAIN_IP=$(getent ahostsv4 "$DOMAIN_NAME" | awk 'NR==1 {print $1}')
  [[ -n "$DOMAIN_IP" ]] || die "DNS lookup failed for $DOMAIN_NAME."
  [[ "$DOMAIN_IP" == "$PUBLIC_IP" ]] || die "DNS $DOMAIN_NAME resolves to $DOMAIN_IP; expected $PUBLIC_IP."
else
  ACCESS_MODE=ip
  DOMAIN_NAME=""
fi

if [[ "$DRY_RUN" == true ]]; then
  log "Dry-run configuration validated."
  log "Repository: $GITHUB_REPOSITORY"
  log "Install directory: $INSTALL_DIR"
  log "Access mode: $ACCESS_MODE"
  log "Panel port: $PANEL_PORT"
  if [[ "$ACCESS_MODE" == domain ]]; then log "Domain: $DOMAIN_NAME"; else log "Public IP: $PUBLIC_IP"; fi
  exit 0
fi

mkdir -p "$INSTALL_DIR"
cd "$INSTALL_DIR"

TMP_DIR=$(mktemp -d)
trap 'rm -rf "$TMP_DIR"' EXIT
TAG=""
if [[ "$RELEASE_TAG" != latest ]]; then
  TAG="$RELEASE_TAG"
else
  TAG=$(curl -fsSL "https://api.github.com/repos/$GITHUB_REPOSITORY/releases/latest" | jq -r '.tag_name // empty' || true)
fi
if [[ -n "$TAG" ]]; then
  ARCHIVE_URL="https://github.com/$GITHUB_REPOSITORY/archive/refs/tags/$TAG.tar.gz"
else
  ARCHIVE_URL="https://github.com/$GITHUB_REPOSITORY/archive/refs/heads/main.tar.gz"
fi
curl -fL "$ARCHIVE_URL" -o "$TMP_DIR/release.tar.gz" || die "Unable to download release archive: $ARCHIVE_URL"
tar -xzf "$TMP_DIR/release.tar.gz" --strip-components=1 -C "$TMP_DIR"

if [[ -d "$INSTALL_DIR/.git" ]]; then
  git remote set-url origin "https://github.com/$GITHUB_REPOSITORY.git" >/dev/null 2>&1 || true
  git fetch --prune origin >/dev/null 2>&1 || true
  git checkout main >/dev/null 2>&1 || git checkout master >/dev/null 2>&1 || true
  git pull --ff-only || warn "Git working copy differs from remote; preserving existing checkout."
else
  find "$TMP_DIR" -mindepth 1 -maxdepth 1 -exec cp -a {} "$INSTALL_DIR"/ \;
fi

touch .env
set_env_value() {
  local key=$1 value=$2 tmp
  tmp=$(mktemp)
  grep -v -E "^${key}=.*$" .env > "$tmp" || true
  printf '%s=%s\n' "$key" "$value" >> "$tmp"
  mv "$tmp" .env
}
set_env_value NODE_ENV production
set_env_value PORT 4000
set_env_value APP_NAME "$APP_NAME"
set_env_value APP_URL "$PUBLIC_SCHEME://${DOMAIN_NAME:-$PUBLIC_IP}:$PANEL_PORT"
set_env_value ADMIN_URL "$PUBLIC_SCHEME://${DOMAIN_NAME:-$PUBLIC_IP}:$PANEL_PORT"
set_env_value MONGODB_URI 'mongodb://mongodb:27017/datingbot?replicaSet=rs0'
set_env_value MONGODB_MAX_POOL_SIZE 20
set_env_value MONGODB_MIN_POOL_SIZE 2
set_env_value REDIS_URL 'redis://redis:6379'
set_env_value REDIS_KEY_PREFIX 'datingbot:'
set_env_value TELEGRAM_BOT_TOKEN "$TELEGRAM_BOT_TOKEN"
set_env_value TELEGRAM_BOT_USERNAME "$TELEGRAM_BOT_USERNAME"
set_env_value TELEGRAM_WEBHOOK_DOMAIN ''
set_env_value TELEGRAM_WEBHOOK_SECRET "$TELEGRAM_WEBHOOK_SECRET"
set_env_value TELEGRAM_USE_WEBHOOK false
set_env_value MAIN_OWNER_TELEGRAM_ID "$MAIN_OWNER_TELEGRAM_ID"
set_env_value JWT_ACCESS_SECRET "$JWT_ACCESS_SECRET"
set_env_value JWT_REFRESH_SECRET "$JWT_REFRESH_SECRET"
set_env_value JWT_ACCESS_EXPIRES_IN 15m
set_env_value JWT_REFRESH_EXPIRES_IN 7d
set_env_value ENCRYPTION_KEY "$ENCRYPTION_KEY"
set_env_value INTERNAL_SERVICE_SECRET "$INTERNAL_SERVICE_SECRET"
set_env_value BCRYPT_ROUNDS 12
set_env_value RATE_LIMIT_WINDOW_MS 900000
set_env_value RATE_LIMIT_MAX_REQUESTS 150
set_env_value LOG_LEVEL info
set_env_value ADMIN_SEED_EMAIL "$ADMIN_SEED_EMAIL"
set_env_value ADMIN_SEED_PASSWORD "$ADMIN_SEED_PASSWORD"
set_env_value NEXT_PUBLIC_API_URL /api/v1
set_env_value INTERNAL_API_URL 'http://backend:4000/api/v1'
chmod 600 .env

cat > datingbot.conf <<EOF
GITHUB_REPOSITORY=Zenvoraa/SocializingBot
RELEASE_TAG=$RELEASE_TAG
INSTALL_DIR=$INSTALL_DIR
APP_NAME=$APP_NAME
ACCESS_MODE=$ACCESS_MODE
PANEL_PORT=$PANEL_PORT
DOMAIN_NAME=$DOMAIN_NAME
TELEGRAM_BOT_USERNAME=$TELEGRAM_BOT_USERNAME
TELEGRAM_BOT_TOKEN=$TELEGRAM_BOT_TOKEN
MAIN_OWNER_TELEGRAM_ID=$MAIN_OWNER_TELEGRAM_ID
ADMIN_SEED_EMAIL=$ADMIN_SEED_EMAIL
EOF
chmod 600 datingbot.conf

mkdir -p certbot/www certbot/conf nginx
if [[ "$ACCESS_MODE" == domain ]]; then
  cat > nginx/server.conf <<EOF
server {
    listen 80;
    server_name $DOMAIN_NAME;
    location /.well-known/acme-challenge/ { root /var/www/certbot; }
    location / { proxy_pass http://admin:3000; proxy_set_header Host \$host; proxy_set_header X-Forwarded-Proto \$scheme; }
}
EOF
else
  openssl req -x509 -nodes -newkey rsa:2048 -days 3650 -subj "/CN=$PUBLIC_IP" -keyout certbot/conf/selfsigned.key -out certbot/conf/selfsigned.crt >/dev/null 2>&1
  cat > nginx/server.conf <<EOF
server {
    listen $PANEL_PORT ssl;
    http2 on;
    server_name _;
    ssl_certificate /selfsigned/selfsigned.crt;
    ssl_certificate_key /selfsigned/selfsigned.key;
    ssl_protocols TLSv1.2 TLSv1.3;
    client_max_body_size 5m;
    add_header X-Frame-Options "DENY" always;
    add_header X-Content-Type-Options "nosniff" always;
    add_header Referrer-Policy "strict-origin-when-cross-origin" always;
    location /api/v1/ { proxy_pass http://backend:4000; proxy_set_header Host \$host; proxy_set_header X-Forwarded-Proto \$scheme; proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for; }
    location /telegram/webhook { proxy_pass http://backend:4000/telegram/webhook; proxy_set_header Host \$host; proxy_set_header X-Forwarded-Proto \$scheme; }
    location /uploads/ { proxy_pass http://backend:4000/uploads/; }
    location /socket.io/ { proxy_pass http://backend:4000/socket.io/; proxy_http_version 1.1; proxy_set_header Upgrade \$http_upgrade; proxy_set_header Connection "upgrade"; }
    location / { proxy_pass http://admin:3000; proxy_set_header Host \$host; proxy_set_header X-Forwarded-Proto \$scheme; }
}
EOF
fi

cat > docker-compose.override.yml <<EOF
services:
  nginx:
    ports:
      - "80:80"
      - "$PANEL_PORT:$PANEL_PORT"
    volumes:
      - ./nginx/server.conf:/etc/nginx/conf.d/default.conf:ro
      - ./certbot/www:/var/www/certbot:ro
      - ./certbot/conf:/etc/letsencrypt:ro
      - ./certbot/conf:/selfsigned:ro
EOF

ufw allow OpenSSH >/dev/null 2>&1 || true
ufw allow 80/tcp >/dev/null 2>&1 || true
ufw allow "$PANEL_PORT/tcp" >/dev/null 2>&1 || true
ufw --force enable >/dev/null 2>&1 || true

docker compose -f docker-compose.prod.yml -f docker-compose.override.yml up -d --build

docker exec nexora-mongodb mongosh --quiet --eval 'try { rs.status().ok } catch (e) { rs.initiate({_id:"rs0",members:[{_id:0,host:"mongodb:27017"}]}) }' >/dev/null 2>&1 || true

if [[ "$ACCESS_MODE" == domain ]]; then
  sleep 5
  docker compose -f docker-compose.prod.yml -f docker-compose.override.yml run --rm --entrypoint certbot certbot certonly --webroot -w /var/www/certbot --agree-tos --register-unsafely-without-email --no-eff-email -d "$DOMAIN_NAME" || die "Let's Encrypt certificate issuance failed."
  cat > nginx/server.conf <<EOF
server {
    listen 80;
    server_name $DOMAIN_NAME;
    location /.well-known/acme-challenge/ { root /var/www/certbot; }
    location / { return 301 https://\$host:$PANEL_PORT\$request_uri; }
}
server {
    listen $PANEL_PORT ssl;
    http2 on;
    server_name $DOMAIN_NAME;
    ssl_certificate /etc/letsencrypt/live/$DOMAIN_NAME/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/$DOMAIN_NAME/privkey.pem;
    ssl_protocols TLSv1.2 TLSv1.3;
    client_max_body_size 5m;
    add_header Strict-Transport-Security "max-age=31536000" always;
    add_header X-Frame-Options "DENY" always;
    add_header X-Content-Type-Options "nosniff" always;
    add_header Referrer-Policy "strict-origin-when-cross-origin" always;
    location /api/v1/ { proxy_pass http://backend:4000; proxy_set_header Host \$host; proxy_set_header X-Forwarded-Proto \$scheme; proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for; }
    location /telegram/webhook { proxy_pass http://backend:4000/telegram/webhook; proxy_set_header Host \$host; proxy_set_header X-Forwarded-Proto \$scheme; }
    location /uploads/ { proxy_pass http://backend:4000/uploads/; }
    location /socket.io/ { proxy_pass http://backend:4000/socket.io/; proxy_http_version 1.1; proxy_set_header Upgrade \$http_upgrade; proxy_set_header Connection "upgrade"; }
    location / { proxy_pass http://admin:3000; proxy_set_header Host \$host; proxy_set_header X-Forwarded-Proto \$scheme; }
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
  if curl -fsS "http://127.0.0.1:${PANEL_PORT}/api/v1/health/live" >/dev/null 2>&1 || curl -fkSs "https://127.0.0.1:${PANEL_PORT}/api/v1/health/live" >/dev/null 2>&1; then
    log "Installation health check passed."
    log "Admin panel: $PUBLIC_SCHEME://${DOMAIN_NAME:-$PUBLIC_IP}:$PANEL_PORT"
    exit 0
  fi
  sleep 2
done

die "Installation completed but health verification timed out."
