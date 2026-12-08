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
USE_LETSENCRYPT_INPUT="${USE_LETSENCRYPT:-}"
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
USE_LETSENCRYPT="true"
DOMAIN_NAME=""
TELEGRAM_BOT_USERNAME=""
ADMIN_SEED_EMAIL="admin@example.com"

log() { printf '\033[1;32m[DatingBot]\033[0m %s\n' "$*"; }
warn() { printf '\033[1;33m[DatingBot Warning]\033[0m %s\n' "$*" >&2; }
die() { printf '\033[1;31m[DatingBot Error]\033[0m %s\n' "$*" >&2; exit 1; }

MANIFEST_DIR="/var/lib/datingbot"
MANIFEST_FILE="$MANIFEST_DIR/install-manifest"

manifest_get() {
  local key=$1
  [[ -f "$MANIFEST_FILE" ]] || return 0
  awk -F= -v key="$key" '$1 == key { sub(/^[^=]*=/, ""); value = $0 } END { print value }' "$MANIFEST_FILE"
}

manifest_set() {
  local key=$1 value=$2 temporary
  temporary="$MANIFEST_FILE.tmp.$$"
  if [[ -f "$MANIFEST_FILE" ]]; then
    grep -v "^${key}=" "$MANIFEST_FILE" > "$temporary" || true
  else
    : > "$temporary"
  fi
  printf '%s=%s\n' "$key" "$value" >> "$temporary"
  chmod 600 "$temporary"
  mv -f "$temporary" "$MANIFEST_FILE"
}

manifest_add() {
  local key=$1 value=$2 current
  current=$(manifest_get "$key")
  case "|$current|" in
    *"|$value|"*) return 0 ;;
  esac
  if [[ -n "$current" ]]; then
    manifest_set "$key" "$current|$value"
  else
    manifest_set "$key" "$value"
  fi
}

record_installed_packages() {
  local package
  [[ -f "$MANIFEST_DIR/packages-before.txt" ]] || return 0
  while IFS= read -r package; do
    [[ -n "$package" ]] && manifest_add packages_added "$package"
  done < <(comm -13 "$MANIFEST_DIR/packages-before.txt" <(dpkg-query -W -f='${db:Status-Status} ${binary:Package}\n' 2>/dev/null | awk '$1 == "installed" { print $2 }' | sort -u))
}

record_compose_images() {
  local image image_id
  [[ -f "$MANIFEST_DIR/images-before.txt" ]] || return 0
  while IFS= read -r image; do
    [[ -n "$image" ]] || continue
    image_id=$(docker image inspect -f '{{.Id}}' "$image" 2>/dev/null || true)
    if [[ -n "$image_id" ]] && ! grep -Fxq "$image_id" "$MANIFEST_DIR/images-before.txt"; then
      manifest_add docker_images_added "$image_id"
      manifest_add docker_image_tags_added "$image"
    fi
  done < <(docker compose -f docker-compose.prod.yml -f docker-compose.override.yml config --images 2>/dev/null | sort -u)
  while IFS= read -r image_id; do
    [[ -n "$image_id" ]] || continue
    if ! grep -Fxq "$image_id" "$MANIFEST_DIR/images-before.txt"; then
      manifest_add docker_images_added "$image_id"
    fi
  done < <(docker compose -f docker-compose.prod.yml -f docker-compose.override.yml images -q 2>/dev/null | sort -u)
}

record_compose_storage() {
  local resource
  while IFS= read -r resource; do
    [[ -n "$resource" ]] || continue
    if ! grep -Fxq "$resource" "$MANIFEST_DIR/volumes-before.txt"; then
      manifest_add docker_volumes_added "$resource"
    fi
  done < <(docker volume ls -q --filter "label=com.docker.compose.project=$COMPOSE_PROJECT" 2>/dev/null || true)
  while IFS= read -r resource; do
    [[ -n "$resource" ]] || continue
    if ! grep -Fxq "$resource" "$MANIFEST_DIR/networks-before.txt"; then
      manifest_add docker_networks_added "$resource"
    fi
  done < <(docker network ls -q --filter "label=com.docker.compose.project=$COMPOSE_PROJECT" 2>/dev/null || true)
}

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
      ACCESS_MODE) [[ -z "${ACCESS_MODE_ENV:-}" ]] && ACCESS_MODE_ENV=$value ;;
      PANEL_PORT) [[ -z "${PANEL_PORT_ENV:-}" ]] && PANEL_PORT_ENV=$value ;;
      USE_LETSENCRYPT) [[ -z "${USE_LETSENCRYPT_ENV:-}" ]] && USE_LETSENCRYPT_ENV=$value ;;
      DOMAIN_NAME) [[ -z "${DOMAIN_NAME_ENV:-}" ]] && DOMAIN_NAME_ENV=$value ;;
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

load_config_file "$INSTALL_DIR/datingbot.conf"
if [[ -n "${CONFIG_FILE:-}" && -f "$CONFIG_FILE" ]]; then
  load_config_file "$CONFIG_FILE"
fi
load_env_file "$INSTALL_DIR/.env"

GITHUB_REPOSITORY="Zenvoraa/SocializingBot"
RELEASE_TAG="${RELEASE_TAG_INPUT:-${RELEASE_TAG:-latest}}"
INSTALL_DIR="${INSTALL_DIR_INPUT:-${INSTALL_DIR:-/opt/datingbot}}"
APP_NAME="${APP_NAME_INPUT:-${APP_NAME:-${APP_NAME_ENV:-Nexora}}}"
ACCESS_MODE="${ACCESS_MODE_INPUT:-${ACCESS_MODE:-${ACCESS_MODE_ENV:-ip}}}"
PANEL_PORT="${PANEL_PORT_INPUT:-${PANEL_PORT:-${PANEL_PORT_ENV:-443}}}"
USE_LETSENCRYPT="${USE_LETSENCRYPT_INPUT:-${USE_LETSENCRYPT:-${USE_LETSENCRYPT_ENV:-true}}}"
DOMAIN_NAME="${DOMAIN_NAME_INPUT:-${DOMAIN_NAME:-${DOMAIN_NAME_ENV:-}}}"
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

if [[ "$DRY_RUN" != true && -r /dev/tty ]]; then
  if [[ -z "$APP_NAME_INPUT" ]]; then
    read -r -p "Application name [${APP_NAME:-Nexora}]: " prompted_value </dev/tty || prompted_value=""
    APP_NAME=${prompted_value:-${APP_NAME:-Nexora}}
  fi
  if [[ -z "$PANEL_PORT_INPUT" ]]; then
    read -r -p "Panel port [${PANEL_PORT:-443}]: " prompted_value </dev/tty || prompted_value=""
    PANEL_PORT=${prompted_value:-${PANEL_PORT:-443}}
  fi
  if [[ -z "$ACCESS_MODE_INPUT" ]]; then
    if [[ "${ACCESS_MODE,,}" == domain ]]; then
      read -r -p "Configure a domain? [Y/n]: " prompted_value </dev/tty || prompted_value=""
      [[ -z "$prompted_value" || "$prompted_value" =~ ^[Yy]$ ]] && ACCESS_MODE=domain || ACCESS_MODE=ip
    else
      read -r -p "Configure a domain? [y/N]: " prompted_value </dev/tty || prompted_value=""
      [[ "$prompted_value" =~ ^[Yy]$ ]] && ACCESS_MODE=domain || ACCESS_MODE=ip
    fi
  fi
  if [[ "${ACCESS_MODE,,}" == domain ]]; then
    if [[ -z "$DOMAIN_NAME_INPUT" ]]; then
      read -r -p "Domain name [${DOMAIN_NAME:-}]: " prompted_value </dev/tty || prompted_value=""
      DOMAIN_NAME=${prompted_value:-${DOMAIN_NAME:-}}
    fi
    if [[ -z "$USE_LETSENCRYPT_INPUT" ]]; then
      read -r -p "Obtain a free Let's Encrypt HTTPS certificate? [Y/n]: " prompted_value </dev/tty || prompted_value=""
      if [[ -z "$prompted_value" || "$prompted_value" =~ ^[Yy]$ ]]; then
        USE_LETSENCRYPT=true
      elif [[ "$prompted_value" =~ ^[Nn]$ ]]; then
        USE_LETSENCRYPT=false
      else
        die "Please answer y or n for the certificate option."
      fi
    fi
  else
    DOMAIN_NAME=""
    USE_LETSENCRYPT=false
  fi
fi

case "${USE_LETSENCRYPT,,}" in
  1|yes|y|true) USE_LETSENCRYPT=true ;;
  0|no|n|false) USE_LETSENCRYPT=false ;;
  *) die "USE_LETSENCRYPT must be true or false." ;;
esac
if [[ "${ACCESS_MODE,,}" != domain ]]; then USE_LETSENCRYPT=false; fi

[[ "$INSTALL_DIR" == /* && "$INSTALL_DIR" != "/" && "$INSTALL_DIR" != *$'\n'* &&
   "$INSTALL_DIR" != */../* && "$INSTALL_DIR" != */.. ]] || die "INSTALL_DIR must be a safe absolute directory path."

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
[[ "$APP_NAME" =~ ^[A-Za-z0-9][A-Za-z0-9_-]{0,31}$ ]] || die "Invalid APP_NAME. Use 1-32 letters, numbers, underscores, or hyphens."
[[ "$ADMIN_SEED_EMAIL" =~ ^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$ ]] || die "Invalid ADMIN_SEED_EMAIL."

if [[ "$DRY_RUN" != true ]]; then
  [[ ! -L "$MANIFEST_DIR" && ! -L "$MANIFEST_FILE" ]] || die "The DatingBot ownership manifest path must not be a symbolic link."
  mkdir -p "$MANIFEST_DIR"
  chmod 700 "$MANIFEST_DIR"
  if [[ -f "$MANIFEST_FILE" ]]; then
    TRACKED_INSTALL_DIR=$(manifest_get install_dir)
    [[ "$TRACKED_INSTALL_DIR" == "$INSTALL_DIR" ]] || die "The installation manifest belongs to $TRACKED_INSTALL_DIR, not $INSTALL_DIR."
  else
    dpkg-query -W -f='${db:Status-Status} ${binary:Package}\n' 2>/dev/null | awk '$1 == "installed" { print $2 }' | sort -u > "$MANIFEST_DIR/packages-before.txt"
    manifest_set manifest_version 1
    manifest_set install_dir "$INSTALL_DIR"
    manifest_set docker_installed_by_datingbot false
    manifest_set host_nginx_installed_by_datingbot false
    manifest_set systemd_unit_owned false
    manifest_set docker_apt_source_created false
    manifest_set docker_apt_key_created false
    manifest_set firewall_rules_created ""
    manifest_set packages_added ""
    manifest_set docker_images_added ""
    manifest_set docker_image_tags_added ""
    manifest_set docker_volumes_added ""
    manifest_set docker_networks_added ""
    manifest_set install_state incomplete
    if systemctl is-active --quiet docker.service; then
      manifest_set docker_service_was_active true
    else
      manifest_set docker_service_was_active false
    fi
    if systemctl is-enabled --quiet docker.service; then
      manifest_set docker_service_was_enabled true
    else
      manifest_set docker_service_was_enabled false
    fi

    if ! command -v docker >/dev/null 2>&1; then
      manifest_set docker_installed_by_datingbot true
    fi
    if [[ -e /etc/systemd/system/datingbot.service ]]; then
      if grep -Fq 'Description=DatingBot Docker Compose Application' /etc/systemd/system/datingbot.service &&
         grep -Fq "WorkingDirectory=$INSTALL_DIR" /etc/systemd/system/datingbot.service; then
        manifest_set systemd_unit_owned true
      fi
    else
      manifest_set systemd_unit_owned true
    fi
  fi

  if [[ -e /etc/systemd/system/datingbot.service && "$(manifest_get systemd_unit_owned)" != true ]]; then
    die "An unrelated /etc/systemd/system/datingbot.service already exists; refusing to overwrite it."
  fi
fi

if [[ -z "$ADMIN_SEED_PASSWORD" || "$ADMIN_SEED_PASSWORD" == replace_with_* ]]; then
  if [[ -f "$INSTALL_DIR/.admin-credentials" ]]; then
    load_env_file "$INSTALL_DIR/.admin-credentials"
    ADMIN_SEED_PASSWORD="${ADMIN_SEED_PASSWORD_ENV:-}"
  fi
fi
if [[ -z "$ADMIN_SEED_PASSWORD" || ${#ADMIN_SEED_PASSWORD} -lt 12 ]]; then
  ADMIN_SEED_PASSWORD=$(openssl rand -base64 24 | tr -d '\n')
  if [[ "$DRY_RUN" != true ]]; then
    mkdir -p "$INSTALL_DIR"
    printf 'ADMIN_SEED_EMAIL=%s\nADMIN_SEED_PASSWORD=%s\n' "$ADMIN_SEED_EMAIL" "$ADMIN_SEED_PASSWORD" > "$INSTALL_DIR/.admin-credentials"
    chmod 600 "$INSTALL_DIR/.admin-credentials"
  fi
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

if [[ "$DRY_RUN" == true ]]; then
  [[ "$PANEL_PORT" =~ ^[0-9]{1,5}$ ]] || die "Invalid PANEL_PORT."
  PANEL_PORT_NUMBER=$((10#$PANEL_PORT))
  (( PANEL_PORT_NUMBER >= 1 && PANEL_PORT_NUMBER <= 65535 && PANEL_PORT_NUMBER != 80 )) || die "PANEL_PORT must be between 1 and 65535 and cannot be 80 (reserved for HTTP/ACME)."
  [[ "${ACCESS_MODE,,}" == ip || "${ACCESS_MODE,,}" == domain ]] || die "ACCESS_MODE must be ip or domain."
  if [[ "${ACCESS_MODE,,}" == domain ]]; then
    [[ -n "$DOMAIN_NAME" ]] || die "DOMAIN_NAME is required for domain access."
    [[ "$DOMAIN_NAME" =~ ^([a-zA-Z0-9]([a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?\.)+[A-Za-z]{2,63}$ ]] || die "Invalid DOMAIN_NAME."
  fi
  log "Dry-run configuration validated; no packages, services, firewall rules, or files were changed."
  log "Repository: $GITHUB_REPOSITORY"
  log "Install directory: $INSTALL_DIR"
  log "Access mode: ${ACCESS_MODE,,}"
  log "Application name: $APP_NAME"
  log "Panel port: $PANEL_PORT"
  log "Let's Encrypt: $USE_LETSENCRYPT"
  if [[ "${ACCESS_MODE,,}" == domain ]]; then log "Domain: $DOMAIN_NAME"; fi
  exit 0
fi

log "Ubuntu ${VERSION_ID:-unknown} detected on ${ARCH}."
export DEBIAN_FRONTEND=noninteractive
apt-get update -y
if ! apt-get install -y ca-certificates curl gnupg git openssl ufw jq openssh-server; then
  record_installed_packages
  die "Installing required system packages failed."
fi
record_installed_packages

if ! command -v docker >/dev/null 2>&1; then
  install -m 0755 -d /etc/apt/keyrings
  if [[ ! -e /etc/apt/keyrings/docker.asc ]]; then
    curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
    chmod a+r /etc/apt/keyrings/docker.asc
    manifest_set docker_apt_key_created true
  fi
  if [[ ! -e /etc/apt/sources.list.d/docker.sources ]]; then
    cat > /etc/apt/sources.list.d/docker.sources <<EOF
Types: deb
URIs: https://download.docker.com/linux/ubuntu
Suites: ${UBUNTU_CODENAME:-${VERSION_CODENAME}}
Components: stable
Architectures: ${ARCH}
Signed-By: /etc/apt/keyrings/docker.asc
EOF
    manifest_set docker_apt_source_created true
  fi
  apt-get update -y
  if ! apt-get install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin; then
    record_installed_packages
    die "Installing Docker packages failed."
  fi
  record_installed_packages
fi
systemctl enable --now docker
record_installed_packages

if [[ ! -f "$MANIFEST_DIR/images-before.txt" ]]; then
  docker image ls --no-trunc -q 2>/dev/null | sort -u > "$MANIFEST_DIR/images-before.txt" || : > "$MANIFEST_DIR/images-before.txt"
  docker volume ls -q 2>/dev/null | sort -u > "$MANIFEST_DIR/volumes-before.txt" || : > "$MANIFEST_DIR/volumes-before.txt"
  docker network ls -q 2>/dev/null | sort -u > "$MANIFEST_DIR/networks-before.txt" || : > "$MANIFEST_DIR/networks-before.txt"
fi

if [[ -z "${TELEGRAM_BOT_USERNAME:-}" ]]; then
  TELEGRAM_BOT_USERNAME=$(curl -fsS "https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/getMe" 2>/dev/null | jq -r '.result.username // empty' || true)
fi

PUBLIC_IP=$(curl -4fsS https://api.ipify.org 2>/dev/null || hostname -I | awk '{print $1}')
[[ -n "$PUBLIC_IP" ]] || die "Unable to determine server public IP."
PANEL_PORT="${PANEL_PORT:-443}"
ACCESS_MODE="${ACCESS_MODE:-ip}"
[[ "$PANEL_PORT" =~ ^[0-9]{1,5}$ ]] || die "Invalid PANEL_PORT."
PANEL_PORT_NUMBER=$((10#$PANEL_PORT))
(( PANEL_PORT_NUMBER >= 1 && PANEL_PORT_NUMBER <= 65535 && PANEL_PORT_NUMBER != 80 )) || die "PANEL_PORT must be between 1 and 65535 and cannot be 80 (reserved for HTTP/ACME)."
[[ "${ACCESS_MODE,,}" == ip || "${ACCESS_MODE,,}" == domain ]] || die "ACCESS_MODE must be ip or domain."

PUBLIC_SCHEME=https
if [[ "${ACCESS_MODE,,}" == domain ]]; then
  [[ -n "$DOMAIN_NAME" ]] || die "DOMAIN_NAME is required for domain access."
  [[ "$DOMAIN_NAME" =~ ^([a-zA-Z0-9]([a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?\.)+[A-Za-z]{2,63}$ ]] || die "Invalid DOMAIN_NAME."
  DOMAIN_IP=$(getent ahostsv4 "$DOMAIN_NAME" | awk 'NR==1 {print $1}')
  [[ -n "$DOMAIN_IP" ]] || die "DNS lookup failed for $DOMAIN_NAME."
  [[ "$DOMAIN_IP" == "$PUBLIC_IP" ]] || die "DNS $DOMAIN_NAME resolves to $DOMAIN_IP; expected $PUBLIC_IP."
  if [[ "$USE_LETSENCRYPT" == true ]]; then PUBLIC_SCHEME=https; else PUBLIC_SCHEME=http; fi
else
  ACCESS_MODE=ip
  DOMAIN_NAME=""
  USE_LETSENCRYPT=false
fi

mkdir -p "$INSTALL_DIR"
cd "$INSTALL_DIR"

TMP_DIR=$(mktemp -d)
trap 'rm -rf "$TMP_DIR"' EXIT
TAG=""
if [[ "$RELEASE_TAG" != latest ]]; then
  TAG="$RELEASE_TAG"
else
  RELEASE_METADATA="$TMP_DIR/latest-release.json"
  if curl -fsSL "https://api.github.com/repos/$GITHUB_REPOSITORY/releases/latest" -o "$RELEASE_METADATA" 2>/dev/null; then
    TAG=$(jq -r '.tag_name // empty' "$RELEASE_METADATA" 2>/dev/null || true)
  fi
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
if [[ -d "$INSTALL_DIR/scripts" ]]; then
  find "$INSTALL_DIR/scripts" -maxdepth 1 -type f -name '*.sh' -exec chmod 750 {} +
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
set_env_value PANEL_PORT "$PANEL_PORT"
set_env_value ACCESS_MODE "$ACCESS_MODE"
set_env_value DOMAIN_NAME "$DOMAIN_NAME"
set_env_value USE_LETSENCRYPT "$USE_LETSENCRYPT"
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
APP_NAME="$APP_NAME"
ACCESS_MODE=$ACCESS_MODE
PANEL_PORT=$PANEL_PORT
USE_LETSENCRYPT=$USE_LETSENCRYPT
DOMAIN_NAME=$DOMAIN_NAME
TELEGRAM_BOT_USERNAME=$TELEGRAM_BOT_USERNAME
TELEGRAM_BOT_TOKEN=$TELEGRAM_BOT_TOKEN
MAIN_OWNER_TELEGRAM_ID=$MAIN_OWNER_TELEGRAM_ID
ADMIN_SEED_EMAIL=$ADMIN_SEED_EMAIL
EOF
chmod 600 datingbot.conf

mkdir -p certbot/www certbot/conf nginx
if [[ "$ACCESS_MODE" == domain ]]; then
  if [[ "$USE_LETSENCRYPT" == true ]]; then
    cat > nginx/server.conf <<EOF
server {
    listen 80;
    server_name $DOMAIN_NAME;
    location /.well-known/acme-challenge/ { root /var/www/certbot; }
    location / { proxy_pass http://admin:3000; proxy_set_header Host \$host; proxy_set_header X-Forwarded-Proto \$scheme; }
}
EOF
  else
    cat > nginx/server.conf <<EOF
server {
    listen 80;
    listen $PANEL_PORT;
    server_name $DOMAIN_NAME;
    location /.well-known/acme-challenge/ { root /var/www/certbot; }
    location /api/v1/ { proxy_pass http://backend:4000; proxy_set_header Host \$host; proxy_set_header X-Forwarded-Proto \$scheme; proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for; }
    location /telegram/webhook { proxy_pass http://backend:4000/telegram/webhook; proxy_set_header Host \$host; proxy_set_header X-Forwarded-Proto \$scheme; }
    location /uploads/ { proxy_pass http://backend:4000/uploads/; }
    location /socket.io/ { proxy_pass http://backend:4000/socket.io/; proxy_http_version 1.1; proxy_set_header Upgrade \$http_upgrade; proxy_set_header Connection "upgrade"; }
    location / { proxy_pass http://admin:3000; proxy_set_header Host \$host; proxy_set_header X-Forwarded-Proto \$scheme; }
}
EOF
  fi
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
    volumes:
      - ./nginx/server.conf:/etc/nginx/conf.d/default.conf:ro
      - ./certbot/www:/var/www/certbot:ro
      - ./certbot/conf:/etc/letsencrypt:ro
      - ./certbot/conf:/selfsigned:ro
EOF

if [[ -z "$(manifest_get ufw_was_active)" ]]; then
  if ufw status 2>/dev/null | grep -q '^Status: active'; then
    manifest_set ufw_was_active true
  else
    manifest_set ufw_was_active false
  fi
fi
record_ufw_rule() {
  local rule=$1
  if ! ufw show added 2>/dev/null | grep -Fqx "ufw allow $rule"; then
    manifest_add firewall_rules_created "$rule"
  fi
  ufw allow "$rule" >/dev/null 2>&1 || true
}
record_ufw_rule OpenSSH
record_ufw_rule 80/tcp
record_ufw_rule "$PANEL_PORT/tcp"
ufw --force enable >/dev/null 2>&1 || true

COMPOSE_PROJECT=$(docker compose -f docker-compose.prod.yml -f docker-compose.override.yml config --format json 2>/dev/null | jq -r '.name // empty' || true)
[[ "$COMPOSE_PROJECT" =~ ^[a-z0-9][a-z0-9_-]*$ ]] || die "Unable to determine a safe Docker Compose project name."
manifest_set compose_project "$COMPOSE_PROJECT"

while IFS= read -r existing_container; do
  [[ -n "$existing_container" ]] || continue
  existing_service=$(docker inspect -f '{{ index .Config.Labels "com.docker.compose.service" }}' "$existing_container" 2>/dev/null || true)
  existing_name=$(docker inspect -f '{{.Name}}' "$existing_container" 2>/dev/null | sed 's#^/##' || true)
  existing_dir=$(docker inspect -f '{{ index .Config.Labels "com.docker.compose.project.working_dir" }}' "$existing_container" 2>/dev/null || true)
  case "$existing_service:$existing_name" in
    mongodb:nexora-mongodb|redis:nexora-redis|backend:nexora-backend|admin:nexora-admin|nginx:nexora-nginx|certbot:nexora-certbot) ;;
    *) die "Docker Compose project '$COMPOSE_PROJECT' contains an unexpected container '$existing_name'; refusing to modify it." ;;
  esac
  [[ -z "$existing_dir" || "$existing_dir" == "$INSTALL_DIR" ]] || die "Docker container '$existing_name' belongs to '$existing_dir', not '$INSTALL_DIR'."
done < <(docker ps -aq --filter "label=com.docker.compose.project=$COMPOSE_PROJECT" 2>/dev/null || true)

for service in mongodb redis backend admin nginx certbot; do
  expected_name="nexora-$service"
  if docker inspect "$expected_name" >/dev/null 2>&1; then
    existing_project=$(docker inspect -f '{{ index .Config.Labels "com.docker.compose.project" }}' "$expected_name" 2>/dev/null || true)
    existing_service=$(docker inspect -f '{{ index .Config.Labels "com.docker.compose.service" }}' "$expected_name" 2>/dev/null || true)
    existing_dir=$(docker inspect -f '{{ index .Config.Labels "com.docker.compose.project.working_dir" }}' "$expected_name" 2>/dev/null || true)
    [[ "$existing_project" == "$COMPOSE_PROJECT" && "$existing_service" == "$service" &&
       ( -z "$existing_dir" || "$existing_dir" == "$INSTALL_DIR" ) ]] ||
      die "A Docker container named '$expected_name' is not verifiably owned by this installation."
  fi
done

docker compose -f docker-compose.prod.yml -f docker-compose.override.yml up -d --build
record_compose_images
record_compose_storage

docker exec nexora-mongodb mongosh --quiet --eval 'try { rs.status().ok } catch (e) { rs.initiate({_id:"rs0",members:[{_id:0,host:"mongodb:27017"}]}) }' >/dev/null 2>&1 || true

if [[ "$ACCESS_MODE" == domain && "$USE_LETSENCRYPT" == true ]]; then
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
manifest_set install_state installed

for i in {1..30}; do
  if curl -fsS "http://127.0.0.1:${PANEL_PORT}/api/v1/health/live" >/dev/null 2>&1 || curl -fkSs "https://127.0.0.1:${PANEL_PORT}/api/v1/health/live" >/dev/null 2>&1; then
    break
  fi
  if [[ "$i" == 30 ]]; then
    die "Installation completed but health verification timed out."
  fi
  sleep 2
done

# Verify all expected containers before reporting a successful installation.
INSTALLATION_SERVICES_OK=true
service_summary() {
  local service=$1 container_id state health display
  container_id=$(docker compose -f docker-compose.prod.yml -f docker-compose.override.yml ps -q "$service" 2>/dev/null || true)
  if [[ -z "$container_id" ]]; then
    INSTALLATION_SERVICES_OK=false
    printf -v service_line '  %-18s %s' "$service" "MISSING"
    SERVICE_STATUS_OUTPUT+="$service_line"
    return
  fi

  state=$(docker inspect -f '{{.State.Status}}' "$container_id" 2>/dev/null || printf 'unknown')
  health=$(docker inspect -f '{{if .State.Health}}{{.State.Health.Status}}{{else}}none{{end}}' "$container_id" 2>/dev/null || printf 'unknown')
  if [[ "$state" != running ]]; then
    INSTALLATION_SERVICES_OK=false
    display="NOT RUNNING ($state)"
  elif [[ "$health" == unhealthy || "$health" == starting || "$health" == unknown ]]; then
    INSTALLATION_SERVICES_OK=false
    display="NOT READY ($health)"
  elif [[ "$health" == healthy ]]; then
    display="HEALTHY"
  else
    display="RUNNING"
  fi
  printf -v service_line '  %-18s %s' "$service" "$display"
  SERVICE_STATUS_OUTPUT+="$service_line"$'\n'
}

SERVICE_STATUS_OUTPUT=""
service_summary nginx
service_summary admin
service_summary backend
service_summary mongodb
service_summary redis
service_summary certbot

PANEL_HOST="${DOMAIN_NAME:-$PUBLIC_IP}"
PANEL_URL="$PUBLIC_SCHEME://$PANEL_HOST:$PANEL_PORT"
if [[ "$ACCESS_MODE" == domain && "$USE_LETSENCRYPT" == true ]]; then
  ACCESS_LABEL="Domain + Let's Encrypt HTTPS"
  HTTP_URL="http://$DOMAIN_NAME (redirects to HTTPS)"
  CERT_FILE="$INSTALL_DIR/certbot/conf/live/$DOMAIN_NAME/fullchain.pem"
elif [[ "$ACCESS_MODE" == domain ]]; then
  ACCESS_LABEL="Domain + HTTP"
  HTTP_URL="http://$DOMAIN_NAME:$PANEL_PORT"
  CERT_FILE=""
else
  ACCESS_LABEL="Public IP + self-signed HTTPS"
  HTTP_URL="Not configured"
  CERT_FILE=""
fi

CERT_STATUS="NOT CONFIGURED"
CERT_EXPIRY="N/A"
if [[ "$ACCESS_MODE" == ip ]]; then
  CERT_STATUS="SELF-SIGNED"
  CERT_FILE="$INSTALL_DIR/certbot/conf/selfsigned.crt"
elif [[ "$USE_LETSENCRYPT" == true ]]; then
  if [[ -s "$CERT_FILE" ]] && openssl x509 -in "$CERT_FILE" -noout >/dev/null 2>&1; then
    CERT_STATUS="ACTIVE (Let's Encrypt)"
    CERT_END_DATE=$(openssl x509 -in "$CERT_FILE" -noout -enddate | cut -d= -f2-)
    CERT_EXPIRY=$(date -d "$CERT_END_DATE" '+%Y-%m-%d %H:%M UTC' 2>/dev/null || printf '%s' "$CERT_END_DATE")
  else
    CERT_STATUS="MISSING / NOT VERIFIED"
    INSTALLATION_SERVICES_OK=false
  fi
fi

PANEL_HTTP_STATUS="UNVERIFIED"
if [[ "$ACCESS_MODE" == domain && "$USE_LETSENCRYPT" == true ]]; then
  PANEL_HTTP_STATUS=$(curl -kfsS -o /dev/null -w '%{http_code}' --resolve "$DOMAIN_NAME:$PANEL_PORT:127.0.0.1" "$PANEL_URL/login" 2>/dev/null || printf 'FAILED')
else
  PANEL_HTTP_STATUS=$(curl -kfsS -o /dev/null -w '%{http_code}' "$PANEL_URL/login" 2>/dev/null || printf 'FAILED')
fi
if [[ ! "$PANEL_HTTP_STATUS" =~ ^2[0-9][0-9]$ ]]; then
  INSTALLATION_SERVICES_OK=false
fi

printf '\n'
printf '%s\n' '============================================================'
printf '                 %s INSTALLATION SUMMARY\n' "$APP_NAME"
printf '%s\n' '============================================================'
if [[ "$INSTALLATION_SERVICES_OK" == true ]]; then
  printf '  Installation Status : SUCCESS\n'
else
  printf '  Installation Status : WARNING - CHECK REQUIRED\n'
fi
printf '\n'
printf '  Application Name    : %s\n' "$APP_NAME"
printf '  Access Mode         : %s\n' "$ACCESS_LABEL"
if [[ "$ACCESS_MODE" == domain ]]; then
  printf '  Domain              : %s\n' "$DOMAIN_NAME"
else
  printf '  Public IP           : %s\n' "$PUBLIC_IP"
fi
printf '  Panel Port          : %s/tcp\n' "$PANEL_PORT"
printf '  Panel URL           : %s\n' "$PANEL_URL"
printf '  HTTP Access         : %s\n' "$HTTP_URL"
printf '  Panel HTTP Status   : %s (/login)\n' "$PANEL_HTTP_STATUS"
printf '  SSL Certificate     : %s\n' "$CERT_STATUS"
printf '  SSL Expiration      : %s\n' "$CERT_EXPIRY"
printf '\n'
printf '  Docker Services:\n'
printf '%s\n' "$SERVICE_STATUS_OUTPUT"
printf '\n'
printf '  Install Directory   : %s\n' "$INSTALL_DIR"
printf '  Admin Credentials   : %s/.admin-credentials\n' "$INSTALL_DIR"
printf '%s\n' '============================================================'
if [[ "$INSTALLATION_SERVICES_OK" == true ]]; then
  printf '  %s has been installed successfully!\n' "$APP_NAME"
  printf '  Open the Panel URL above to access your admin panel.\n'
  exit 0
fi

printf '  Installation finished with warnings. Review the service\n'
printf '  statuses above and run: docker compose -f %s/docker-compose.prod.yml ps\n' "$INSTALL_DIR"
exit 1
\n'
    return
  fi

  state=$(docker inspect -f '{{.State.Status}}' "$container_id" 2>/dev/null || printf 'unknown')
  health=$(docker inspect -f '{{if .State.Health}}{{.State.Health.Status}}{{else}}none{{end}}' "$container_id" 2>/dev/null || printf 'unknown')
  if [[ "$state" != running ]]; then
    INSTALLATION_SERVICES_OK=false
    display="NOT RUNNING ($state)"
  elif [[ "$health" == unhealthy || "$health" == starting || "$health" == unknown ]]; then
    INSTALLATION_SERVICES_OK=false
    display="NOT READY ($health)"
  elif [[ "$health" == healthy ]]; then
    display="HEALTHY"
  else
    display="RUNNING"
  fi
  SERVICE_STATUS_OUTPUT+=$(printf '  %-18s %s\n' "$service" "$display")
}

SERVICE_STATUS_OUTPUT=""
service_summary nginx
service_summary admin
service_summary backend
service_summary mongodb
service_summary redis
service_summary certbot

PANEL_HOST="${DOMAIN_NAME:-$PUBLIC_IP}"
PANEL_URL="$PUBLIC_SCHEME://$PANEL_HOST:$PANEL_PORT"
if [[ "$ACCESS_MODE" == domain && "$USE_LETSENCRYPT" == true ]]; then
  ACCESS_LABEL="Domain + Let's Encrypt HTTPS"
  HTTP_URL="http://$DOMAIN_NAME (redirects to HTTPS)"
  CERT_FILE="$INSTALL_DIR/certbot/conf/live/$DOMAIN_NAME/fullchain.pem"
elif [[ "$ACCESS_MODE" == domain ]]; then
  ACCESS_LABEL="Domain + HTTP"
  HTTP_URL="http://$DOMAIN_NAME:$PANEL_PORT"
  CERT_FILE=""
else
  ACCESS_LABEL="Public IP + self-signed HTTPS"
  HTTP_URL="Not configured"
  CERT_FILE=""
fi

CERT_STATUS="NOT CONFIGURED"
CERT_EXPIRY="N/A"
if [[ "$ACCESS_MODE" == ip ]]; then
  CERT_STATUS="SELF-SIGNED"
  CERT_FILE="$INSTALL_DIR/certbot/conf/selfsigned.crt"
elif [[ "$USE_LETSENCRYPT" == true ]]; then
  if [[ -s "$CERT_FILE" ]] && openssl x509 -in "$CERT_FILE" -noout >/dev/null 2>&1; then
    CERT_STATUS="ACTIVE (Let's Encrypt)"
    CERT_END_DATE=$(openssl x509 -in "$CERT_FILE" -noout -enddate | cut -d= -f2-)
    CERT_EXPIRY=$(date -d "$CERT_END_DATE" '+%Y-%m-%d %H:%M UTC' 2>/dev/null || printf '%s' "$CERT_END_DATE")
  else
    CERT_STATUS="MISSING / NOT VERIFIED"
    INSTALLATION_SERVICES_OK=false
  fi
fi

PANEL_HTTP_STATUS="UNVERIFIED"
if [[ "$ACCESS_MODE" == domain && "$USE_LETSENCRYPT" == true ]]; then
  PANEL_HTTP_STATUS=$(curl -kfsS -o /dev/null -w '%{http_code}' --resolve "$DOMAIN_NAME:$PANEL_PORT:127.0.0.1" "$PANEL_URL/login" 2>/dev/null || printf 'FAILED')
else
  PANEL_HTTP_STATUS=$(curl -kfsS -o /dev/null -w '%{http_code}' "$PANEL_URL/login" 2>/dev/null || printf 'FAILED')
fi
if [[ ! "$PANEL_HTTP_STATUS" =~ ^2[0-9][0-9]$ ]]; then
  INSTALLATION_SERVICES_OK=false
fi

printf '\n'
printf '%s\n' '============================================================'
printf '                 %s INSTALLATION SUMMARY\n' "$APP_NAME"
printf '%s\n' '============================================================'
if [[ "$INSTALLATION_SERVICES_OK" == true ]]; then
  printf '  Installation Status : SUCCESS\n'
else
  printf '  Installation Status : WARNING - CHECK REQUIRED\n'
fi
printf '\n'
printf '  Application Name    : %s\n' "$APP_NAME"
printf '  Access Mode         : %s\n' "$ACCESS_LABEL"
if [[ "$ACCESS_MODE" == domain ]]; then
  printf '  Domain              : %s\n' "$DOMAIN_NAME"
else
  printf '  Public IP           : %s\n' "$PUBLIC_IP"
fi
printf '  Panel Port          : %s/tcp\n' "$PANEL_PORT"
printf '  Panel URL           : %s\n' "$PANEL_URL"
printf '  HTTP Access         : %s\n' "$HTTP_URL"
printf '  Panel HTTP Status   : %s (/login)\n' "$PANEL_HTTP_STATUS"
printf '  SSL Certificate     : %s\n' "$CERT_STATUS"
printf '  SSL Expiration      : %s\n' "$CERT_EXPIRY"
printf '\n'
printf '  Docker Services:\n'
printf '%s\n' "$SERVICE_STATUS_OUTPUT"
printf '\n'
printf '  Install Directory   : %s\n' "$INSTALL_DIR"
printf '  Admin Credentials   : %s/.admin-credentials\n' "$INSTALL_DIR"
printf '%s\n' '============================================================'
if [[ "$INSTALLATION_SERVICES_OK" == true ]]; then
  printf '  %s has been installed successfully!\n' "$APP_NAME"
  printf '  Open the Panel URL above to access your admin panel.\n'
  exit 0
fi

printf '  Installation finished with warnings. Review the service\n'
printf '  statuses above and run: docker compose -f %s/docker-compose.prod.yml ps\n' "$INSTALL_DIR"
exit 1
\n'
}

SERVICE_STATUS_OUTPUT=""
service_summary nginx
service_summary admin
service_summary backend
service_summary mongodb
service_summary redis
service_summary certbot

PANEL_HOST="${DOMAIN_NAME:-$PUBLIC_IP}"
PANEL_URL="$PUBLIC_SCHEME://$PANEL_HOST:$PANEL_PORT"
if [[ "$ACCESS_MODE" == domain && "$USE_LETSENCRYPT" == true ]]; then
  ACCESS_LABEL="Domain + Let's Encrypt HTTPS"
  HTTP_URL="http://$DOMAIN_NAME (redirects to HTTPS)"
  CERT_FILE="$INSTALL_DIR/certbot/conf/live/$DOMAIN_NAME/fullchain.pem"
elif [[ "$ACCESS_MODE" == domain ]]; then
  ACCESS_LABEL="Domain + HTTP"
  HTTP_URL="http://$DOMAIN_NAME:$PANEL_PORT"
  CERT_FILE=""
else
  ACCESS_LABEL="Public IP + self-signed HTTPS"
  HTTP_URL="Not configured"
  CERT_FILE=""
fi

CERT_STATUS="NOT CONFIGURED"
CERT_EXPIRY="N/A"
if [[ "$ACCESS_MODE" == ip ]]; then
  CERT_STATUS="SELF-SIGNED"
  CERT_FILE="$INSTALL_DIR/certbot/conf/selfsigned.crt"
elif [[ "$USE_LETSENCRYPT" == true ]]; then
  if [[ -s "$CERT_FILE" ]] && openssl x509 -in "$CERT_FILE" -noout >/dev/null 2>&1; then
    CERT_STATUS="ACTIVE (Let's Encrypt)"
    CERT_END_DATE=$(openssl x509 -in "$CERT_FILE" -noout -enddate | cut -d= -f2-)
    CERT_EXPIRY=$(date -d "$CERT_END_DATE" '+%Y-%m-%d %H:%M UTC' 2>/dev/null || printf '%s' "$CERT_END_DATE")
  else
    CERT_STATUS="MISSING / NOT VERIFIED"
    INSTALLATION_SERVICES_OK=false
  fi
fi

PANEL_HTTP_STATUS="UNVERIFIED"
if [[ "$ACCESS_MODE" == domain && "$USE_LETSENCRYPT" == true ]]; then
  PANEL_HTTP_STATUS=$(curl -kfsS -o /dev/null -w '%{http_code}' --resolve "$DOMAIN_NAME:$PANEL_PORT:127.0.0.1" "$PANEL_URL/login" 2>/dev/null || printf 'FAILED')
else
  PANEL_HTTP_STATUS=$(curl -kfsS -o /dev/null -w '%{http_code}' "$PANEL_URL/login" 2>/dev/null || printf 'FAILED')
fi
if [[ ! "$PANEL_HTTP_STATUS" =~ ^2[0-9][0-9]$ ]]; then
  INSTALLATION_SERVICES_OK=false
fi

printf '\n'
printf '%s\n' '============================================================'
printf '                 %s INSTALLATION SUMMARY\n' "$APP_NAME"
printf '%s\n' '============================================================'
if [[ "$INSTALLATION_SERVICES_OK" == true ]]; then
  printf '  Installation Status : SUCCESS\n'
else
  printf '  Installation Status : WARNING - CHECK REQUIRED\n'
fi
printf '\n'
printf '  Application Name    : %s\n' "$APP_NAME"
printf '  Access Mode         : %s\n' "$ACCESS_LABEL"
if [[ "$ACCESS_MODE" == domain ]]; then
  printf '  Domain              : %s\n' "$DOMAIN_NAME"
else
  printf '  Public IP           : %s\n' "$PUBLIC_IP"
fi
printf '  Panel Port          : %s/tcp\n' "$PANEL_PORT"
printf '  Panel URL           : %s\n' "$PANEL_URL"
printf '  HTTP Access         : %s\n' "$HTTP_URL"
printf '  Panel HTTP Status   : %s (/login)\n' "$PANEL_HTTP_STATUS"
printf '  SSL Certificate     : %s\n' "$CERT_STATUS"
printf '  SSL Expiration      : %s\n' "$CERT_EXPIRY"
printf '\n'
printf '  Docker Services:\n'
printf '%s\n' "$SERVICE_STATUS_OUTPUT"
printf '\n'
printf '  Install Directory   : %s\n' "$INSTALL_DIR"
printf '  Admin Credentials   : %s/.admin-credentials\n' "$INSTALL_DIR"
printf '%s\n' '============================================================'
if [[ "$INSTALLATION_SERVICES_OK" == true ]]; then
  printf '  %s has been installed successfully!\n' "$APP_NAME"
  printf '  Open the Panel URL above to access your admin panel.\n'
  exit 0
fi

printf '  Installation finished with warnings. Review the service\n'
printf '  statuses above and run: docker compose -f %s/docker-compose.prod.yml ps\n' "$INSTALL_DIR"
exit 1
\n'
    return
  fi

  state=$(docker inspect -f '{{.State.Status}}' "$container_id" 2>/dev/null || printf 'unknown')
  health=$(docker inspect -f '{{if .State.Health}}{{.State.Health.Status}}{{else}}none{{end}}' "$container_id" 2>/dev/null || printf 'unknown')
  if [[ "$state" != running ]]; then
    INSTALLATION_SERVICES_OK=false
    display="NOT RUNNING ($state)"
  elif [[ "$health" == unhealthy || "$health" == starting || "$health" == unknown ]]; then
    INSTALLATION_SERVICES_OK=false
    display="NOT READY ($health)"
  elif [[ "$health" == healthy ]]; then
    display="HEALTHY"
  else
    display="RUNNING"
  fi
  SERVICE_STATUS_OUTPUT+=$(printf '  %-18s %s' "$service" "$display")
}

SERVICE_STATUS_OUTPUT=""
service_summary nginx
service_summary admin
service_summary backend
service_summary mongodb
service_summary redis
service_summary certbot

PANEL_HOST="${DOMAIN_NAME:-$PUBLIC_IP}"
PANEL_URL="$PUBLIC_SCHEME://$PANEL_HOST:$PANEL_PORT"
if [[ "$ACCESS_MODE" == domain && "$USE_LETSENCRYPT" == true ]]; then
  ACCESS_LABEL="Domain + Let's Encrypt HTTPS"
  HTTP_URL="http://$DOMAIN_NAME (redirects to HTTPS)"
  CERT_FILE="$INSTALL_DIR/certbot/conf/live/$DOMAIN_NAME/fullchain.pem"
elif [[ "$ACCESS_MODE" == domain ]]; then
  ACCESS_LABEL="Domain + HTTP"
  HTTP_URL="http://$DOMAIN_NAME:$PANEL_PORT"
  CERT_FILE=""
else
  ACCESS_LABEL="Public IP + self-signed HTTPS"
  HTTP_URL="Not configured"
  CERT_FILE=""
fi

CERT_STATUS="NOT CONFIGURED"
CERT_EXPIRY="N/A"
if [[ "$ACCESS_MODE" == ip ]]; then
  CERT_STATUS="SELF-SIGNED"
  CERT_FILE="$INSTALL_DIR/certbot/conf/selfsigned.crt"
elif [[ "$USE_LETSENCRYPT" == true ]]; then
  if [[ -s "$CERT_FILE" ]] && openssl x509 -in "$CERT_FILE" -noout >/dev/null 2>&1; then
    CERT_STATUS="ACTIVE (Let's Encrypt)"
    CERT_END_DATE=$(openssl x509 -in "$CERT_FILE" -noout -enddate | cut -d= -f2-)
    CERT_EXPIRY=$(date -d "$CERT_END_DATE" '+%Y-%m-%d %H:%M UTC' 2>/dev/null || printf '%s' "$CERT_END_DATE")
  else
    CERT_STATUS="MISSING / NOT VERIFIED"
    INSTALLATION_SERVICES_OK=false
  fi
fi

PANEL_HTTP_STATUS="UNVERIFIED"
if [[ "$ACCESS_MODE" == domain && "$USE_LETSENCRYPT" == true ]]; then
  PANEL_HTTP_STATUS=$(curl -kfsS -o /dev/null -w '%{http_code}' --resolve "$DOMAIN_NAME:$PANEL_PORT:127.0.0.1" "$PANEL_URL/login" 2>/dev/null || printf 'FAILED')
else
  PANEL_HTTP_STATUS=$(curl -kfsS -o /dev/null -w '%{http_code}' "$PANEL_URL/login" 2>/dev/null || printf 'FAILED')
fi
if [[ ! "$PANEL_HTTP_STATUS" =~ ^2[0-9][0-9]$ ]]; then
  INSTALLATION_SERVICES_OK=false
fi

printf '\n'
printf '%s\n' '============================================================'
printf '                 %s INSTALLATION SUMMARY\n' "$APP_NAME"
printf '%s\n' '============================================================'
if [[ "$INSTALLATION_SERVICES_OK" == true ]]; then
  printf '  Installation Status : SUCCESS\n'
else
  printf '  Installation Status : WARNING - CHECK REQUIRED\n'
fi
printf '\n'
printf '  Application Name    : %s\n' "$APP_NAME"
printf '  Access Mode         : %s\n' "$ACCESS_LABEL"
if [[ "$ACCESS_MODE" == domain ]]; then
  printf '  Domain              : %s\n' "$DOMAIN_NAME"
else
  printf '  Public IP           : %s\n' "$PUBLIC_IP"
fi
printf '  Panel Port          : %s/tcp\n' "$PANEL_PORT"
printf '  Panel URL           : %s\n' "$PANEL_URL"
printf '  HTTP Access         : %s\n' "$HTTP_URL"
printf '  Panel HTTP Status   : %s (/login)\n' "$PANEL_HTTP_STATUS"
printf '  SSL Certificate     : %s\n' "$CERT_STATUS"
printf '  SSL Expiration      : %s\n' "$CERT_EXPIRY"
printf '\n'
printf '  Docker Services:\n'
printf '%s\n' "$SERVICE_STATUS_OUTPUT"
printf '\n'
printf '  Install Directory   : %s\n' "$INSTALL_DIR"
printf '  Admin Credentials   : %s/.admin-credentials\n' "$INSTALL_DIR"
printf '%s\n' '============================================================'
if [[ "$INSTALLATION_SERVICES_OK" == true ]]; then
  printf '  %s has been installed successfully!\n' "$APP_NAME"
  printf '  Open the Panel URL above to access your admin panel.\n'
  exit 0
fi

printf '  Installation finished with warnings. Review the service\n'
printf '  statuses above and run: docker compose -f %s/docker-compose.prod.yml ps\n' "$INSTALL_DIR"
exit 1
\n'
}

SERVICE_STATUS_OUTPUT=""
service_summary nginx
service_summary admin
service_summary backend
service_summary mongodb
service_summary redis
service_summary certbot

PANEL_HOST="${DOMAIN_NAME:-$PUBLIC_IP}"
PANEL_URL="$PUBLIC_SCHEME://$PANEL_HOST:$PANEL_PORT"
if [[ "$ACCESS_MODE" == domain && "$USE_LETSENCRYPT" == true ]]; then
  ACCESS_LABEL="Domain + Let's Encrypt HTTPS"
  HTTP_URL="http://$DOMAIN_NAME (redirects to HTTPS)"
  CERT_FILE="$INSTALL_DIR/certbot/conf/live/$DOMAIN_NAME/fullchain.pem"
elif [[ "$ACCESS_MODE" == domain ]]; then
  ACCESS_LABEL="Domain + HTTP"
  HTTP_URL="http://$DOMAIN_NAME:$PANEL_PORT"
  CERT_FILE=""
else
  ACCESS_LABEL="Public IP + self-signed HTTPS"
  HTTP_URL="Not configured"
  CERT_FILE=""
fi

CERT_STATUS="NOT CONFIGURED"
CERT_EXPIRY="N/A"
if [[ "$ACCESS_MODE" == ip ]]; then
  CERT_STATUS="SELF-SIGNED"
  CERT_FILE="$INSTALL_DIR/certbot/conf/selfsigned.crt"
elif [[ "$USE_LETSENCRYPT" == true ]]; then
  if [[ -s "$CERT_FILE" ]] && openssl x509 -in "$CERT_FILE" -noout >/dev/null 2>&1; then
    CERT_STATUS="ACTIVE (Let's Encrypt)"
    CERT_END_DATE=$(openssl x509 -in "$CERT_FILE" -noout -enddate | cut -d= -f2-)
    CERT_EXPIRY=$(date -d "$CERT_END_DATE" '+%Y-%m-%d %H:%M UTC' 2>/dev/null || printf '%s' "$CERT_END_DATE")
  else
    CERT_STATUS="MISSING / NOT VERIFIED"
    INSTALLATION_SERVICES_OK=false
  fi
fi

PANEL_HTTP_STATUS="UNVERIFIED"
if [[ "$ACCESS_MODE" == domain && "$USE_LETSENCRYPT" == true ]]; then
  PANEL_HTTP_STATUS=$(curl -kfsS -o /dev/null -w '%{http_code}' --resolve "$DOMAIN_NAME:$PANEL_PORT:127.0.0.1" "$PANEL_URL/login" 2>/dev/null || printf 'FAILED')
else
  PANEL_HTTP_STATUS=$(curl -kfsS -o /dev/null -w '%{http_code}' "$PANEL_URL/login" 2>/dev/null || printf 'FAILED')
fi
if [[ ! "$PANEL_HTTP_STATUS" =~ ^2[0-9][0-9]$ ]]; then
  INSTALLATION_SERVICES_OK=false
fi

printf '\n'
printf '%s\n' '============================================================'
printf '                 %s INSTALLATION SUMMARY\n' "$APP_NAME"
printf '%s\n' '============================================================'
if [[ "$INSTALLATION_SERVICES_OK" == true ]]; then
  printf '  Installation Status : SUCCESS\n'
else
  printf '  Installation Status : WARNING - CHECK REQUIRED\n'
fi
printf '\n'
printf '  Application Name    : %s\n' "$APP_NAME"
printf '  Access Mode         : %s\n' "$ACCESS_LABEL"
if [[ "$ACCESS_MODE" == domain ]]; then
  printf '  Domain              : %s\n' "$DOMAIN_NAME"
else
  printf '  Public IP           : %s\n' "$PUBLIC_IP"
fi
printf '  Panel Port          : %s/tcp\n' "$PANEL_PORT"
printf '  Panel URL           : %s\n' "$PANEL_URL"
printf '  HTTP Access         : %s\n' "$HTTP_URL"
printf '  Panel HTTP Status   : %s (/login)\n' "$PANEL_HTTP_STATUS"
printf '  SSL Certificate     : %s\n' "$CERT_STATUS"
printf '  SSL Expiration      : %s\n' "$CERT_EXPIRY"
printf '\n'
printf '  Docker Services:\n'
printf '%s\n' "$SERVICE_STATUS_OUTPUT"
printf '\n'
printf '  Install Directory   : %s\n' "$INSTALL_DIR"
printf '  Admin Credentials   : %s/.admin-credentials\n' "$INSTALL_DIR"
printf '%s\n' '============================================================'
if [[ "$INSTALLATION_SERVICES_OK" == true ]]; then
  printf '  %s has been installed successfully!\n' "$APP_NAME"
  printf '  Open the Panel URL above to access your admin panel.\n'
  exit 0
fi

printf '  Installation finished with warnings. Review the service\n'
printf '  statuses above and run: docker compose -f %s/docker-compose.prod.yml ps\n' "$INSTALL_DIR"
exit 1
\n'
    return
  fi

  state=$(docker inspect -f '{{.State.Status}}' "$container_id" 2>/dev/null || printf 'unknown')
  health=$(docker inspect -f '{{if .State.Health}}{{.State.Health.Status}}{{else}}none{{end}}' "$container_id" 2>/dev/null || printf 'unknown')
  if [[ "$state" != running ]]; then
    INSTALLATION_SERVICES_OK=false
    display="NOT RUNNING ($state)"
  elif [[ "$health" == unhealthy || "$health" == starting || "$health" == unknown ]]; then
    INSTALLATION_SERVICES_OK=false
    display="NOT READY ($health)"
  elif [[ "$health" == healthy ]]; then
    display="HEALTHY"
  else
    display="RUNNING"
  fi
  SERVICE_STATUS_OUTPUT+=$(printf '  %-18s %s' "$service" "$display")
}

SERVICE_STATUS_OUTPUT=""
service_summary nginx
service_summary admin
service_summary backend
service_summary mongodb
service_summary redis
service_summary certbot

PANEL_HOST="${DOMAIN_NAME:-$PUBLIC_IP}"
PANEL_URL="$PUBLIC_SCHEME://$PANEL_HOST:$PANEL_PORT"
if [[ "$ACCESS_MODE" == domain && "$USE_LETSENCRYPT" == true ]]; then
  ACCESS_LABEL="Domain + Let's Encrypt HTTPS"
  HTTP_URL="http://$DOMAIN_NAME (redirects to HTTPS)"
  CERT_FILE="$INSTALL_DIR/certbot/conf/live/$DOMAIN_NAME/fullchain.pem"
elif [[ "$ACCESS_MODE" == domain ]]; then
  ACCESS_LABEL="Domain + HTTP"
  HTTP_URL="http://$DOMAIN_NAME:$PANEL_PORT"
  CERT_FILE=""
else
  ACCESS_LABEL="Public IP + self-signed HTTPS"
  HTTP_URL="Not configured"
  CERT_FILE=""
fi

CERT_STATUS="NOT CONFIGURED"
CERT_EXPIRY="N/A"
if [[ "$ACCESS_MODE" == ip ]]; then
  CERT_STATUS="SELF-SIGNED"
  CERT_FILE="$INSTALL_DIR/certbot/conf/selfsigned.crt"
elif [[ "$USE_LETSENCRYPT" == true ]]; then
  if [[ -s "$CERT_FILE" ]] && openssl x509 -in "$CERT_FILE" -noout >/dev/null 2>&1; then
    CERT_STATUS="ACTIVE (Let's Encrypt)"
    CERT_END_DATE=$(openssl x509 -in "$CERT_FILE" -noout -enddate | cut -d= -f2-)
    CERT_EXPIRY=$(date -d "$CERT_END_DATE" '+%Y-%m-%d %H:%M UTC' 2>/dev/null || printf '%s' "$CERT_END_DATE")
  else
    CERT_STATUS="MISSING / NOT VERIFIED"
    INSTALLATION_SERVICES_OK=false
  fi
fi

PANEL_HTTP_STATUS="UNVERIFIED"
if [[ "$ACCESS_MODE" == domain && "$USE_LETSENCRYPT" == true ]]; then
  PANEL_HTTP_STATUS=$(curl -kfsS -o /dev/null -w '%{http_code}' --resolve "$DOMAIN_NAME:$PANEL_PORT:127.0.0.1" "$PANEL_URL/login" 2>/dev/null || printf 'FAILED')
else
  PANEL_HTTP_STATUS=$(curl -kfsS -o /dev/null -w '%{http_code}' "$PANEL_URL/login" 2>/dev/null || printf 'FAILED')
fi
if [[ ! "$PANEL_HTTP_STATUS" =~ ^2[0-9][0-9]$ ]]; then
  INSTALLATION_SERVICES_OK=false
fi

printf '\n'
printf '%s\n' '============================================================'
printf '                 %s INSTALLATION SUMMARY\n' "$APP_NAME"
printf '%s\n' '============================================================'
if [[ "$INSTALLATION_SERVICES_OK" == true ]]; then
  printf '  Installation Status : SUCCESS\n'
else
  printf '  Installation Status : WARNING - CHECK REQUIRED\n'
fi
printf '\n'
printf '  Application Name    : %s\n' "$APP_NAME"
printf '  Access Mode         : %s\n' "$ACCESS_LABEL"
if [[ "$ACCESS_MODE" == domain ]]; then
  printf '  Domain              : %s\n' "$DOMAIN_NAME"
else
  printf '  Public IP           : %s\n' "$PUBLIC_IP"
fi
printf '  Panel Port          : %s/tcp\n' "$PANEL_PORT"
printf '  Panel URL           : %s\n' "$PANEL_URL"
printf '  HTTP Access         : %s\n' "$HTTP_URL"
printf '  Panel HTTP Status   : %s (/login)\n' "$PANEL_HTTP_STATUS"
printf '  SSL Certificate     : %s\n' "$CERT_STATUS"
printf '  SSL Expiration      : %s\n' "$CERT_EXPIRY"
printf '\n'
printf '  Docker Services:\n'
printf '%s\n' "$SERVICE_STATUS_OUTPUT"
printf '\n'
printf '  Install Directory   : %s\n' "$INSTALL_DIR"
printf '  Admin Credentials   : %s/.admin-credentials\n' "$INSTALL_DIR"
printf '%s\n' '============================================================'
if [[ "$INSTALLATION_SERVICES_OK" == true ]]; then
  printf '  %s has been installed successfully!\n' "$APP_NAME"
  printf '  Open the Panel URL above to access your admin panel.\n'
  exit 0
fi

printf '  Installation finished with warnings. Review the service\n'
printf '  statuses above and run: docker compose -f %s/docker-compose.prod.yml ps\n' "$INSTALL_DIR"
exit 1
\n'
    return
  fi

  state=$(docker inspect -f '{{.State.Status}}' "$container_id" 2>/dev/null || printf 'unknown')
  health=$(docker inspect -f '{{if .State.Health}}{{.State.Health.Status}}{{else}}none{{end}}' "$container_id" 2>/dev/null || printf 'unknown')
  if [[ "$state" != running ]]; then
    INSTALLATION_SERVICES_OK=false
    display="NOT RUNNING ($state)"
  elif [[ "$health" == unhealthy || "$health" == starting || "$health" == unknown ]]; then
    INSTALLATION_SERVICES_OK=false
    display="NOT READY ($health)"
  elif [[ "$health" == healthy ]]; then
    display="HEALTHY"
  else
    display="RUNNING"
  fi
  SERVICE_STATUS_OUTPUT+=$(printf '  %-18s %s\n' "$service" "$display")
}

SERVICE_STATUS_OUTPUT=""
service_summary nginx
service_summary admin
service_summary backend
service_summary mongodb
service_summary redis
service_summary certbot

PANEL_HOST="${DOMAIN_NAME:-$PUBLIC_IP}"
PANEL_URL="$PUBLIC_SCHEME://$PANEL_HOST:$PANEL_PORT"
if [[ "$ACCESS_MODE" == domain && "$USE_LETSENCRYPT" == true ]]; then
  ACCESS_LABEL="Domain + Let's Encrypt HTTPS"
  HTTP_URL="http://$DOMAIN_NAME (redirects to HTTPS)"
  CERT_FILE="$INSTALL_DIR/certbot/conf/live/$DOMAIN_NAME/fullchain.pem"
elif [[ "$ACCESS_MODE" == domain ]]; then
  ACCESS_LABEL="Domain + HTTP"
  HTTP_URL="http://$DOMAIN_NAME:$PANEL_PORT"
  CERT_FILE=""
else
  ACCESS_LABEL="Public IP + self-signed HTTPS"
  HTTP_URL="Not configured"
  CERT_FILE=""
fi

CERT_STATUS="NOT CONFIGURED"
CERT_EXPIRY="N/A"
if [[ "$ACCESS_MODE" == ip ]]; then
  CERT_STATUS="SELF-SIGNED"
  CERT_FILE="$INSTALL_DIR/certbot/conf/selfsigned.crt"
elif [[ "$USE_LETSENCRYPT" == true ]]; then
  if [[ -s "$CERT_FILE" ]] && openssl x509 -in "$CERT_FILE" -noout >/dev/null 2>&1; then
    CERT_STATUS="ACTIVE (Let's Encrypt)"
    CERT_END_DATE=$(openssl x509 -in "$CERT_FILE" -noout -enddate | cut -d= -f2-)
    CERT_EXPIRY=$(date -d "$CERT_END_DATE" '+%Y-%m-%d %H:%M UTC' 2>/dev/null || printf '%s' "$CERT_END_DATE")
  else
    CERT_STATUS="MISSING / NOT VERIFIED"
    INSTALLATION_SERVICES_OK=false
  fi
fi

PANEL_HTTP_STATUS="UNVERIFIED"
if [[ "$ACCESS_MODE" == domain && "$USE_LETSENCRYPT" == true ]]; then
  PANEL_HTTP_STATUS=$(curl -kfsS -o /dev/null -w '%{http_code}' --resolve "$DOMAIN_NAME:$PANEL_PORT:127.0.0.1" "$PANEL_URL/login" 2>/dev/null || printf 'FAILED')
else
  PANEL_HTTP_STATUS=$(curl -kfsS -o /dev/null -w '%{http_code}' "$PANEL_URL/login" 2>/dev/null || printf 'FAILED')
fi
if [[ ! "$PANEL_HTTP_STATUS" =~ ^2[0-9][0-9]$ ]]; then
  INSTALLATION_SERVICES_OK=false
fi

printf '\n'
printf '%s\n' '============================================================'
printf '                 %s INSTALLATION SUMMARY\n' "$APP_NAME"
printf '%s\n' '============================================================'
if [[ "$INSTALLATION_SERVICES_OK" == true ]]; then
  printf '  Installation Status : SUCCESS\n'
else
  printf '  Installation Status : WARNING - CHECK REQUIRED\n'
fi
printf '\n'
printf '  Application Name    : %s\n' "$APP_NAME"
printf '  Access Mode         : %s\n' "$ACCESS_LABEL"
if [[ "$ACCESS_MODE" == domain ]]; then
  printf '  Domain              : %s\n' "$DOMAIN_NAME"
else
  printf '  Public IP           : %s\n' "$PUBLIC_IP"
fi
printf '  Panel Port          : %s/tcp\n' "$PANEL_PORT"
printf '  Panel URL           : %s\n' "$PANEL_URL"
printf '  HTTP Access         : %s\n' "$HTTP_URL"
printf '  Panel HTTP Status   : %s (/login)\n' "$PANEL_HTTP_STATUS"
printf '  SSL Certificate     : %s\n' "$CERT_STATUS"
printf '  SSL Expiration      : %s\n' "$CERT_EXPIRY"
printf '\n'
printf '  Docker Services:\n'
printf '%s\n' "$SERVICE_STATUS_OUTPUT"
printf '\n'
printf '  Install Directory   : %s\n' "$INSTALL_DIR"
printf '  Admin Credentials   : %s/.admin-credentials\n' "$INSTALL_DIR"
printf '%s\n' '============================================================'
if [[ "$INSTALLATION_SERVICES_OK" == true ]]; then
  printf '  %s has been installed successfully!\n' "$APP_NAME"
  printf '  Open the Panel URL above to access your admin panel.\n'
  exit 0
fi

printf '  Installation finished with warnings. Review the service\n'
printf '  statuses above and run: docker compose -f %s/docker-compose.prod.yml ps\n' "$INSTALL_DIR"
exit 1
\n'
}

SERVICE_STATUS_OUTPUT=""
service_summary nginx
service_summary admin
service_summary backend
service_summary mongodb
service_summary redis
service_summary certbot

PANEL_HOST="${DOMAIN_NAME:-$PUBLIC_IP}"
PANEL_URL="$PUBLIC_SCHEME://$PANEL_HOST:$PANEL_PORT"
if [[ "$ACCESS_MODE" == domain && "$USE_LETSENCRYPT" == true ]]; then
  ACCESS_LABEL="Domain + Let's Encrypt HTTPS"
  HTTP_URL="http://$DOMAIN_NAME (redirects to HTTPS)"
  CERT_FILE="$INSTALL_DIR/certbot/conf/live/$DOMAIN_NAME/fullchain.pem"
elif [[ "$ACCESS_MODE" == domain ]]; then
  ACCESS_LABEL="Domain + HTTP"
  HTTP_URL="http://$DOMAIN_NAME:$PANEL_PORT"
  CERT_FILE=""
else
  ACCESS_LABEL="Public IP + self-signed HTTPS"
  HTTP_URL="Not configured"
  CERT_FILE=""
fi

CERT_STATUS="NOT CONFIGURED"
CERT_EXPIRY="N/A"
if [[ "$ACCESS_MODE" == ip ]]; then
  CERT_STATUS="SELF-SIGNED"
  CERT_FILE="$INSTALL_DIR/certbot/conf/selfsigned.crt"
elif [[ "$USE_LETSENCRYPT" == true ]]; then
  if [[ -s "$CERT_FILE" ]] && openssl x509 -in "$CERT_FILE" -noout >/dev/null 2>&1; then
    CERT_STATUS="ACTIVE (Let's Encrypt)"
    CERT_END_DATE=$(openssl x509 -in "$CERT_FILE" -noout -enddate | cut -d= -f2-)
    CERT_EXPIRY=$(date -d "$CERT_END_DATE" '+%Y-%m-%d %H:%M UTC' 2>/dev/null || printf '%s' "$CERT_END_DATE")
  else
    CERT_STATUS="MISSING / NOT VERIFIED"
    INSTALLATION_SERVICES_OK=false
  fi
fi

PANEL_HTTP_STATUS="UNVERIFIED"
if [[ "$ACCESS_MODE" == domain && "$USE_LETSENCRYPT" == true ]]; then
  PANEL_HTTP_STATUS=$(curl -kfsS -o /dev/null -w '%{http_code}' --resolve "$DOMAIN_NAME:$PANEL_PORT:127.0.0.1" "$PANEL_URL/login" 2>/dev/null || printf 'FAILED')
else
  PANEL_HTTP_STATUS=$(curl -kfsS -o /dev/null -w '%{http_code}' "$PANEL_URL/login" 2>/dev/null || printf 'FAILED')
fi
if [[ ! "$PANEL_HTTP_STATUS" =~ ^2[0-9][0-9]$ ]]; then
  INSTALLATION_SERVICES_OK=false
fi

printf '\n'
printf '%s\n' '============================================================'
printf '                 %s INSTALLATION SUMMARY\n' "$APP_NAME"
printf '%s\n' '============================================================'
if [[ "$INSTALLATION_SERVICES_OK" == true ]]; then
  printf '  Installation Status : SUCCESS\n'
else
  printf '  Installation Status : WARNING - CHECK REQUIRED\n'
fi
printf '\n'
printf '  Application Name    : %s\n' "$APP_NAME"
printf '  Access Mode         : %s\n' "$ACCESS_LABEL"
if [[ "$ACCESS_MODE" == domain ]]; then
  printf '  Domain              : %s\n' "$DOMAIN_NAME"
else
  printf '  Public IP           : %s\n' "$PUBLIC_IP"
fi
printf '  Panel Port          : %s/tcp\n' "$PANEL_PORT"
printf '  Panel URL           : %s\n' "$PANEL_URL"
printf '  HTTP Access         : %s\n' "$HTTP_URL"
printf '  Panel HTTP Status   : %s (/login)\n' "$PANEL_HTTP_STATUS"
printf '  SSL Certificate     : %s\n' "$CERT_STATUS"
printf '  SSL Expiration      : %s\n' "$CERT_EXPIRY"
printf '\n'
printf '  Docker Services:\n'
printf '%s\n' "$SERVICE_STATUS_OUTPUT"
printf '\n'
printf '  Install Directory   : %s\n' "$INSTALL_DIR"
printf '  Admin Credentials   : %s/.admin-credentials\n' "$INSTALL_DIR"
printf '%s\n' '============================================================'
if [[ "$INSTALLATION_SERVICES_OK" == true ]]; then
  printf '  %s has been installed successfully!\n' "$APP_NAME"
  printf '  Open the Panel URL above to access your admin panel.\n'
  exit 0
fi

printf '  Installation finished with warnings. Review the service\n'
printf '  statuses above and run: docker compose -f %s/docker-compose.prod.yml ps\n' "$INSTALL_DIR"
exit 1
\n'
    return
  fi

  state=$(docker inspect -f '{{.State.Status}}' "$container_id" 2>/dev/null || printf 'unknown')
  health=$(docker inspect -f '{{if .State.Health}}{{.State.Health.Status}}{{else}}none{{end}}' "$container_id" 2>/dev/null || printf 'unknown')
  if [[ "$state" != running ]]; then
    INSTALLATION_SERVICES_OK=false
    display="NOT RUNNING ($state)"
  elif [[ "$health" == unhealthy || "$health" == starting || "$health" == unknown ]]; then
    INSTALLATION_SERVICES_OK=false
    display="NOT READY ($health)"
  elif [[ "$health" == healthy ]]; then
    display="HEALTHY"
  else
    display="RUNNING"
  fi
  SERVICE_STATUS_OUTPUT+=$(printf '  %-18s %s' "$service" "$display")
}

SERVICE_STATUS_OUTPUT=""
service_summary nginx
service_summary admin
service_summary backend
service_summary mongodb
service_summary redis
service_summary certbot

PANEL_HOST="${DOMAIN_NAME:-$PUBLIC_IP}"
PANEL_URL="$PUBLIC_SCHEME://$PANEL_HOST:$PANEL_PORT"
if [[ "$ACCESS_MODE" == domain && "$USE_LETSENCRYPT" == true ]]; then
  ACCESS_LABEL="Domain + Let's Encrypt HTTPS"
  HTTP_URL="http://$DOMAIN_NAME (redirects to HTTPS)"
  CERT_FILE="$INSTALL_DIR/certbot/conf/live/$DOMAIN_NAME/fullchain.pem"
elif [[ "$ACCESS_MODE" == domain ]]; then
  ACCESS_LABEL="Domain + HTTP"
  HTTP_URL="http://$DOMAIN_NAME:$PANEL_PORT"
  CERT_FILE=""
else
  ACCESS_LABEL="Public IP + self-signed HTTPS"
  HTTP_URL="Not configured"
  CERT_FILE=""
fi

CERT_STATUS="NOT CONFIGURED"
CERT_EXPIRY="N/A"
if [[ "$ACCESS_MODE" == ip ]]; then
  CERT_STATUS="SELF-SIGNED"
  CERT_FILE="$INSTALL_DIR/certbot/conf/selfsigned.crt"
elif [[ "$USE_LETSENCRYPT" == true ]]; then
  if [[ -s "$CERT_FILE" ]] && openssl x509 -in "$CERT_FILE" -noout >/dev/null 2>&1; then
    CERT_STATUS="ACTIVE (Let's Encrypt)"
    CERT_END_DATE=$(openssl x509 -in "$CERT_FILE" -noout -enddate | cut -d= -f2-)
    CERT_EXPIRY=$(date -d "$CERT_END_DATE" '+%Y-%m-%d %H:%M UTC' 2>/dev/null || printf '%s' "$CERT_END_DATE")
  else
    CERT_STATUS="MISSING / NOT VERIFIED"
    INSTALLATION_SERVICES_OK=false
  fi
fi

PANEL_HTTP_STATUS="UNVERIFIED"
if [[ "$ACCESS_MODE" == domain && "$USE_LETSENCRYPT" == true ]]; then
  PANEL_HTTP_STATUS=$(curl -kfsS -o /dev/null -w '%{http_code}' --resolve "$DOMAIN_NAME:$PANEL_PORT:127.0.0.1" "$PANEL_URL/login" 2>/dev/null || printf 'FAILED')
else
  PANEL_HTTP_STATUS=$(curl -kfsS -o /dev/null -w '%{http_code}' "$PANEL_URL/login" 2>/dev/null || printf 'FAILED')
fi
if [[ ! "$PANEL_HTTP_STATUS" =~ ^2[0-9][0-9]$ ]]; then
  INSTALLATION_SERVICES_OK=false
fi

printf '\n'
printf '%s\n' '============================================================'
printf '                 %s INSTALLATION SUMMARY\n' "$APP_NAME"
printf '%s\n' '============================================================'
if [[ "$INSTALLATION_SERVICES_OK" == true ]]; then
  printf '  Installation Status : SUCCESS\n'
else
  printf '  Installation Status : WARNING - CHECK REQUIRED\n'
fi
printf '\n'
printf '  Application Name    : %s\n' "$APP_NAME"
printf '  Access Mode         : %s\n' "$ACCESS_LABEL"
if [[ "$ACCESS_MODE" == domain ]]; then
  printf '  Domain              : %s\n' "$DOMAIN_NAME"
else
  printf '  Public IP           : %s\n' "$PUBLIC_IP"
fi
printf '  Panel Port          : %s/tcp\n' "$PANEL_PORT"
printf '  Panel URL           : %s\n' "$PANEL_URL"
printf '  HTTP Access         : %s\n' "$HTTP_URL"
printf '  Panel HTTP Status   : %s (/login)\n' "$PANEL_HTTP_STATUS"
printf '  SSL Certificate     : %s\n' "$CERT_STATUS"
printf '  SSL Expiration      : %s\n' "$CERT_EXPIRY"
printf '\n'
printf '  Docker Services:\n'
printf '%s\n' "$SERVICE_STATUS_OUTPUT"
printf '\n'
printf '  Install Directory   : %s\n' "$INSTALL_DIR"
printf '  Admin Credentials   : %s/.admin-credentials\n' "$INSTALL_DIR"
printf '%s\n' '============================================================'
if [[ "$INSTALLATION_SERVICES_OK" == true ]]; then
  printf '  %s has been installed successfully!\n' "$APP_NAME"
  printf '  Open the Panel URL above to access your admin panel.\n'
  exit 0
fi

printf '  Installation finished with warnings. Review the service\n'
printf '  statuses above and run: docker compose -f %s/docker-compose.prod.yml ps\n' "$INSTALL_DIR"
exit 1
\n'
}

SERVICE_STATUS_OUTPUT=""
service_summary nginx
service_summary admin
service_summary backend
service_summary mongodb
service_summary redis
service_summary certbot

PANEL_HOST="${DOMAIN_NAME:-$PUBLIC_IP}"
PANEL_URL="$PUBLIC_SCHEME://$PANEL_HOST:$PANEL_PORT"
if [[ "$ACCESS_MODE" == domain && "$USE_LETSENCRYPT" == true ]]; then
  ACCESS_LABEL="Domain + Let's Encrypt HTTPS"
  HTTP_URL="http://$DOMAIN_NAME (redirects to HTTPS)"
  CERT_FILE="$INSTALL_DIR/certbot/conf/live/$DOMAIN_NAME/fullchain.pem"
elif [[ "$ACCESS_MODE" == domain ]]; then
  ACCESS_LABEL="Domain + HTTP"
  HTTP_URL="http://$DOMAIN_NAME:$PANEL_PORT"
  CERT_FILE=""
else
  ACCESS_LABEL="Public IP + self-signed HTTPS"
  HTTP_URL="Not configured"
  CERT_FILE=""
fi

CERT_STATUS="NOT CONFIGURED"
CERT_EXPIRY="N/A"
if [[ "$ACCESS_MODE" == ip ]]; then
  CERT_STATUS="SELF-SIGNED"
  CERT_FILE="$INSTALL_DIR/certbot/conf/selfsigned.crt"
elif [[ "$USE_LETSENCRYPT" == true ]]; then
  if [[ -s "$CERT_FILE" ]] && openssl x509 -in "$CERT_FILE" -noout >/dev/null 2>&1; then
    CERT_STATUS="ACTIVE (Let's Encrypt)"
    CERT_END_DATE=$(openssl x509 -in "$CERT_FILE" -noout -enddate | cut -d= -f2-)
    CERT_EXPIRY=$(date -d "$CERT_END_DATE" '+%Y-%m-%d %H:%M UTC' 2>/dev/null || printf '%s' "$CERT_END_DATE")
  else
    CERT_STATUS="MISSING / NOT VERIFIED"
    INSTALLATION_SERVICES_OK=false
  fi
fi

PANEL_HTTP_STATUS="UNVERIFIED"
if [[ "$ACCESS_MODE" == domain && "$USE_LETSENCRYPT" == true ]]; then
  PANEL_HTTP_STATUS=$(curl -kfsS -o /dev/null -w '%{http_code}' --resolve "$DOMAIN_NAME:$PANEL_PORT:127.0.0.1" "$PANEL_URL/login" 2>/dev/null || printf 'FAILED')
else
  PANEL_HTTP_STATUS=$(curl -kfsS -o /dev/null -w '%{http_code}' "$PANEL_URL/login" 2>/dev/null || printf 'FAILED')
fi
if [[ ! "$PANEL_HTTP_STATUS" =~ ^2[0-9][0-9]$ ]]; then
  INSTALLATION_SERVICES_OK=false
fi

printf '\n'
printf '%s\n' '============================================================'
printf '                 %s INSTALLATION SUMMARY\n' "$APP_NAME"
printf '%s\n' '============================================================'
if [[ "$INSTALLATION_SERVICES_OK" == true ]]; then
  printf '  Installation Status : SUCCESS\n'
else
  printf '  Installation Status : WARNING - CHECK REQUIRED\n'
fi
printf '\n'
printf '  Application Name    : %s\n' "$APP_NAME"
printf '  Access Mode         : %s\n' "$ACCESS_LABEL"
if [[ "$ACCESS_MODE" == domain ]]; then
  printf '  Domain              : %s\n' "$DOMAIN_NAME"
else
  printf '  Public IP           : %s\n' "$PUBLIC_IP"
fi
printf '  Panel Port          : %s/tcp\n' "$PANEL_PORT"
printf '  Panel URL           : %s\n' "$PANEL_URL"
printf '  HTTP Access         : %s\n' "$HTTP_URL"
printf '  Panel HTTP Status   : %s (/login)\n' "$PANEL_HTTP_STATUS"
printf '  SSL Certificate     : %s\n' "$CERT_STATUS"
printf '  SSL Expiration      : %s\n' "$CERT_EXPIRY"
printf '\n'
printf '  Docker Services:\n'
printf '%s\n' "$SERVICE_STATUS_OUTPUT"
printf '\n'
printf '  Install Directory   : %s\n' "$INSTALL_DIR"
printf '  Admin Credentials   : %s/.admin-credentials\n' "$INSTALL_DIR"
printf '%s\n' '============================================================'
if [[ "$INSTALLATION_SERVICES_OK" == true ]]; then
  printf '  %s has been installed successfully!\n' "$APP_NAME"
  printf '  Open the Panel URL above to access your admin panel.\n'
  exit 0
fi

printf '  Installation finished with warnings. Review the service\n'
printf '  statuses above and run: docker compose -f %s/docker-compose.prod.yml ps\n' "$INSTALL_DIR"
exit 1
\n'
}

SERVICE_STATUS_OUTPUT=""
service_summary nginx
service_summary admin
service_summary backend
service_summary mongodb
service_summary redis
service_summary certbot

PANEL_HOST="${DOMAIN_NAME:-$PUBLIC_IP}"
PANEL_URL="$PUBLIC_SCHEME://$PANEL_HOST:$PANEL_PORT"
if [[ "$ACCESS_MODE" == domain && "$USE_LETSENCRYPT" == true ]]; then
  ACCESS_LABEL="Domain + Let's Encrypt HTTPS"
  HTTP_URL="http://$DOMAIN_NAME (redirects to HTTPS)"
  CERT_FILE="$INSTALL_DIR/certbot/conf/live/$DOMAIN_NAME/fullchain.pem"
elif [[ "$ACCESS_MODE" == domain ]]; then
  ACCESS_LABEL="Domain + HTTP"
  HTTP_URL="http://$DOMAIN_NAME:$PANEL_PORT"
  CERT_FILE=""
else
  ACCESS_LABEL="Public IP + self-signed HTTPS"
  HTTP_URL="Not configured"
  CERT_FILE=""
fi

CERT_STATUS="NOT CONFIGURED"
CERT_EXPIRY="N/A"
if [[ "$ACCESS_MODE" == ip ]]; then
  CERT_STATUS="SELF-SIGNED"
  CERT_FILE="$INSTALL_DIR/certbot/conf/selfsigned.crt"
elif [[ "$USE_LETSENCRYPT" == true ]]; then
  if [[ -s "$CERT_FILE" ]] && openssl x509 -in "$CERT_FILE" -noout >/dev/null 2>&1; then
    CERT_STATUS="ACTIVE (Let's Encrypt)"
    CERT_END_DATE=$(openssl x509 -in "$CERT_FILE" -noout -enddate | cut -d= -f2-)
    CERT_EXPIRY=$(date -d "$CERT_END_DATE" '+%Y-%m-%d %H:%M UTC' 2>/dev/null || printf '%s' "$CERT_END_DATE")
  else
    CERT_STATUS="MISSING / NOT VERIFIED"
    INSTALLATION_SERVICES_OK=false
  fi
fi

PANEL_HTTP_STATUS="UNVERIFIED"
if [[ "$ACCESS_MODE" == domain && "$USE_LETSENCRYPT" == true ]]; then
  PANEL_HTTP_STATUS=$(curl -kfsS -o /dev/null -w '%{http_code}' --resolve "$DOMAIN_NAME:$PANEL_PORT:127.0.0.1" "$PANEL_URL/login" 2>/dev/null || printf 'FAILED')
else
  PANEL_HTTP_STATUS=$(curl -kfsS -o /dev/null -w '%{http_code}' "$PANEL_URL/login" 2>/dev/null || printf 'FAILED')
fi
if [[ ! "$PANEL_HTTP_STATUS" =~ ^2[0-9][0-9]$ ]]; then
  INSTALLATION_SERVICES_OK=false
fi

printf '\n'
printf '%s\n' '============================================================'
printf '                 %s INSTALLATION SUMMARY\n' "$APP_NAME"
printf '%s\n' '============================================================'
if [[ "$INSTALLATION_SERVICES_OK" == true ]]; then
  printf '  Installation Status : SUCCESS\n'
else
  printf '  Installation Status : WARNING - CHECK REQUIRED\n'
fi
printf '\n'
printf '  Application Name    : %s\n' "$APP_NAME"
printf '  Access Mode         : %s\n' "$ACCESS_LABEL"
if [[ "$ACCESS_MODE" == domain ]]; then
  printf '  Domain              : %s\n' "$DOMAIN_NAME"
else
  printf '  Public IP           : %s\n' "$PUBLIC_IP"
fi
printf '  Panel Port          : %s/tcp\n' "$PANEL_PORT"
printf '  Panel URL           : %s\n' "$PANEL_URL"
printf '  HTTP Access         : %s\n' "$HTTP_URL"
printf '  Panel HTTP Status   : %s (/login)\n' "$PANEL_HTTP_STATUS"
printf '  SSL Certificate     : %s\n' "$CERT_STATUS"
printf '  SSL Expiration      : %s\n' "$CERT_EXPIRY"
printf '\n'
printf '  Docker Services:\n'
printf '%s\n' "$SERVICE_STATUS_OUTPUT"
printf '\n'
printf '  Install Directory   : %s\n' "$INSTALL_DIR"
printf '  Admin Credentials   : %s/.admin-credentials\n' "$INSTALL_DIR"
printf '%s\n' '============================================================'
if [[ "$INSTALLATION_SERVICES_OK" == true ]]; then
  printf '  %s has been installed successfully!\n' "$APP_NAME"
  printf '  Open the Panel URL above to access your admin panel.\n'
  exit 0
fi

printf '  Installation finished with warnings. Review the service\n'
printf '  statuses above and run: docker compose -f %s/docker-compose.prod.yml ps\n' "$INSTALL_DIR"
exit 1
\n'
    return
  fi

  state=$(docker inspect -f '{{.State.Status}}' "$container_id" 2>/dev/null || printf 'unknown')
  health=$(docker inspect -f '{{if .State.Health}}{{.State.Health.Status}}{{else}}none{{end}}' "$container_id" 2>/dev/null || printf 'unknown')
  if [[ "$state" != running ]]; then
    INSTALLATION_SERVICES_OK=false
    display="NOT RUNNING ($state)"
  elif [[ "$health" == unhealthy || "$health" == starting || "$health" == unknown ]]; then
    INSTALLATION_SERVICES_OK=false
    display="NOT READY ($health)"
  elif [[ "$health" == healthy ]]; then
    display="HEALTHY"
  else
    display="RUNNING"
  fi
  SERVICE_STATUS_OUTPUT+=$(printf '  %-18s %s\n' "$service" "$display")
}

SERVICE_STATUS_OUTPUT=""
service_summary nginx
service_summary admin
service_summary backend
service_summary mongodb
service_summary redis
service_summary certbot

PANEL_HOST="${DOMAIN_NAME:-$PUBLIC_IP}"
PANEL_URL="$PUBLIC_SCHEME://$PANEL_HOST:$PANEL_PORT"
if [[ "$ACCESS_MODE" == domain && "$USE_LETSENCRYPT" == true ]]; then
  ACCESS_LABEL="Domain + Let's Encrypt HTTPS"
  HTTP_URL="http://$DOMAIN_NAME (redirects to HTTPS)"
  CERT_FILE="$INSTALL_DIR/certbot/conf/live/$DOMAIN_NAME/fullchain.pem"
elif [[ "$ACCESS_MODE" == domain ]]; then
  ACCESS_LABEL="Domain + HTTP"
  HTTP_URL="http://$DOMAIN_NAME:$PANEL_PORT"
  CERT_FILE=""
else
  ACCESS_LABEL="Public IP + self-signed HTTPS"
  HTTP_URL="Not configured"
  CERT_FILE=""
fi

CERT_STATUS="NOT CONFIGURED"
CERT_EXPIRY="N/A"
if [[ "$ACCESS_MODE" == ip ]]; then
  CERT_STATUS="SELF-SIGNED"
  CERT_FILE="$INSTALL_DIR/certbot/conf/selfsigned.crt"
elif [[ "$USE_LETSENCRYPT" == true ]]; then
  if [[ -s "$CERT_FILE" ]] && openssl x509 -in "$CERT_FILE" -noout >/dev/null 2>&1; then
    CERT_STATUS="ACTIVE (Let's Encrypt)"
    CERT_END_DATE=$(openssl x509 -in "$CERT_FILE" -noout -enddate | cut -d= -f2-)
    CERT_EXPIRY=$(date -d "$CERT_END_DATE" '+%Y-%m-%d %H:%M UTC' 2>/dev/null || printf '%s' "$CERT_END_DATE")
  else
    CERT_STATUS="MISSING / NOT VERIFIED"
    INSTALLATION_SERVICES_OK=false
  fi
fi

PANEL_HTTP_STATUS="UNVERIFIED"
if [[ "$ACCESS_MODE" == domain && "$USE_LETSENCRYPT" == true ]]; then
  PANEL_HTTP_STATUS=$(curl -kfsS -o /dev/null -w '%{http_code}' --resolve "$DOMAIN_NAME:$PANEL_PORT:127.0.0.1" "$PANEL_URL/login" 2>/dev/null || printf 'FAILED')
else
  PANEL_HTTP_STATUS=$(curl -kfsS -o /dev/null -w '%{http_code}' "$PANEL_URL/login" 2>/dev/null || printf 'FAILED')
fi
if [[ ! "$PANEL_HTTP_STATUS" =~ ^2[0-9][0-9]$ ]]; then
  INSTALLATION_SERVICES_OK=false
fi

printf '\n'
printf '%s\n' '============================================================'
printf '                 %s INSTALLATION SUMMARY\n' "$APP_NAME"
printf '%s\n' '============================================================'
if [[ "$INSTALLATION_SERVICES_OK" == true ]]; then
  printf '  Installation Status : SUCCESS\n'
else
  printf '  Installation Status : WARNING - CHECK REQUIRED\n'
fi
printf '\n'
printf '  Application Name    : %s\n' "$APP_NAME"
printf '  Access Mode         : %s\n' "$ACCESS_LABEL"
if [[ "$ACCESS_MODE" == domain ]]; then
  printf '  Domain              : %s\n' "$DOMAIN_NAME"
else
  printf '  Public IP           : %s\n' "$PUBLIC_IP"
fi
printf '  Panel Port          : %s/tcp\n' "$PANEL_PORT"
printf '  Panel URL           : %s\n' "$PANEL_URL"
printf '  HTTP Access         : %s\n' "$HTTP_URL"
printf '  Panel HTTP Status   : %s (/login)\n' "$PANEL_HTTP_STATUS"
printf '  SSL Certificate     : %s\n' "$CERT_STATUS"
printf '  SSL Expiration      : %s\n' "$CERT_EXPIRY"
printf '\n'
printf '  Docker Services:\n'
printf '%s\n' "$SERVICE_STATUS_OUTPUT"
printf '\n'
printf '  Install Directory   : %s\n' "$INSTALL_DIR"
printf '  Admin Credentials   : %s/.admin-credentials\n' "$INSTALL_DIR"
printf '%s\n' '============================================================'
if [[ "$INSTALLATION_SERVICES_OK" == true ]]; then
  printf '  %s has been installed successfully!\n' "$APP_NAME"
  printf '  Open the Panel URL above to access your admin panel.\n'
  exit 0
fi

printf '  Installation finished with warnings. Review the service\n'
printf '  statuses above and run: docker compose -f %s/docker-compose.prod.yml ps\n' "$INSTALL_DIR"
exit 1
\n'
}

SERVICE_STATUS_OUTPUT=""
service_summary nginx
service_summary admin
service_summary backend
service_summary mongodb
service_summary redis
service_summary certbot

PANEL_HOST="${DOMAIN_NAME:-$PUBLIC_IP}"
PANEL_URL="$PUBLIC_SCHEME://$PANEL_HOST:$PANEL_PORT"
if [[ "$ACCESS_MODE" == domain && "$USE_LETSENCRYPT" == true ]]; then
  ACCESS_LABEL="Domain + Let's Encrypt HTTPS"
  HTTP_URL="http://$DOMAIN_NAME (redirects to HTTPS)"
  CERT_FILE="$INSTALL_DIR/certbot/conf/live/$DOMAIN_NAME/fullchain.pem"
elif [[ "$ACCESS_MODE" == domain ]]; then
  ACCESS_LABEL="Domain + HTTP"
  HTTP_URL="http://$DOMAIN_NAME:$PANEL_PORT"
  CERT_FILE=""
else
  ACCESS_LABEL="Public IP + self-signed HTTPS"
  HTTP_URL="Not configured"
  CERT_FILE=""
fi

CERT_STATUS="NOT CONFIGURED"
CERT_EXPIRY="N/A"
if [[ "$ACCESS_MODE" == ip ]]; then
  CERT_STATUS="SELF-SIGNED"
  CERT_FILE="$INSTALL_DIR/certbot/conf/selfsigned.crt"
elif [[ "$USE_LETSENCRYPT" == true ]]; then
  if [[ -s "$CERT_FILE" ]] && openssl x509 -in "$CERT_FILE" -noout >/dev/null 2>&1; then
    CERT_STATUS="ACTIVE (Let's Encrypt)"
    CERT_END_DATE=$(openssl x509 -in "$CERT_FILE" -noout -enddate | cut -d= -f2-)
    CERT_EXPIRY=$(date -d "$CERT_END_DATE" '+%Y-%m-%d %H:%M UTC' 2>/dev/null || printf '%s' "$CERT_END_DATE")
  else
    CERT_STATUS="MISSING / NOT VERIFIED"
    INSTALLATION_SERVICES_OK=false
  fi
fi

PANEL_HTTP_STATUS="UNVERIFIED"
if [[ "$ACCESS_MODE" == domain && "$USE_LETSENCRYPT" == true ]]; then
  PANEL_HTTP_STATUS=$(curl -kfsS -o /dev/null -w '%{http_code}' --resolve "$DOMAIN_NAME:$PANEL_PORT:127.0.0.1" "$PANEL_URL/login" 2>/dev/null || printf 'FAILED')
else
  PANEL_HTTP_STATUS=$(curl -kfsS -o /dev/null -w '%{http_code}' "$PANEL_URL/login" 2>/dev/null || printf 'FAILED')
fi
if [[ ! "$PANEL_HTTP_STATUS" =~ ^2[0-9][0-9]$ ]]; then
  INSTALLATION_SERVICES_OK=false
fi

printf '\n'
printf '%s\n' '============================================================'
printf '                 %s INSTALLATION SUMMARY\n' "$APP_NAME"
printf '%s\n' '============================================================'
if [[ "$INSTALLATION_SERVICES_OK" == true ]]; then
  printf '  Installation Status : SUCCESS\n'
else
  printf '  Installation Status : WARNING - CHECK REQUIRED\n'
fi
printf '\n'
printf '  Application Name    : %s\n' "$APP_NAME"
printf '  Access Mode         : %s\n' "$ACCESS_LABEL"
if [[ "$ACCESS_MODE" == domain ]]; then
  printf '  Domain              : %s\n' "$DOMAIN_NAME"
else
  printf '  Public IP           : %s\n' "$PUBLIC_IP"
fi
printf '  Panel Port          : %s/tcp\n' "$PANEL_PORT"
printf '  Panel URL           : %s\n' "$PANEL_URL"
printf '  HTTP Access         : %s\n' "$HTTP_URL"
printf '  Panel HTTP Status   : %s (/login)\n' "$PANEL_HTTP_STATUS"
printf '  SSL Certificate     : %s\n' "$CERT_STATUS"
printf '  SSL Expiration      : %s\n' "$CERT_EXPIRY"
printf '\n'
printf '  Docker Services:\n'
printf '%s\n' "$SERVICE_STATUS_OUTPUT"
printf '\n'
printf '  Install Directory   : %s\n' "$INSTALL_DIR"
printf '  Admin Credentials   : %s/.admin-credentials\n' "$INSTALL_DIR"
printf '%s\n' '============================================================'
if [[ "$INSTALLATION_SERVICES_OK" == true ]]; then
  printf '  %s has been installed successfully!\n' "$APP_NAME"
  printf '  Open the Panel URL above to access your admin panel.\n'
  exit 0
fi

printf '  Installation finished with warnings. Review the service\n'
printf '  statuses above and run: docker compose -f %s/docker-compose.prod.yml ps\n' "$INSTALL_DIR"
exit 1
\n'
    return
  fi

  state=$(docker inspect -f '{{.State.Status}}' "$container_id" 2>/dev/null || printf 'unknown')
  health=$(docker inspect -f '{{if .State.Health}}{{.State.Health.Status}}{{else}}none{{end}}' "$container_id" 2>/dev/null || printf 'unknown')
  if [[ "$state" != running ]]; then
    INSTALLATION_SERVICES_OK=false
    display="NOT RUNNING ($state)"
  elif [[ "$health" == unhealthy || "$health" == starting || "$health" == unknown ]]; then
    INSTALLATION_SERVICES_OK=false
    display="NOT READY ($health)"
  elif [[ "$health" == healthy ]]; then
    display="HEALTHY"
  else
    display="RUNNING"
  fi
  SERVICE_STATUS_OUTPUT+=$(printf '  %-18s %s' "$service" "$display")
}

SERVICE_STATUS_OUTPUT=""
service_summary nginx
service_summary admin
service_summary backend
service_summary mongodb
service_summary redis
service_summary certbot

PANEL_HOST="${DOMAIN_NAME:-$PUBLIC_IP}"
PANEL_URL="$PUBLIC_SCHEME://$PANEL_HOST:$PANEL_PORT"
if [[ "$ACCESS_MODE" == domain && "$USE_LETSENCRYPT" == true ]]; then
  ACCESS_LABEL="Domain + Let's Encrypt HTTPS"
  HTTP_URL="http://$DOMAIN_NAME (redirects to HTTPS)"
  CERT_FILE="$INSTALL_DIR/certbot/conf/live/$DOMAIN_NAME/fullchain.pem"
elif [[ "$ACCESS_MODE" == domain ]]; then
  ACCESS_LABEL="Domain + HTTP"
  HTTP_URL="http://$DOMAIN_NAME:$PANEL_PORT"
  CERT_FILE=""
else
  ACCESS_LABEL="Public IP + self-signed HTTPS"
  HTTP_URL="Not configured"
  CERT_FILE=""
fi

CERT_STATUS="NOT CONFIGURED"
CERT_EXPIRY="N/A"
if [[ "$ACCESS_MODE" == ip ]]; then
  CERT_STATUS="SELF-SIGNED"
  CERT_FILE="$INSTALL_DIR/certbot/conf/selfsigned.crt"
elif [[ "$USE_LETSENCRYPT" == true ]]; then
  if [[ -s "$CERT_FILE" ]] && openssl x509 -in "$CERT_FILE" -noout >/dev/null 2>&1; then
    CERT_STATUS="ACTIVE (Let's Encrypt)"
    CERT_END_DATE=$(openssl x509 -in "$CERT_FILE" -noout -enddate | cut -d= -f2-)
    CERT_EXPIRY=$(date -d "$CERT_END_DATE" '+%Y-%m-%d %H:%M UTC' 2>/dev/null || printf '%s' "$CERT_END_DATE")
  else
    CERT_STATUS="MISSING / NOT VERIFIED"
    INSTALLATION_SERVICES_OK=false
  fi
fi

PANEL_HTTP_STATUS="UNVERIFIED"
if [[ "$ACCESS_MODE" == domain && "$USE_LETSENCRYPT" == true ]]; then
  PANEL_HTTP_STATUS=$(curl -kfsS -o /dev/null -w '%{http_code}' --resolve "$DOMAIN_NAME:$PANEL_PORT:127.0.0.1" "$PANEL_URL/login" 2>/dev/null || printf 'FAILED')
else
  PANEL_HTTP_STATUS=$(curl -kfsS -o /dev/null -w '%{http_code}' "$PANEL_URL/login" 2>/dev/null || printf 'FAILED')
fi
if [[ ! "$PANEL_HTTP_STATUS" =~ ^2[0-9][0-9]$ ]]; then
  INSTALLATION_SERVICES_OK=false
fi

printf '\n'
printf '%s\n' '============================================================'
printf '                 %s INSTALLATION SUMMARY\n' "$APP_NAME"
printf '%s\n' '============================================================'
if [[ "$INSTALLATION_SERVICES_OK" == true ]]; then
  printf '  Installation Status : SUCCESS\n'
else
  printf '  Installation Status : WARNING - CHECK REQUIRED\n'
fi
printf '\n'
printf '  Application Name    : %s\n' "$APP_NAME"
printf '  Access Mode         : %s\n' "$ACCESS_LABEL"
if [[ "$ACCESS_MODE" == domain ]]; then
  printf '  Domain              : %s\n' "$DOMAIN_NAME"
else
  printf '  Public IP           : %s\n' "$PUBLIC_IP"
fi
printf '  Panel Port          : %s/tcp\n' "$PANEL_PORT"
printf '  Panel URL           : %s\n' "$PANEL_URL"
printf '  HTTP Access         : %s\n' "$HTTP_URL"
printf '  Panel HTTP Status   : %s (/login)\n' "$PANEL_HTTP_STATUS"
printf '  SSL Certificate     : %s\n' "$CERT_STATUS"
printf '  SSL Expiration      : %s\n' "$CERT_EXPIRY"
printf '\n'
printf '  Docker Services:\n'
printf '%s\n' "$SERVICE_STATUS_OUTPUT"
printf '\n'
printf '  Install Directory   : %s\n' "$INSTALL_DIR"
printf '  Admin Credentials   : %s/.admin-credentials\n' "$INSTALL_DIR"
printf '%s\n' '============================================================'
if [[ "$INSTALLATION_SERVICES_OK" == true ]]; then
  printf '  %s has been installed successfully!\n' "$APP_NAME"
  printf '  Open the Panel URL above to access your admin panel.\n'
  exit 0
fi

printf '  Installation finished with warnings. Review the service\n'
printf '  statuses above and run: docker compose -f %s/docker-compose.prod.yml ps\n' "$INSTALL_DIR"
exit 1
\n'
}

SERVICE_STATUS_OUTPUT=""
service_summary nginx
service_summary admin
service_summary backend
service_summary mongodb
service_summary redis
service_summary certbot

PANEL_HOST="${DOMAIN_NAME:-$PUBLIC_IP}"
PANEL_URL="$PUBLIC_SCHEME://$PANEL_HOST:$PANEL_PORT"
if [[ "$ACCESS_MODE" == domain && "$USE_LETSENCRYPT" == true ]]; then
  ACCESS_LABEL="Domain + Let's Encrypt HTTPS"
  HTTP_URL="http://$DOMAIN_NAME (redirects to HTTPS)"
  CERT_FILE="$INSTALL_DIR/certbot/conf/live/$DOMAIN_NAME/fullchain.pem"
elif [[ "$ACCESS_MODE" == domain ]]; then
  ACCESS_LABEL="Domain + HTTP"
  HTTP_URL="http://$DOMAIN_NAME:$PANEL_PORT"
  CERT_FILE=""
else
  ACCESS_LABEL="Public IP + self-signed HTTPS"
  HTTP_URL="Not configured"
  CERT_FILE=""
fi

CERT_STATUS="NOT CONFIGURED"
CERT_EXPIRY="N/A"
if [[ "$ACCESS_MODE" == ip ]]; then
  CERT_STATUS="SELF-SIGNED"
  CERT_FILE="$INSTALL_DIR/certbot/conf/selfsigned.crt"
elif [[ "$USE_LETSENCRYPT" == true ]]; then
  if [[ -s "$CERT_FILE" ]] && openssl x509 -in "$CERT_FILE" -noout >/dev/null 2>&1; then
    CERT_STATUS="ACTIVE (Let's Encrypt)"
    CERT_END_DATE=$(openssl x509 -in "$CERT_FILE" -noout -enddate | cut -d= -f2-)
    CERT_EXPIRY=$(date -d "$CERT_END_DATE" '+%Y-%m-%d %H:%M UTC' 2>/dev/null || printf '%s' "$CERT_END_DATE")
  else
    CERT_STATUS="MISSING / NOT VERIFIED"
    INSTALLATION_SERVICES_OK=false
  fi
fi

PANEL_HTTP_STATUS="UNVERIFIED"
if [[ "$ACCESS_MODE" == domain && "$USE_LETSENCRYPT" == true ]]; then
  PANEL_HTTP_STATUS=$(curl -kfsS -o /dev/null -w '%{http_code}' --resolve "$DOMAIN_NAME:$PANEL_PORT:127.0.0.1" "$PANEL_URL/login" 2>/dev/null || printf 'FAILED')
else
  PANEL_HTTP_STATUS=$(curl -kfsS -o /dev/null -w '%{http_code}' "$PANEL_URL/login" 2>/dev/null || printf 'FAILED')
fi
if [[ ! "$PANEL_HTTP_STATUS" =~ ^2[0-9][0-9]$ ]]; then
  INSTALLATION_SERVICES_OK=false
fi

printf '\n'
printf '%s\n' '============================================================'
printf '                 %s INSTALLATION SUMMARY\n' "$APP_NAME"
printf '%s\n' '============================================================'
if [[ "$INSTALLATION_SERVICES_OK" == true ]]; then
  printf '  Installation Status : SUCCESS\n'
else
  printf '  Installation Status : WARNING - CHECK REQUIRED\n'
fi
printf '\n'
printf '  Application Name    : %s\n' "$APP_NAME"
printf '  Access Mode         : %s\n' "$ACCESS_LABEL"
if [[ "$ACCESS_MODE" == domain ]]; then
  printf '  Domain              : %s\n' "$DOMAIN_NAME"
else
  printf '  Public IP           : %s\n' "$PUBLIC_IP"
fi
printf '  Panel Port          : %s/tcp\n' "$PANEL_PORT"
printf '  Panel URL           : %s\n' "$PANEL_URL"
printf '  HTTP Access         : %s\n' "$HTTP_URL"
printf '  Panel HTTP Status   : %s (/login)\n' "$PANEL_HTTP_STATUS"
printf '  SSL Certificate     : %s\n' "$CERT_STATUS"
printf '  SSL Expiration      : %s\n' "$CERT_EXPIRY"
printf '\n'
printf '  Docker Services:\n'
printf '%s\n' "$SERVICE_STATUS_OUTPUT"
printf '\n'
printf '  Install Directory   : %s\n' "$INSTALL_DIR"
printf '  Admin Credentials   : %s/.admin-credentials\n' "$INSTALL_DIR"
printf '%s\n' '============================================================'
if [[ "$INSTALLATION_SERVICES_OK" == true ]]; then
  printf '  %s has been installed successfully!\n' "$APP_NAME"
  printf '  Open the Panel URL above to access your admin panel.\n'
  exit 0
fi

printf '  Installation finished with warnings. Review the service\n'
printf '  statuses above and run: docker compose -f %s/docker-compose.prod.yml ps\n' "$INSTALL_DIR"
exit 1
\n'
    return
  fi

  state=$(docker inspect -f '{{.State.Status}}' "$container_id" 2>/dev/null || printf 'unknown')
  health=$(docker inspect -f '{{if .State.Health}}{{.State.Health.Status}}{{else}}none{{end}}' "$container_id" 2>/dev/null || printf 'unknown')
  if [[ "$state" != running ]]; then
    INSTALLATION_SERVICES_OK=false
    display="NOT RUNNING ($state)"
  elif [[ "$health" == unhealthy || "$health" == starting || "$health" == unknown ]]; then
    INSTALLATION_SERVICES_OK=false
    display="NOT READY ($health)"
  elif [[ "$health" == healthy ]]; then
    display="HEALTHY"
  else
    display="RUNNING"
  fi
  SERVICE_STATUS_OUTPUT+=$(printf '  %-18s %s' "$service" "$display")
}

SERVICE_STATUS_OUTPUT=""
service_summary nginx
service_summary admin
service_summary backend
service_summary mongodb
service_summary redis
service_summary certbot

PANEL_HOST="${DOMAIN_NAME:-$PUBLIC_IP}"
PANEL_URL="$PUBLIC_SCHEME://$PANEL_HOST:$PANEL_PORT"
if [[ "$ACCESS_MODE" == domain && "$USE_LETSENCRYPT" == true ]]; then
  ACCESS_LABEL="Domain + Let's Encrypt HTTPS"
  HTTP_URL="http://$DOMAIN_NAME (redirects to HTTPS)"
  CERT_FILE="$INSTALL_DIR/certbot/conf/live/$DOMAIN_NAME/fullchain.pem"
elif [[ "$ACCESS_MODE" == domain ]]; then
  ACCESS_LABEL="Domain + HTTP"
  HTTP_URL="http://$DOMAIN_NAME:$PANEL_PORT"
  CERT_FILE=""
else
  ACCESS_LABEL="Public IP + self-signed HTTPS"
  HTTP_URL="Not configured"
  CERT_FILE=""
fi

CERT_STATUS="NOT CONFIGURED"
CERT_EXPIRY="N/A"
if [[ "$ACCESS_MODE" == ip ]]; then
  CERT_STATUS="SELF-SIGNED"
  CERT_FILE="$INSTALL_DIR/certbot/conf/selfsigned.crt"
elif [[ "$USE_LETSENCRYPT" == true ]]; then
  if [[ -s "$CERT_FILE" ]] && openssl x509 -in "$CERT_FILE" -noout >/dev/null 2>&1; then
    CERT_STATUS="ACTIVE (Let's Encrypt)"
    CERT_END_DATE=$(openssl x509 -in "$CERT_FILE" -noout -enddate | cut -d= -f2-)
    CERT_EXPIRY=$(date -d "$CERT_END_DATE" '+%Y-%m-%d %H:%M UTC' 2>/dev/null || printf '%s' "$CERT_END_DATE")
  else
    CERT_STATUS="MISSING / NOT VERIFIED"
    INSTALLATION_SERVICES_OK=false
  fi
fi

PANEL_HTTP_STATUS="UNVERIFIED"
if [[ "$ACCESS_MODE" == domain && "$USE_LETSENCRYPT" == true ]]; then
  PANEL_HTTP_STATUS=$(curl -kfsS -o /dev/null -w '%{http_code}' --resolve "$DOMAIN_NAME:$PANEL_PORT:127.0.0.1" "$PANEL_URL/login" 2>/dev/null || printf 'FAILED')
else
  PANEL_HTTP_STATUS=$(curl -kfsS -o /dev/null -w '%{http_code}' "$PANEL_URL/login" 2>/dev/null || printf 'FAILED')
fi
if [[ ! "$PANEL_HTTP_STATUS" =~ ^2[0-9][0-9]$ ]]; then
  INSTALLATION_SERVICES_OK=false
fi

printf '\n'
printf '%s\n' '============================================================'
printf '                 %s INSTALLATION SUMMARY\n' "$APP_NAME"
printf '%s\n' '============================================================'
if [[ "$INSTALLATION_SERVICES_OK" == true ]]; then
  printf '  Installation Status : SUCCESS\n'
else
  printf '  Installation Status : WARNING - CHECK REQUIRED\n'
fi
printf '\n'
printf '  Application Name    : %s\n' "$APP_NAME"
printf '  Access Mode         : %s\n' "$ACCESS_LABEL"
if [[ "$ACCESS_MODE" == domain ]]; then
  printf '  Domain              : %s\n' "$DOMAIN_NAME"
else
  printf '  Public IP           : %s\n' "$PUBLIC_IP"
fi
printf '  Panel Port          : %s/tcp\n' "$PANEL_PORT"
printf '  Panel URL           : %s\n' "$PANEL_URL"
printf '  HTTP Access         : %s\n' "$HTTP_URL"
printf '  Panel HTTP Status   : %s (/login)\n' "$PANEL_HTTP_STATUS"
printf '  SSL Certificate     : %s\n' "$CERT_STATUS"
printf '  SSL Expiration      : %s\n' "$CERT_EXPIRY"
printf '\n'
printf '  Docker Services:\n'
printf '%s\n' "$SERVICE_STATUS_OUTPUT"
printf '\n'
printf '  Install Directory   : %s\n' "$INSTALL_DIR"
printf '  Admin Credentials   : %s/.admin-credentials\n' "$INSTALL_DIR"
printf '%s\n' '============================================================'
if [[ "$INSTALLATION_SERVICES_OK" == true ]]; then
  printf '  %s has been installed successfully!\n' "$APP_NAME"
  printf '  Open the Panel URL above to access your admin panel.\n'
  exit 0
fi

printf '  Installation finished with warnings. Review the service\n'
printf '  statuses above and run: docker compose -f %s/docker-compose.prod.yml ps\n' "$INSTALL_DIR"
exit 1
\n'
    return
  fi

  state=$(docker inspect -f '{{.State.Status}}' "$container_id" 2>/dev/null || printf 'unknown')
  health=$(docker inspect -f '{{if .State.Health}}{{.State.Health.Status}}{{else}}none{{end}}' "$container_id" 2>/dev/null || printf 'unknown')
  if [[ "$state" != running ]]; then
    INSTALLATION_SERVICES_OK=false
    display="NOT RUNNING ($state)"
  elif [[ "$health" == unhealthy || "$health" == starting || "$health" == unknown ]]; then
    INSTALLATION_SERVICES_OK=false
    display="NOT READY ($health)"
  elif [[ "$health" == healthy ]]; then
    display="HEALTHY"
  else
    display="RUNNING"
  fi
  SERVICE_STATUS_OUTPUT+=$(printf '  %-18s %s\n' "$service" "$display")
}

SERVICE_STATUS_OUTPUT=""
service_summary nginx
service_summary admin
service_summary backend
service_summary mongodb
service_summary redis
service_summary certbot

PANEL_HOST="${DOMAIN_NAME:-$PUBLIC_IP}"
PANEL_URL="$PUBLIC_SCHEME://$PANEL_HOST:$PANEL_PORT"
if [[ "$ACCESS_MODE" == domain && "$USE_LETSENCRYPT" == true ]]; then
  ACCESS_LABEL="Domain + Let's Encrypt HTTPS"
  HTTP_URL="http://$DOMAIN_NAME (redirects to HTTPS)"
  CERT_FILE="$INSTALL_DIR/certbot/conf/live/$DOMAIN_NAME/fullchain.pem"
elif [[ "$ACCESS_MODE" == domain ]]; then
  ACCESS_LABEL="Domain + HTTP"
  HTTP_URL="http://$DOMAIN_NAME:$PANEL_PORT"
  CERT_FILE=""
else
  ACCESS_LABEL="Public IP + self-signed HTTPS"
  HTTP_URL="Not configured"
  CERT_FILE=""
fi

CERT_STATUS="NOT CONFIGURED"
CERT_EXPIRY="N/A"
if [[ "$ACCESS_MODE" == ip ]]; then
  CERT_STATUS="SELF-SIGNED"
  CERT_FILE="$INSTALL_DIR/certbot/conf/selfsigned.crt"
elif [[ "$USE_LETSENCRYPT" == true ]]; then
  if [[ -s "$CERT_FILE" ]] && openssl x509 -in "$CERT_FILE" -noout >/dev/null 2>&1; then
    CERT_STATUS="ACTIVE (Let's Encrypt)"
    CERT_END_DATE=$(openssl x509 -in "$CERT_FILE" -noout -enddate | cut -d= -f2-)
    CERT_EXPIRY=$(date -d "$CERT_END_DATE" '+%Y-%m-%d %H:%M UTC' 2>/dev/null || printf '%s' "$CERT_END_DATE")
  else
    CERT_STATUS="MISSING / NOT VERIFIED"
    INSTALLATION_SERVICES_OK=false
  fi
fi

PANEL_HTTP_STATUS="UNVERIFIED"
if [[ "$ACCESS_MODE" == domain && "$USE_LETSENCRYPT" == true ]]; then
  PANEL_HTTP_STATUS=$(curl -kfsS -o /dev/null -w '%{http_code}' --resolve "$DOMAIN_NAME:$PANEL_PORT:127.0.0.1" "$PANEL_URL/login" 2>/dev/null || printf 'FAILED')
else
  PANEL_HTTP_STATUS=$(curl -kfsS -o /dev/null -w '%{http_code}' "$PANEL_URL/login" 2>/dev/null || printf 'FAILED')
fi
if [[ ! "$PANEL_HTTP_STATUS" =~ ^2[0-9][0-9]$ ]]; then
  INSTALLATION_SERVICES_OK=false
fi

printf '\n'
printf '%s\n' '============================================================'
printf '                 %s INSTALLATION SUMMARY\n' "$APP_NAME"
printf '%s\n' '============================================================'
if [[ "$INSTALLATION_SERVICES_OK" == true ]]; then
  printf '  Installation Status : SUCCESS\n'
else
  printf '  Installation Status : WARNING - CHECK REQUIRED\n'
fi
printf '\n'
printf '  Application Name    : %s\n' "$APP_NAME"
printf '  Access Mode         : %s\n' "$ACCESS_LABEL"
if [[ "$ACCESS_MODE" == domain ]]; then
  printf '  Domain              : %s\n' "$DOMAIN_NAME"
else
  printf '  Public IP           : %s\n' "$PUBLIC_IP"
fi
printf '  Panel Port          : %s/tcp\n' "$PANEL_PORT"
printf '  Panel URL           : %s\n' "$PANEL_URL"
printf '  HTTP Access         : %s\n' "$HTTP_URL"
printf '  Panel HTTP Status   : %s (/login)\n' "$PANEL_HTTP_STATUS"
printf '  SSL Certificate     : %s\n' "$CERT_STATUS"
printf '  SSL Expiration      : %s\n' "$CERT_EXPIRY"
printf '\n'
printf '  Docker Services:\n'
printf '%s\n' "$SERVICE_STATUS_OUTPUT"
printf '\n'
printf '  Install Directory   : %s\n' "$INSTALL_DIR"
printf '  Admin Credentials   : %s/.admin-credentials\n' "$INSTALL_DIR"
printf '%s\n' '============================================================'
if [[ "$INSTALLATION_SERVICES_OK" == true ]]; then
  printf '  %s has been installed successfully!\n' "$APP_NAME"
  printf '  Open the Panel URL above to access your admin panel.\n'
  exit 0
fi

printf '  Installation finished with warnings. Review the service\n'
printf '  statuses above and run: docker compose -f %s/docker-compose.prod.yml ps\n' "$INSTALL_DIR"
exit 1
\n'
}

SERVICE_STATUS_OUTPUT=""
service_summary nginx
service_summary admin
service_summary backend
service_summary mongodb
service_summary redis
service_summary certbot

PANEL_HOST="${DOMAIN_NAME:-$PUBLIC_IP}"
PANEL_URL="$PUBLIC_SCHEME://$PANEL_HOST:$PANEL_PORT"
if [[ "$ACCESS_MODE" == domain && "$USE_LETSENCRYPT" == true ]]; then
  ACCESS_LABEL="Domain + Let's Encrypt HTTPS"
  HTTP_URL="http://$DOMAIN_NAME (redirects to HTTPS)"
  CERT_FILE="$INSTALL_DIR/certbot/conf/live/$DOMAIN_NAME/fullchain.pem"
elif [[ "$ACCESS_MODE" == domain ]]; then
  ACCESS_LABEL="Domain + HTTP"
  HTTP_URL="http://$DOMAIN_NAME:$PANEL_PORT"
  CERT_FILE=""
else
  ACCESS_LABEL="Public IP + self-signed HTTPS"
  HTTP_URL="Not configured"
  CERT_FILE=""
fi

CERT_STATUS="NOT CONFIGURED"
CERT_EXPIRY="N/A"
if [[ "$ACCESS_MODE" == ip ]]; then
  CERT_STATUS="SELF-SIGNED"
  CERT_FILE="$INSTALL_DIR/certbot/conf/selfsigned.crt"
elif [[ "$USE_LETSENCRYPT" == true ]]; then
  if [[ -s "$CERT_FILE" ]] && openssl x509 -in "$CERT_FILE" -noout >/dev/null 2>&1; then
    CERT_STATUS="ACTIVE (Let's Encrypt)"
    CERT_END_DATE=$(openssl x509 -in "$CERT_FILE" -noout -enddate | cut -d= -f2-)
    CERT_EXPIRY=$(date -d "$CERT_END_DATE" '+%Y-%m-%d %H:%M UTC' 2>/dev/null || printf '%s' "$CERT_END_DATE")
  else
    CERT_STATUS="MISSING / NOT VERIFIED"
    INSTALLATION_SERVICES_OK=false
  fi
fi

PANEL_HTTP_STATUS="UNVERIFIED"
if [[ "$ACCESS_MODE" == domain && "$USE_LETSENCRYPT" == true ]]; then
  PANEL_HTTP_STATUS=$(curl -kfsS -o /dev/null -w '%{http_code}' --resolve "$DOMAIN_NAME:$PANEL_PORT:127.0.0.1" "$PANEL_URL/login" 2>/dev/null || printf 'FAILED')
else
  PANEL_HTTP_STATUS=$(curl -kfsS -o /dev/null -w '%{http_code}' "$PANEL_URL/login" 2>/dev/null || printf 'FAILED')
fi
if [[ ! "$PANEL_HTTP_STATUS" =~ ^2[0-9][0-9]$ ]]; then
  INSTALLATION_SERVICES_OK=false
fi

printf '\n'
printf '%s\n' '============================================================'
printf '                 %s INSTALLATION SUMMARY\n' "$APP_NAME"
printf '%s\n' '============================================================'
if [[ "$INSTALLATION_SERVICES_OK" == true ]]; then
  printf '  Installation Status : SUCCESS\n'
else
  printf '  Installation Status : WARNING - CHECK REQUIRED\n'
fi
printf '\n'
printf '  Application Name    : %s\n' "$APP_NAME"
printf '  Access Mode         : %s\n' "$ACCESS_LABEL"
if [[ "$ACCESS_MODE" == domain ]]; then
  printf '  Domain              : %s\n' "$DOMAIN_NAME"
else
  printf '  Public IP           : %s\n' "$PUBLIC_IP"
fi
printf '  Panel Port          : %s/tcp\n' "$PANEL_PORT"
printf '  Panel URL           : %s\n' "$PANEL_URL"
printf '  HTTP Access         : %s\n' "$HTTP_URL"
printf '  Panel HTTP Status   : %s (/login)\n' "$PANEL_HTTP_STATUS"
printf '  SSL Certificate     : %s\n' "$CERT_STATUS"
printf '  SSL Expiration      : %s\n' "$CERT_EXPIRY"
printf '\n'
printf '  Docker Services:\n'
printf '%s\n' "$SERVICE_STATUS_OUTPUT"
printf '\n'
printf '  Install Directory   : %s\n' "$INSTALL_DIR"
printf '  Admin Credentials   : %s/.admin-credentials\n' "$INSTALL_DIR"
printf '%s\n' '============================================================'
if [[ "$INSTALLATION_SERVICES_OK" == true ]]; then
  printf '  %s has been installed successfully!\n' "$APP_NAME"
  printf '  Open the Panel URL above to access your admin panel.\n'
  exit 0
fi

printf '  Installation finished with warnings. Review the service\n'
printf '  statuses above and run: docker compose -f %s/docker-compose.prod.yml ps\n' "$INSTALL_DIR"
exit 1
\n'
    return
  fi

  state=$(docker inspect -f '{{.State.Status}}' "$container_id" 2>/dev/null || printf 'unknown')
  health=$(docker inspect -f '{{if .State.Health}}{{.State.Health.Status}}{{else}}none{{end}}' "$container_id" 2>/dev/null || printf 'unknown')
  if [[ "$state" != running ]]; then
    INSTALLATION_SERVICES_OK=false
    display="NOT RUNNING ($state)"
  elif [[ "$health" == unhealthy || "$health" == starting || "$health" == unknown ]]; then
    INSTALLATION_SERVICES_OK=false
    display="NOT READY ($health)"
  elif [[ "$health" == healthy ]]; then
    display="HEALTHY"
  else
    display="RUNNING"
  fi
  SERVICE_STATUS_OUTPUT+=$(printf '  %-18s %s' "$service" "$display")
}

SERVICE_STATUS_OUTPUT=""
service_summary nginx
service_summary admin
service_summary backend
service_summary mongodb
service_summary redis
service_summary certbot

PANEL_HOST="${DOMAIN_NAME:-$PUBLIC_IP}"
PANEL_URL="$PUBLIC_SCHEME://$PANEL_HOST:$PANEL_PORT"
if [[ "$ACCESS_MODE" == domain && "$USE_LETSENCRYPT" == true ]]; then
  ACCESS_LABEL="Domain + Let's Encrypt HTTPS"
  HTTP_URL="http://$DOMAIN_NAME (redirects to HTTPS)"
  CERT_FILE="$INSTALL_DIR/certbot/conf/live/$DOMAIN_NAME/fullchain.pem"
elif [[ "$ACCESS_MODE" == domain ]]; then
  ACCESS_LABEL="Domain + HTTP"
  HTTP_URL="http://$DOMAIN_NAME:$PANEL_PORT"
  CERT_FILE=""
else
  ACCESS_LABEL="Public IP + self-signed HTTPS"
  HTTP_URL="Not configured"
  CERT_FILE=""
fi

CERT_STATUS="NOT CONFIGURED"
CERT_EXPIRY="N/A"
if [[ "$ACCESS_MODE" == ip ]]; then
  CERT_STATUS="SELF-SIGNED"
  CERT_FILE="$INSTALL_DIR/certbot/conf/selfsigned.crt"
elif [[ "$USE_LETSENCRYPT" == true ]]; then
  if [[ -s "$CERT_FILE" ]] && openssl x509 -in "$CERT_FILE" -noout >/dev/null 2>&1; then
    CERT_STATUS="ACTIVE (Let's Encrypt)"
    CERT_END_DATE=$(openssl x509 -in "$CERT_FILE" -noout -enddate | cut -d= -f2-)
    CERT_EXPIRY=$(date -d "$CERT_END_DATE" '+%Y-%m-%d %H:%M UTC' 2>/dev/null || printf '%s' "$CERT_END_DATE")
  else
    CERT_STATUS="MISSING / NOT VERIFIED"
    INSTALLATION_SERVICES_OK=false
  fi
fi

PANEL_HTTP_STATUS="UNVERIFIED"
if [[ "$ACCESS_MODE" == domain && "$USE_LETSENCRYPT" == true ]]; then
  PANEL_HTTP_STATUS=$(curl -kfsS -o /dev/null -w '%{http_code}' --resolve "$DOMAIN_NAME:$PANEL_PORT:127.0.0.1" "$PANEL_URL/login" 2>/dev/null || printf 'FAILED')
else
  PANEL_HTTP_STATUS=$(curl -kfsS -o /dev/null -w '%{http_code}' "$PANEL_URL/login" 2>/dev/null || printf 'FAILED')
fi
if [[ ! "$PANEL_HTTP_STATUS" =~ ^2[0-9][0-9]$ ]]; then
  INSTALLATION_SERVICES_OK=false
fi

printf '\n'
printf '%s\n' '============================================================'
printf '                 %s INSTALLATION SUMMARY\n' "$APP_NAME"
printf '%s\n' '============================================================'
if [[ "$INSTALLATION_SERVICES_OK" == true ]]; then
  printf '  Installation Status : SUCCESS\n'
else
  printf '  Installation Status : WARNING - CHECK REQUIRED\n'
fi
printf '\n'
printf '  Application Name    : %s\n' "$APP_NAME"
printf '  Access Mode         : %s\n' "$ACCESS_LABEL"
if [[ "$ACCESS_MODE" == domain ]]; then
  printf '  Domain              : %s\n' "$DOMAIN_NAME"
else
  printf '  Public IP           : %s\n' "$PUBLIC_IP"
fi
printf '  Panel Port          : %s/tcp\n' "$PANEL_PORT"
printf '  Panel URL           : %s\n' "$PANEL_URL"
printf '  HTTP Access         : %s\n' "$HTTP_URL"
printf '  Panel HTTP Status   : %s (/login)\n' "$PANEL_HTTP_STATUS"
printf '  SSL Certificate     : %s\n' "$CERT_STATUS"
printf '  SSL Expiration      : %s\n' "$CERT_EXPIRY"
printf '\n'
printf '  Docker Services:\n'
printf '%s\n' "$SERVICE_STATUS_OUTPUT"
printf '\n'
printf '  Install Directory   : %s\n' "$INSTALL_DIR"
printf '  Admin Credentials   : %s/.admin-credentials\n' "$INSTALL_DIR"
printf '%s\n' '============================================================'
if [[ "$INSTALLATION_SERVICES_OK" == true ]]; then
  printf '  %s has been installed successfully!\n' "$APP_NAME"
  printf '  Open the Panel URL above to access your admin panel.\n'
  exit 0
fi

printf '  Installation finished with warnings. Review the service\n'
printf '  statuses above and run: docker compose -f %s/docker-compose.prod.yml ps\n' "$INSTALL_DIR"
exit 1
\n'
}

SERVICE_STATUS_OUTPUT=""
service_summary nginx
service_summary admin
service_summary backend
service_summary mongodb
service_summary redis
service_summary certbot

PANEL_HOST="${DOMAIN_NAME:-$PUBLIC_IP}"
PANEL_URL="$PUBLIC_SCHEME://$PANEL_HOST:$PANEL_PORT"
if [[ "$ACCESS_MODE" == domain && "$USE_LETSENCRYPT" == true ]]; then
  ACCESS_LABEL="Domain + Let's Encrypt HTTPS"
  HTTP_URL="http://$DOMAIN_NAME (redirects to HTTPS)"
  CERT_FILE="$INSTALL_DIR/certbot/conf/live/$DOMAIN_NAME/fullchain.pem"
elif [[ "$ACCESS_MODE" == domain ]]; then
  ACCESS_LABEL="Domain + HTTP"
  HTTP_URL="http://$DOMAIN_NAME:$PANEL_PORT"
  CERT_FILE=""
else
  ACCESS_LABEL="Public IP + self-signed HTTPS"
  HTTP_URL="Not configured"
  CERT_FILE=""
fi

CERT_STATUS="NOT CONFIGURED"
CERT_EXPIRY="N/A"
if [[ "$ACCESS_MODE" == ip ]]; then
  CERT_STATUS="SELF-SIGNED"
  CERT_FILE="$INSTALL_DIR/certbot/conf/selfsigned.crt"
elif [[ "$USE_LETSENCRYPT" == true ]]; then
  if [[ -s "$CERT_FILE" ]] && openssl x509 -in "$CERT_FILE" -noout >/dev/null 2>&1; then
    CERT_STATUS="ACTIVE (Let's Encrypt)"
    CERT_END_DATE=$(openssl x509 -in "$CERT_FILE" -noout -enddate | cut -d= -f2-)
    CERT_EXPIRY=$(date -d "$CERT_END_DATE" '+%Y-%m-%d %H:%M UTC' 2>/dev/null || printf '%s' "$CERT_END_DATE")
  else
    CERT_STATUS="MISSING / NOT VERIFIED"
    INSTALLATION_SERVICES_OK=false
  fi
fi

PANEL_HTTP_STATUS="UNVERIFIED"
if [[ "$ACCESS_MODE" == domain && "$USE_LETSENCRYPT" == true ]]; then
  PANEL_HTTP_STATUS=$(curl -kfsS -o /dev/null -w '%{http_code}' --resolve "$DOMAIN_NAME:$PANEL_PORT:127.0.0.1" "$PANEL_URL/login" 2>/dev/null || printf 'FAILED')
else
  PANEL_HTTP_STATUS=$(curl -kfsS -o /dev/null -w '%{http_code}' "$PANEL_URL/login" 2>/dev/null || printf 'FAILED')
fi
if [[ ! "$PANEL_HTTP_STATUS" =~ ^2[0-9][0-9]$ ]]; then
  INSTALLATION_SERVICES_OK=false
fi

printf '\n'
printf '%s\n' '============================================================'
printf '                 %s INSTALLATION SUMMARY\n' "$APP_NAME"
printf '%s\n' '============================================================'
if [[ "$INSTALLATION_SERVICES_OK" == true ]]; then
  printf '  Installation Status : SUCCESS\n'
else
  printf '  Installation Status : WARNING - CHECK REQUIRED\n'
fi
printf '\n'
printf '  Application Name    : %s\n' "$APP_NAME"
printf '  Access Mode         : %s\n' "$ACCESS_LABEL"
if [[ "$ACCESS_MODE" == domain ]]; then
  printf '  Domain              : %s\n' "$DOMAIN_NAME"
else
  printf '  Public IP           : %s\n' "$PUBLIC_IP"
fi
printf '  Panel Port          : %s/tcp\n' "$PANEL_PORT"
printf '  Panel URL           : %s\n' "$PANEL_URL"
printf '  HTTP Access         : %s\n' "$HTTP_URL"
printf '  Panel HTTP Status   : %s (/login)\n' "$PANEL_HTTP_STATUS"
printf '  SSL Certificate     : %s\n' "$CERT_STATUS"
printf '  SSL Expiration      : %s\n' "$CERT_EXPIRY"
printf '\n'
printf '  Docker Services:\n'
printf '%s\n' "$SERVICE_STATUS_OUTPUT"
printf '\n'
printf '  Install Directory   : %s\n' "$INSTALL_DIR"
printf '  Admin Credentials   : %s/.admin-credentials\n' "$INSTALL_DIR"
printf '%s\n' '============================================================'
if [[ "$INSTALLATION_SERVICES_OK" == true ]]; then
  printf '  %s has been installed successfully!\n' "$APP_NAME"
  printf '  Open the Panel URL above to access your admin panel.\n'
  exit 0
fi

printf '  Installation finished with warnings. Review the service\n'
printf '  statuses above and run: docker compose -f %s/docker-compose.prod.yml ps\n' "$INSTALL_DIR"
exit 1
\n'
    return
  fi

  state=$(docker inspect -f '{{.State.Status}}' "$container_id" 2>/dev/null || printf 'unknown')
  health=$(docker inspect -f '{{if .State.Health}}{{.State.Health.Status}}{{else}}none{{end}}' "$container_id" 2>/dev/null || printf 'unknown')
  if [[ "$state" != running ]]; then
    INSTALLATION_SERVICES_OK=false
    display="NOT RUNNING ($state)"
  elif [[ "$health" == unhealthy || "$health" == starting || "$health" == unknown ]]; then
    INSTALLATION_SERVICES_OK=false
    display="NOT READY ($health)"
  elif [[ "$health" == healthy ]]; then
    display="HEALTHY"
  else
    display="RUNNING"
  fi
  printf -v service_line '  %-18s %s' "$service" "$display"
  SERVICE_STATUS_OUTPUT+="$service_line"$'\n'
}

SERVICE_STATUS_OUTPUT=""
service_summary nginx
service_summary admin
service_summary backend
service_summary mongodb
service_summary redis
service_summary certbot

PANEL_HOST="${DOMAIN_NAME:-$PUBLIC_IP}"
PANEL_URL="$PUBLIC_SCHEME://$PANEL_HOST:$PANEL_PORT"
if [[ "$ACCESS_MODE" == domain && "$USE_LETSENCRYPT" == true ]]; then
  ACCESS_LABEL="Domain + Let's Encrypt HTTPS"
  HTTP_URL="http://$DOMAIN_NAME (redirects to HTTPS)"
  CERT_FILE="$INSTALL_DIR/certbot/conf/live/$DOMAIN_NAME/fullchain.pem"
elif [[ "$ACCESS_MODE" == domain ]]; then
  ACCESS_LABEL="Domain + HTTP"
  HTTP_URL="http://$DOMAIN_NAME:$PANEL_PORT"
  CERT_FILE=""
else
  ACCESS_LABEL="Public IP + self-signed HTTPS"
  HTTP_URL="Not configured"
  CERT_FILE=""
fi

CERT_STATUS="NOT CONFIGURED"
CERT_EXPIRY="N/A"
if [[ "$ACCESS_MODE" == ip ]]; then
  CERT_STATUS="SELF-SIGNED"
  CERT_FILE="$INSTALL_DIR/certbot/conf/selfsigned.crt"
elif [[ "$USE_LETSENCRYPT" == true ]]; then
  if [[ -s "$CERT_FILE" ]] && openssl x509 -in "$CERT_FILE" -noout >/dev/null 2>&1; then
    CERT_STATUS="ACTIVE (Let's Encrypt)"
    CERT_END_DATE=$(openssl x509 -in "$CERT_FILE" -noout -enddate | cut -d= -f2-)
    CERT_EXPIRY=$(date -d "$CERT_END_DATE" '+%Y-%m-%d %H:%M UTC' 2>/dev/null || printf '%s' "$CERT_END_DATE")
  else
    CERT_STATUS="MISSING / NOT VERIFIED"
    INSTALLATION_SERVICES_OK=false
  fi
fi

PANEL_HTTP_STATUS="UNVERIFIED"
if [[ "$ACCESS_MODE" == domain && "$USE_LETSENCRYPT" == true ]]; then
  PANEL_HTTP_STATUS=$(curl -kfsS -o /dev/null -w '%{http_code}' --resolve "$DOMAIN_NAME:$PANEL_PORT:127.0.0.1" "$PANEL_URL/login" 2>/dev/null || printf 'FAILED')
else
  PANEL_HTTP_STATUS=$(curl -kfsS -o /dev/null -w '%{http_code}' "$PANEL_URL/login" 2>/dev/null || printf 'FAILED')
fi
if [[ ! "$PANEL_HTTP_STATUS" =~ ^2[0-9][0-9]$ ]]; then
  INSTALLATION_SERVICES_OK=false
fi

printf '\n'
printf '%s\n' '============================================================'
printf '                 %s INSTALLATION SUMMARY\n' "$APP_NAME"
printf '%s\n' '============================================================'
if [[ "$INSTALLATION_SERVICES_OK" == true ]]; then
  printf '  Installation Status : SUCCESS\n'
else
  printf '  Installation Status : WARNING - CHECK REQUIRED\n'
fi
printf '\n'
printf '  Application Name    : %s\n' "$APP_NAME"
printf '  Access Mode         : %s\n' "$ACCESS_LABEL"
if [[ "$ACCESS_MODE" == domain ]]; then
  printf '  Domain              : %s\n' "$DOMAIN_NAME"
else
  printf '  Public IP           : %s\n' "$PUBLIC_IP"
fi
printf '  Panel Port          : %s/tcp\n' "$PANEL_PORT"
printf '  Panel URL           : %s\n' "$PANEL_URL"
printf '  HTTP Access         : %s\n' "$HTTP_URL"
printf '  Panel HTTP Status   : %s (/login)\n' "$PANEL_HTTP_STATUS"
printf '  SSL Certificate     : %s\n' "$CERT_STATUS"
printf '  SSL Expiration      : %s\n' "$CERT_EXPIRY"
printf '\n'
printf '  Docker Services:\n'
printf '%s\n' "$SERVICE_STATUS_OUTPUT"
printf '\n'
printf '  Install Directory   : %s\n' "$INSTALL_DIR"
printf '  Admin Credentials   : %s/.admin-credentials\n' "$INSTALL_DIR"
printf '%s\n' '============================================================'
if [[ "$INSTALLATION_SERVICES_OK" == true ]]; then
  printf '  %s has been installed successfully!\n' "$APP_NAME"
  printf '  Open the Panel URL above to access your admin panel.\n'
  exit 0
fi

printf '  Installation finished with warnings. Review the service\n'
printf '  statuses above and run: docker compose -f %s/docker-compose.prod.yml ps\n' "$INSTALL_DIR"
exit 1
\n'
    return
  fi

  state=$(docker inspect -f '{{.State.Status}}' "$container_id" 2>/dev/null || printf 'unknown')
  health=$(docker inspect -f '{{if .State.Health}}{{.State.Health.Status}}{{else}}none{{end}}' "$container_id" 2>/dev/null || printf 'unknown')
  if [[ "$state" != running ]]; then
    INSTALLATION_SERVICES_OK=false
    display="NOT RUNNING ($state)"
  elif [[ "$health" == unhealthy || "$health" == starting || "$health" == unknown ]]; then
    INSTALLATION_SERVICES_OK=false
    display="NOT READY ($health)"
  elif [[ "$health" == healthy ]]; then
    display="HEALTHY"
  else
    display="RUNNING"
  fi
  SERVICE_STATUS_OUTPUT+=$(printf '  %-18s %s\n' "$service" "$display")
}

SERVICE_STATUS_OUTPUT=""
service_summary nginx
service_summary admin
service_summary backend
service_summary mongodb
service_summary redis
service_summary certbot

PANEL_HOST="${DOMAIN_NAME:-$PUBLIC_IP}"
PANEL_URL="$PUBLIC_SCHEME://$PANEL_HOST:$PANEL_PORT"
if [[ "$ACCESS_MODE" == domain && "$USE_LETSENCRYPT" == true ]]; then
  ACCESS_LABEL="Domain + Let's Encrypt HTTPS"
  HTTP_URL="http://$DOMAIN_NAME (redirects to HTTPS)"
  CERT_FILE="$INSTALL_DIR/certbot/conf/live/$DOMAIN_NAME/fullchain.pem"
elif [[ "$ACCESS_MODE" == domain ]]; then
  ACCESS_LABEL="Domain + HTTP"
  HTTP_URL="http://$DOMAIN_NAME:$PANEL_PORT"
  CERT_FILE=""
else
  ACCESS_LABEL="Public IP + self-signed HTTPS"
  HTTP_URL="Not configured"
  CERT_FILE=""
fi

CERT_STATUS="NOT CONFIGURED"
CERT_EXPIRY="N/A"
if [[ "$ACCESS_MODE" == ip ]]; then
  CERT_STATUS="SELF-SIGNED"
  CERT_FILE="$INSTALL_DIR/certbot/conf/selfsigned.crt"
elif [[ "$USE_LETSENCRYPT" == true ]]; then
  if [[ -s "$CERT_FILE" ]] && openssl x509 -in "$CERT_FILE" -noout >/dev/null 2>&1; then
    CERT_STATUS="ACTIVE (Let's Encrypt)"
    CERT_END_DATE=$(openssl x509 -in "$CERT_FILE" -noout -enddate | cut -d= -f2-)
    CERT_EXPIRY=$(date -d "$CERT_END_DATE" '+%Y-%m-%d %H:%M UTC' 2>/dev/null || printf '%s' "$CERT_END_DATE")
  else
    CERT_STATUS="MISSING / NOT VERIFIED"
    INSTALLATION_SERVICES_OK=false
  fi
fi

PANEL_HTTP_STATUS="UNVERIFIED"
if [[ "$ACCESS_MODE" == domain && "$USE_LETSENCRYPT" == true ]]; then
  PANEL_HTTP_STATUS=$(curl -kfsS -o /dev/null -w '%{http_code}' --resolve "$DOMAIN_NAME:$PANEL_PORT:127.0.0.1" "$PANEL_URL/login" 2>/dev/null || printf 'FAILED')
else
  PANEL_HTTP_STATUS=$(curl -kfsS -o /dev/null -w '%{http_code}' "$PANEL_URL/login" 2>/dev/null || printf 'FAILED')
fi
if [[ ! "$PANEL_HTTP_STATUS" =~ ^2[0-9][0-9]$ ]]; then
  INSTALLATION_SERVICES_OK=false
fi

printf '\n'
printf '%s\n' '============================================================'
printf '                 %s INSTALLATION SUMMARY\n' "$APP_NAME"
printf '%s\n' '============================================================'
if [[ "$INSTALLATION_SERVICES_OK" == true ]]; then
  printf '  Installation Status : SUCCESS\n'
else
  printf '  Installation Status : WARNING - CHECK REQUIRED\n'
fi
printf '\n'
printf '  Application Name    : %s\n' "$APP_NAME"
printf '  Access Mode         : %s\n' "$ACCESS_LABEL"
if [[ "$ACCESS_MODE" == domain ]]; then
  printf '  Domain              : %s\n' "$DOMAIN_NAME"
else
  printf '  Public IP           : %s\n' "$PUBLIC_IP"
fi
printf '  Panel Port          : %s/tcp\n' "$PANEL_PORT"
printf '  Panel URL           : %s\n' "$PANEL_URL"
printf '  HTTP Access         : %s\n' "$HTTP_URL"
printf '  Panel HTTP Status   : %s (/login)\n' "$PANEL_HTTP_STATUS"
printf '  SSL Certificate     : %s\n' "$CERT_STATUS"
printf '  SSL Expiration      : %s\n' "$CERT_EXPIRY"
printf '\n'
printf '  Docker Services:\n'
printf '%s\n' "$SERVICE_STATUS_OUTPUT"
printf '\n'
printf '  Install Directory   : %s\n' "$INSTALL_DIR"
printf '  Admin Credentials   : %s/.admin-credentials\n' "$INSTALL_DIR"
printf '%s\n' '============================================================'
if [[ "$INSTALLATION_SERVICES_OK" == true ]]; then
  printf '  %s has been installed successfully!\n' "$APP_NAME"
  printf '  Open the Panel URL above to access your admin panel.\n'
  exit 0
fi

printf '  Installation finished with warnings. Review the service\n'
printf '  statuses above and run: docker compose -f %s/docker-compose.prod.yml ps\n' "$INSTALL_DIR"
exit 1
\n'
}

SERVICE_STATUS_OUTPUT=""
service_summary nginx
service_summary admin
service_summary backend
service_summary mongodb
service_summary redis
service_summary certbot

PANEL_HOST="${DOMAIN_NAME:-$PUBLIC_IP}"
PANEL_URL="$PUBLIC_SCHEME://$PANEL_HOST:$PANEL_PORT"
if [[ "$ACCESS_MODE" == domain && "$USE_LETSENCRYPT" == true ]]; then
  ACCESS_LABEL="Domain + Let's Encrypt HTTPS"
  HTTP_URL="http://$DOMAIN_NAME (redirects to HTTPS)"
  CERT_FILE="$INSTALL_DIR/certbot/conf/live/$DOMAIN_NAME/fullchain.pem"
elif [[ "$ACCESS_MODE" == domain ]]; then
  ACCESS_LABEL="Domain + HTTP"
  HTTP_URL="http://$DOMAIN_NAME:$PANEL_PORT"
  CERT_FILE=""
else
  ACCESS_LABEL="Public IP + self-signed HTTPS"
  HTTP_URL="Not configured"
  CERT_FILE=""
fi

CERT_STATUS="NOT CONFIGURED"
CERT_EXPIRY="N/A"
if [[ "$ACCESS_MODE" == ip ]]; then
  CERT_STATUS="SELF-SIGNED"
  CERT_FILE="$INSTALL_DIR/certbot/conf/selfsigned.crt"
elif [[ "$USE_LETSENCRYPT" == true ]]; then
  if [[ -s "$CERT_FILE" ]] && openssl x509 -in "$CERT_FILE" -noout >/dev/null 2>&1; then
    CERT_STATUS="ACTIVE (Let's Encrypt)"
    CERT_END_DATE=$(openssl x509 -in "$CERT_FILE" -noout -enddate | cut -d= -f2-)
    CERT_EXPIRY=$(date -d "$CERT_END_DATE" '+%Y-%m-%d %H:%M UTC' 2>/dev/null || printf '%s' "$CERT_END_DATE")
  else
    CERT_STATUS="MISSING / NOT VERIFIED"
    INSTALLATION_SERVICES_OK=false
  fi
fi

PANEL_HTTP_STATUS="UNVERIFIED"
if [[ "$ACCESS_MODE" == domain && "$USE_LETSENCRYPT" == true ]]; then
  PANEL_HTTP_STATUS=$(curl -kfsS -o /dev/null -w '%{http_code}' --resolve "$DOMAIN_NAME:$PANEL_PORT:127.0.0.1" "$PANEL_URL/login" 2>/dev/null || printf 'FAILED')
else
  PANEL_HTTP_STATUS=$(curl -kfsS -o /dev/null -w '%{http_code}' "$PANEL_URL/login" 2>/dev/null || printf 'FAILED')
fi
if [[ ! "$PANEL_HTTP_STATUS" =~ ^2[0-9][0-9]$ ]]; then
  INSTALLATION_SERVICES_OK=false
fi

printf '\n'
printf '%s\n' '============================================================'
printf '                 %s INSTALLATION SUMMARY\n' "$APP_NAME"
printf '%s\n' '============================================================'
if [[ "$INSTALLATION_SERVICES_OK" == true ]]; then
  printf '  Installation Status : SUCCESS\n'
else
  printf '  Installation Status : WARNING - CHECK REQUIRED\n'
fi
printf '\n'
printf '  Application Name    : %s\n' "$APP_NAME"
printf '  Access Mode         : %s\n' "$ACCESS_LABEL"
if [[ "$ACCESS_MODE" == domain ]]; then
  printf '  Domain              : %s\n' "$DOMAIN_NAME"
else
  printf '  Public IP           : %s\n' "$PUBLIC_IP"
fi
printf '  Panel Port          : %s/tcp\n' "$PANEL_PORT"
printf '  Panel URL           : %s\n' "$PANEL_URL"
printf '  HTTP Access         : %s\n' "$HTTP_URL"
printf '  Panel HTTP Status   : %s (/login)\n' "$PANEL_HTTP_STATUS"
printf '  SSL Certificate     : %s\n' "$CERT_STATUS"
printf '  SSL Expiration      : %s\n' "$CERT_EXPIRY"
printf '\n'
printf '  Docker Services:\n'
printf '%s\n' "$SERVICE_STATUS_OUTPUT"
printf '\n'
printf '  Install Directory   : %s\n' "$INSTALL_DIR"
printf '  Admin Credentials   : %s/.admin-credentials\n' "$INSTALL_DIR"
printf '%s\n' '============================================================'
if [[ "$INSTALLATION_SERVICES_OK" == true ]]; then
  printf '  %s has been installed successfully!\n' "$APP_NAME"
  printf '  Open the Panel URL above to access your admin panel.\n'
  exit 0
fi

printf '  Installation finished with warnings. Review the service\n'
printf '  statuses above and run: docker compose -f %s/docker-compose.prod.yml ps\n' "$INSTALL_DIR"
exit 1
\n'
    return
  fi

  state=$(docker inspect -f '{{.State.Status}}' "$container_id" 2>/dev/null || printf 'unknown')
  health=$(docker inspect -f '{{if .State.Health}}{{.State.Health.Status}}{{else}}none{{end}}' "$container_id" 2>/dev/null || printf 'unknown')
  if [[ "$state" != running ]]; then
    INSTALLATION_SERVICES_OK=false
    display="NOT RUNNING ($state)"
  elif [[ "$health" == unhealthy || "$health" == starting || "$health" == unknown ]]; then
    INSTALLATION_SERVICES_OK=false
    display="NOT READY ($health)"
  elif [[ "$health" == healthy ]]; then
    display="HEALTHY"
  else
    display="RUNNING"
  fi
  SERVICE_STATUS_OUTPUT+=$(printf '  %-18s %s' "$service" "$display")
}

SERVICE_STATUS_OUTPUT=""
service_summary nginx
service_summary admin
service_summary backend
service_summary mongodb
service_summary redis
service_summary certbot

PANEL_HOST="${DOMAIN_NAME:-$PUBLIC_IP}"
PANEL_URL="$PUBLIC_SCHEME://$PANEL_HOST:$PANEL_PORT"
if [[ "$ACCESS_MODE" == domain && "$USE_LETSENCRYPT" == true ]]; then
  ACCESS_LABEL="Domain + Let's Encrypt HTTPS"
  HTTP_URL="http://$DOMAIN_NAME (redirects to HTTPS)"
  CERT_FILE="$INSTALL_DIR/certbot/conf/live/$DOMAIN_NAME/fullchain.pem"
elif [[ "$ACCESS_MODE" == domain ]]; then
  ACCESS_LABEL="Domain + HTTP"
  HTTP_URL="http://$DOMAIN_NAME:$PANEL_PORT"
  CERT_FILE=""
else
  ACCESS_LABEL="Public IP + self-signed HTTPS"
  HTTP_URL="Not configured"
  CERT_FILE=""
fi

CERT_STATUS="NOT CONFIGURED"
CERT_EXPIRY="N/A"
if [[ "$ACCESS_MODE" == ip ]]; then
  CERT_STATUS="SELF-SIGNED"
  CERT_FILE="$INSTALL_DIR/certbot/conf/selfsigned.crt"
elif [[ "$USE_LETSENCRYPT" == true ]]; then
  if [[ -s "$CERT_FILE" ]] && openssl x509 -in "$CERT_FILE" -noout >/dev/null 2>&1; then
    CERT_STATUS="ACTIVE (Let's Encrypt)"
    CERT_END_DATE=$(openssl x509 -in "$CERT_FILE" -noout -enddate | cut -d= -f2-)
    CERT_EXPIRY=$(date -d "$CERT_END_DATE" '+%Y-%m-%d %H:%M UTC' 2>/dev/null || printf '%s' "$CERT_END_DATE")
  else
    CERT_STATUS="MISSING / NOT VERIFIED"
    INSTALLATION_SERVICES_OK=false
  fi
fi

PANEL_HTTP_STATUS="UNVERIFIED"
if [[ "$ACCESS_MODE" == domain && "$USE_LETSENCRYPT" == true ]]; then
  PANEL_HTTP_STATUS=$(curl -kfsS -o /dev/null -w '%{http_code}' --resolve "$DOMAIN_NAME:$PANEL_PORT:127.0.0.1" "$PANEL_URL/login" 2>/dev/null || printf 'FAILED')
else
  PANEL_HTTP_STATUS=$(curl -kfsS -o /dev/null -w '%{http_code}' "$PANEL_URL/login" 2>/dev/null || printf 'FAILED')
fi
if [[ ! "$PANEL_HTTP_STATUS" =~ ^2[0-9][0-9]$ ]]; then
  INSTALLATION_SERVICES_OK=false
fi

printf '\n'
printf '%s\n' '============================================================'
printf '                 %s INSTALLATION SUMMARY\n' "$APP_NAME"
printf '%s\n' '============================================================'
if [[ "$INSTALLATION_SERVICES_OK" == true ]]; then
  printf '  Installation Status : SUCCESS\n'
else
  printf '  Installation Status : WARNING - CHECK REQUIRED\n'
fi
printf '\n'
printf '  Application Name    : %s\n' "$APP_NAME"
printf '  Access Mode         : %s\n' "$ACCESS_LABEL"
if [[ "$ACCESS_MODE" == domain ]]; then
  printf '  Domain              : %s\n' "$DOMAIN_NAME"
else
  printf '  Public IP           : %s\n' "$PUBLIC_IP"
fi
printf '  Panel Port          : %s/tcp\n' "$PANEL_PORT"
printf '  Panel URL           : %s\n' "$PANEL_URL"
printf '  HTTP Access         : %s\n' "$HTTP_URL"
printf '  Panel HTTP Status   : %s (/login)\n' "$PANEL_HTTP_STATUS"
printf '  SSL Certificate     : %s\n' "$CERT_STATUS"
printf '  SSL Expiration      : %s\n' "$CERT_EXPIRY"
printf '\n'
printf '  Docker Services:\n'
printf '%s\n' "$SERVICE_STATUS_OUTPUT"
printf '\n'
printf '  Install Directory   : %s\n' "$INSTALL_DIR"
printf '  Admin Credentials   : %s/.admin-credentials\n' "$INSTALL_DIR"
printf '%s\n' '============================================================'
if [[ "$INSTALLATION_SERVICES_OK" == true ]]; then
  printf '  %s has been installed successfully!\n' "$APP_NAME"
  printf '  Open the Panel URL above to access your admin panel.\n'
  exit 0
fi

printf '  Installation finished with warnings. Review the service\n'
printf '  statuses above and run: docker compose -f %s/docker-compose.prod.yml ps\n' "$INSTALL_DIR"
exit 1
\n'
}

SERVICE_STATUS_OUTPUT=""
service_summary nginx
service_summary admin
service_summary backend
service_summary mongodb
service_summary redis
service_summary certbot

PANEL_HOST="${DOMAIN_NAME:-$PUBLIC_IP}"
PANEL_URL="$PUBLIC_SCHEME://$PANEL_HOST:$PANEL_PORT"
if [[ "$ACCESS_MODE" == domain && "$USE_LETSENCRYPT" == true ]]; then
  ACCESS_LABEL="Domain + Let's Encrypt HTTPS"
  HTTP_URL="http://$DOMAIN_NAME (redirects to HTTPS)"
  CERT_FILE="$INSTALL_DIR/certbot/conf/live/$DOMAIN_NAME/fullchain.pem"
elif [[ "$ACCESS_MODE" == domain ]]; then
  ACCESS_LABEL="Domain + HTTP"
  HTTP_URL="http://$DOMAIN_NAME:$PANEL_PORT"
  CERT_FILE=""
else
  ACCESS_LABEL="Public IP + self-signed HTTPS"
  HTTP_URL="Not configured"
  CERT_FILE=""
fi

CERT_STATUS="NOT CONFIGURED"
CERT_EXPIRY="N/A"
if [[ "$ACCESS_MODE" == ip ]]; then
  CERT_STATUS="SELF-SIGNED"
  CERT_FILE="$INSTALL_DIR/certbot/conf/selfsigned.crt"
elif [[ "$USE_LETSENCRYPT" == true ]]; then
  if [[ -s "$CERT_FILE" ]] && openssl x509 -in "$CERT_FILE" -noout >/dev/null 2>&1; then
    CERT_STATUS="ACTIVE (Let's Encrypt)"
    CERT_END_DATE=$(openssl x509 -in "$CERT_FILE" -noout -enddate | cut -d= -f2-)
    CERT_EXPIRY=$(date -d "$CERT_END_DATE" '+%Y-%m-%d %H:%M UTC' 2>/dev/null || printf '%s' "$CERT_END_DATE")
  else
    CERT_STATUS="MISSING / NOT VERIFIED"
    INSTALLATION_SERVICES_OK=false
  fi
fi

PANEL_HTTP_STATUS="UNVERIFIED"
if [[ "$ACCESS_MODE" == domain && "$USE_LETSENCRYPT" == true ]]; then
  PANEL_HTTP_STATUS=$(curl -kfsS -o /dev/null -w '%{http_code}' --resolve "$DOMAIN_NAME:$PANEL_PORT:127.0.0.1" "$PANEL_URL/login" 2>/dev/null || printf 'FAILED')
else
  PANEL_HTTP_STATUS=$(curl -kfsS -o /dev/null -w '%{http_code}' "$PANEL_URL/login" 2>/dev/null || printf 'FAILED')
fi
if [[ ! "$PANEL_HTTP_STATUS" =~ ^2[0-9][0-9]$ ]]; then
  INSTALLATION_SERVICES_OK=false
fi

printf '\n'
printf '%s\n' '============================================================'
printf '                 %s INSTALLATION SUMMARY\n' "$APP_NAME"
printf '%s\n' '============================================================'
if [[ "$INSTALLATION_SERVICES_OK" == true ]]; then
  printf '  Installation Status : SUCCESS\n'
else
  printf '  Installation Status : WARNING - CHECK REQUIRED\n'
fi
printf '\n'
printf '  Application Name    : %s\n' "$APP_NAME"
printf '  Access Mode         : %s\n' "$ACCESS_LABEL"
if [[ "$ACCESS_MODE" == domain ]]; then
  printf '  Domain              : %s\n' "$DOMAIN_NAME"
else
  printf '  Public IP           : %s\n' "$PUBLIC_IP"
fi
printf '  Panel Port          : %s/tcp\n' "$PANEL_PORT"
printf '  Panel URL           : %s\n' "$PANEL_URL"
printf '  HTTP Access         : %s\n' "$HTTP_URL"
printf '  Panel HTTP Status   : %s (/login)\n' "$PANEL_HTTP_STATUS"
printf '  SSL Certificate     : %s\n' "$CERT_STATUS"
printf '  SSL Expiration      : %s\n' "$CERT_EXPIRY"
printf '\n'
printf '  Docker Services:\n'
printf '%s\n' "$SERVICE_STATUS_OUTPUT"
printf '\n'
printf '  Install Directory   : %s\n' "$INSTALL_DIR"
printf '  Admin Credentials   : %s/.admin-credentials\n' "$INSTALL_DIR"
printf '%s\n' '============================================================'
if [[ "$INSTALLATION_SERVICES_OK" == true ]]; then
  printf '  %s has been installed successfully!\n' "$APP_NAME"
  printf '  Open the Panel URL above to access your admin panel.\n'
  exit 0
fi

printf '  Installation finished with warnings. Review the service\n'
printf '  statuses above and run: docker compose -f %s/docker-compose.prod.yml ps\n' "$INSTALL_DIR"
exit 1
\n'
    return
  fi

  state=$(docker inspect -f '{{.State.Status}}' "$container_id" 2>/dev/null || printf 'unknown')
  health=$(docker inspect -f '{{if .State.Health}}{{.State.Health.Status}}{{else}}none{{end}}' "$container_id" 2>/dev/null || printf 'unknown')
  if [[ "$state" != running ]]; then
    INSTALLATION_SERVICES_OK=false
    display="NOT RUNNING ($state)"
  elif [[ "$health" == unhealthy || "$health" == starting || "$health" == unknown ]]; then
    INSTALLATION_SERVICES_OK=false
    display="NOT READY ($health)"
  elif [[ "$health" == healthy ]]; then
    display="HEALTHY"
  else
    display="RUNNING"
  fi
  SERVICE_STATUS_OUTPUT+=$(printf '  %-18s %s' "$service" "$display")
}

SERVICE_STATUS_OUTPUT=""
service_summary nginx
service_summary admin
service_summary backend
service_summary mongodb
service_summary redis
service_summary certbot

PANEL_HOST="${DOMAIN_NAME:-$PUBLIC_IP}"
PANEL_URL="$PUBLIC_SCHEME://$PANEL_HOST:$PANEL_PORT"
if [[ "$ACCESS_MODE" == domain && "$USE_LETSENCRYPT" == true ]]; then
  ACCESS_LABEL="Domain + Let's Encrypt HTTPS"
  HTTP_URL="http://$DOMAIN_NAME (redirects to HTTPS)"
  CERT_FILE="$INSTALL_DIR/certbot/conf/live/$DOMAIN_NAME/fullchain.pem"
elif [[ "$ACCESS_MODE" == domain ]]; then
  ACCESS_LABEL="Domain + HTTP"
  HTTP_URL="http://$DOMAIN_NAME:$PANEL_PORT"
  CERT_FILE=""
else
  ACCESS_LABEL="Public IP + self-signed HTTPS"
  HTTP_URL="Not configured"
  CERT_FILE=""
fi

CERT_STATUS="NOT CONFIGURED"
CERT_EXPIRY="N/A"
if [[ "$ACCESS_MODE" == ip ]]; then
  CERT_STATUS="SELF-SIGNED"
  CERT_FILE="$INSTALL_DIR/certbot/conf/selfsigned.crt"
elif [[ "$USE_LETSENCRYPT" == true ]]; then
  if [[ -s "$CERT_FILE" ]] && openssl x509 -in "$CERT_FILE" -noout >/dev/null 2>&1; then
    CERT_STATUS="ACTIVE (Let's Encrypt)"
    CERT_END_DATE=$(openssl x509 -in "$CERT_FILE" -noout -enddate | cut -d= -f2-)
    CERT_EXPIRY=$(date -d "$CERT_END_DATE" '+%Y-%m-%d %H:%M UTC' 2>/dev/null || printf '%s' "$CERT_END_DATE")
  else
    CERT_STATUS="MISSING / NOT VERIFIED"
    INSTALLATION_SERVICES_OK=false
  fi
fi

PANEL_HTTP_STATUS="UNVERIFIED"
if [[ "$ACCESS_MODE" == domain && "$USE_LETSENCRYPT" == true ]]; then
  PANEL_HTTP_STATUS=$(curl -kfsS -o /dev/null -w '%{http_code}' --resolve "$DOMAIN_NAME:$PANEL_PORT:127.0.0.1" "$PANEL_URL/login" 2>/dev/null || printf 'FAILED')
else
  PANEL_HTTP_STATUS=$(curl -kfsS -o /dev/null -w '%{http_code}' "$PANEL_URL/login" 2>/dev/null || printf 'FAILED')
fi
if [[ ! "$PANEL_HTTP_STATUS" =~ ^2[0-9][0-9]$ ]]; then
  INSTALLATION_SERVICES_OK=false
fi

printf '\n'
printf '%s\n' '============================================================'
printf '                 %s INSTALLATION SUMMARY\n' "$APP_NAME"
printf '%s\n' '============================================================'
if [[ "$INSTALLATION_SERVICES_OK" == true ]]; then
  printf '  Installation Status : SUCCESS\n'
else
  printf '  Installation Status : WARNING - CHECK REQUIRED\n'
fi
printf '\n'
printf '  Application Name    : %s\n' "$APP_NAME"
printf '  Access Mode         : %s\n' "$ACCESS_LABEL"
if [[ "$ACCESS_MODE" == domain ]]; then
  printf '  Domain              : %s\n' "$DOMAIN_NAME"
else
  printf '  Public IP           : %s\n' "$PUBLIC_IP"
fi
printf '  Panel Port          : %s/tcp\n' "$PANEL_PORT"
printf '  Panel URL           : %s\n' "$PANEL_URL"
printf '  HTTP Access         : %s\n' "$HTTP_URL"
printf '  Panel HTTP Status   : %s (/login)\n' "$PANEL_HTTP_STATUS"
printf '  SSL Certificate     : %s\n' "$CERT_STATUS"
printf '  SSL Expiration      : %s\n' "$CERT_EXPIRY"
printf '\n'
printf '  Docker Services:\n'
printf '%s\n' "$SERVICE_STATUS_OUTPUT"
printf '\n'
printf '  Install Directory   : %s\n' "$INSTALL_DIR"
printf '  Admin Credentials   : %s/.admin-credentials\n' "$INSTALL_DIR"
printf '%s\n' '============================================================'
if [[ "$INSTALLATION_SERVICES_OK" == true ]]; then
  printf '  %s has been installed successfully!\n' "$APP_NAME"
  printf '  Open the Panel URL above to access your admin panel.\n'
  exit 0
fi

printf '  Installation finished with warnings. Review the service\n'
printf '  statuses above and run: docker compose -f %s/docker-compose.prod.yml ps\n' "$INSTALL_DIR"
exit 1
\n'
    return
  fi

  state=$(docker inspect -f '{{.State.Status}}' "$container_id" 2>/dev/null || printf 'unknown')
  health=$(docker inspect -f '{{if .State.Health}}{{.State.Health.Status}}{{else}}none{{end}}' "$container_id" 2>/dev/null || printf 'unknown')
  if [[ "$state" != running ]]; then
    INSTALLATION_SERVICES_OK=false
    display="NOT RUNNING ($state)"
  elif [[ "$health" == unhealthy || "$health" == starting || "$health" == unknown ]]; then
    INSTALLATION_SERVICES_OK=false
    display="NOT READY ($health)"
  elif [[ "$health" == healthy ]]; then
    display="HEALTHY"
  else
    display="RUNNING"
  fi
  SERVICE_STATUS_OUTPUT+=$(printf '  %-18s %s\n' "$service" "$display")
}

SERVICE_STATUS_OUTPUT=""
service_summary nginx
service_summary admin
service_summary backend
service_summary mongodb
service_summary redis
service_summary certbot

PANEL_HOST="${DOMAIN_NAME:-$PUBLIC_IP}"
PANEL_URL="$PUBLIC_SCHEME://$PANEL_HOST:$PANEL_PORT"
if [[ "$ACCESS_MODE" == domain && "$USE_LETSENCRYPT" == true ]]; then
  ACCESS_LABEL="Domain + Let's Encrypt HTTPS"
  HTTP_URL="http://$DOMAIN_NAME (redirects to HTTPS)"
  CERT_FILE="$INSTALL_DIR/certbot/conf/live/$DOMAIN_NAME/fullchain.pem"
elif [[ "$ACCESS_MODE" == domain ]]; then
  ACCESS_LABEL="Domain + HTTP"
  HTTP_URL="http://$DOMAIN_NAME:$PANEL_PORT"
  CERT_FILE=""
else
  ACCESS_LABEL="Public IP + self-signed HTTPS"
  HTTP_URL="Not configured"
  CERT_FILE=""
fi

CERT_STATUS="NOT CONFIGURED"
CERT_EXPIRY="N/A"
if [[ "$ACCESS_MODE" == ip ]]; then
  CERT_STATUS="SELF-SIGNED"
  CERT_FILE="$INSTALL_DIR/certbot/conf/selfsigned.crt"
elif [[ "$USE_LETSENCRYPT" == true ]]; then
  if [[ -s "$CERT_FILE" ]] && openssl x509 -in "$CERT_FILE" -noout >/dev/null 2>&1; then
    CERT_STATUS="ACTIVE (Let's Encrypt)"
    CERT_END_DATE=$(openssl x509 -in "$CERT_FILE" -noout -enddate | cut -d= -f2-)
    CERT_EXPIRY=$(date -d "$CERT_END_DATE" '+%Y-%m-%d %H:%M UTC' 2>/dev/null || printf '%s' "$CERT_END_DATE")
  else
    CERT_STATUS="MISSING / NOT VERIFIED"
    INSTALLATION_SERVICES_OK=false
  fi
fi

PANEL_HTTP_STATUS="UNVERIFIED"
if [[ "$ACCESS_MODE" == domain && "$USE_LETSENCRYPT" == true ]]; then
  PANEL_HTTP_STATUS=$(curl -kfsS -o /dev/null -w '%{http_code}' --resolve "$DOMAIN_NAME:$PANEL_PORT:127.0.0.1" "$PANEL_URL/login" 2>/dev/null || printf 'FAILED')
else
  PANEL_HTTP_STATUS=$(curl -kfsS -o /dev/null -w '%{http_code}' "$PANEL_URL/login" 2>/dev/null || printf 'FAILED')
fi
if [[ ! "$PANEL_HTTP_STATUS" =~ ^2[0-9][0-9]$ ]]; then
  INSTALLATION_SERVICES_OK=false
fi

printf '\n'
printf '%s\n' '============================================================'
printf '                 %s INSTALLATION SUMMARY\n' "$APP_NAME"
printf '%s\n' '============================================================'
if [[ "$INSTALLATION_SERVICES_OK" == true ]]; then
  printf '  Installation Status : SUCCESS\n'
else
  printf '  Installation Status : WARNING - CHECK REQUIRED\n'
fi
printf '\n'
printf '  Application Name    : %s\n' "$APP_NAME"
printf '  Access Mode         : %s\n' "$ACCESS_LABEL"
if [[ "$ACCESS_MODE" == domain ]]; then
  printf '  Domain              : %s\n' "$DOMAIN_NAME"
else
  printf '  Public IP           : %s\n' "$PUBLIC_IP"
fi
printf '  Panel Port          : %s/tcp\n' "$PANEL_PORT"
printf '  Panel URL           : %s\n' "$PANEL_URL"
printf '  HTTP Access         : %s\n' "$HTTP_URL"
printf '  Panel HTTP Status   : %s (/login)\n' "$PANEL_HTTP_STATUS"
printf '  SSL Certificate     : %s\n' "$CERT_STATUS"
printf '  SSL Expiration      : %s\n' "$CERT_EXPIRY"
printf '\n'
printf '  Docker Services:\n'
printf '%s\n' "$SERVICE_STATUS_OUTPUT"
printf '\n'
printf '  Install Directory   : %s\n' "$INSTALL_DIR"
printf '  Admin Credentials   : %s/.admin-credentials\n' "$INSTALL_DIR"
printf '%s\n' '============================================================'
if [[ "$INSTALLATION_SERVICES_OK" == true ]]; then
  printf '  %s has been installed successfully!\n' "$APP_NAME"
  printf '  Open the Panel URL above to access your admin panel.\n'
  exit 0
fi

printf '  Installation finished with warnings. Review the service\n'
printf '  statuses above and run: docker compose -f %s/docker-compose.prod.yml ps\n' "$INSTALL_DIR"
exit 1
\n'
}

SERVICE_STATUS_OUTPUT=""
service_summary nginx
service_summary admin
service_summary backend
service_summary mongodb
service_summary redis
service_summary certbot

PANEL_HOST="${DOMAIN_NAME:-$PUBLIC_IP}"
PANEL_URL="$PUBLIC_SCHEME://$PANEL_HOST:$PANEL_PORT"
if [[ "$ACCESS_MODE" == domain && "$USE_LETSENCRYPT" == true ]]; then
  ACCESS_LABEL="Domain + Let's Encrypt HTTPS"
  HTTP_URL="http://$DOMAIN_NAME (redirects to HTTPS)"
  CERT_FILE="$INSTALL_DIR/certbot/conf/live/$DOMAIN_NAME/fullchain.pem"
elif [[ "$ACCESS_MODE" == domain ]]; then
  ACCESS_LABEL="Domain + HTTP"
  HTTP_URL="http://$DOMAIN_NAME:$PANEL_PORT"
  CERT_FILE=""
else
  ACCESS_LABEL="Public IP + self-signed HTTPS"
  HTTP_URL="Not configured"
  CERT_FILE=""
fi

CERT_STATUS="NOT CONFIGURED"
CERT_EXPIRY="N/A"
if [[ "$ACCESS_MODE" == ip ]]; then
  CERT_STATUS="SELF-SIGNED"
  CERT_FILE="$INSTALL_DIR/certbot/conf/selfsigned.crt"
elif [[ "$USE_LETSENCRYPT" == true ]]; then
  if [[ -s "$CERT_FILE" ]] && openssl x509 -in "$CERT_FILE" -noout >/dev/null 2>&1; then
    CERT_STATUS="ACTIVE (Let's Encrypt)"
    CERT_END_DATE=$(openssl x509 -in "$CERT_FILE" -noout -enddate | cut -d= -f2-)
    CERT_EXPIRY=$(date -d "$CERT_END_DATE" '+%Y-%m-%d %H:%M UTC' 2>/dev/null || printf '%s' "$CERT_END_DATE")
  else
    CERT_STATUS="MISSING / NOT VERIFIED"
    INSTALLATION_SERVICES_OK=false
  fi
fi

PANEL_HTTP_STATUS="UNVERIFIED"
if [[ "$ACCESS_MODE" == domain && "$USE_LETSENCRYPT" == true ]]; then
  PANEL_HTTP_STATUS=$(curl -kfsS -o /dev/null -w '%{http_code}' --resolve "$DOMAIN_NAME:$PANEL_PORT:127.0.0.1" "$PANEL_URL/login" 2>/dev/null || printf 'FAILED')
else
  PANEL_HTTP_STATUS=$(curl -kfsS -o /dev/null -w '%{http_code}' "$PANEL_URL/login" 2>/dev/null || printf 'FAILED')
fi
if [[ ! "$PANEL_HTTP_STATUS" =~ ^2[0-9][0-9]$ ]]; then
  INSTALLATION_SERVICES_OK=false
fi

printf '\n'
printf '%s\n' '============================================================'
printf '                 %s INSTALLATION SUMMARY\n' "$APP_NAME"
printf '%s\n' '============================================================'
if [[ "$INSTALLATION_SERVICES_OK" == true ]]; then
  printf '  Installation Status : SUCCESS\n'
else
  printf '  Installation Status : WARNING - CHECK REQUIRED\n'
fi
printf '\n'
printf '  Application Name    : %s\n' "$APP_NAME"
printf '  Access Mode         : %s\n' "$ACCESS_LABEL"
if [[ "$ACCESS_MODE" == domain ]]; then
  printf '  Domain              : %s\n' "$DOMAIN_NAME"
else
  printf '  Public IP           : %s\n' "$PUBLIC_IP"
fi
printf '  Panel Port          : %s/tcp\n' "$PANEL_PORT"
printf '  Panel URL           : %s\n' "$PANEL_URL"
printf '  HTTP Access         : %s\n' "$HTTP_URL"
printf '  Panel HTTP Status   : %s (/login)\n' "$PANEL_HTTP_STATUS"
printf '  SSL Certificate     : %s\n' "$CERT_STATUS"
printf '  SSL Expiration      : %s\n' "$CERT_EXPIRY"
printf '\n'
printf '  Docker Services:\n'
printf '%s\n' "$SERVICE_STATUS_OUTPUT"
printf '\n'
printf '  Install Directory   : %s\n' "$INSTALL_DIR"
printf '  Admin Credentials   : %s/.admin-credentials\n' "$INSTALL_DIR"
printf '%s\n' '============================================================'
if [[ "$INSTALLATION_SERVICES_OK" == true ]]; then
  printf '  %s has been installed successfully!\n' "$APP_NAME"
  printf '  Open the Panel URL above to access your admin panel.\n'
  exit 0
fi

printf '  Installation finished with warnings. Review the service\n'
printf '  statuses above and run: docker compose -f %s/docker-compose.prod.yml ps\n' "$INSTALL_DIR"
exit 1
\n'
    return
  fi

  state=$(docker inspect -f '{{.State.Status}}' "$container_id" 2>/dev/null || printf 'unknown')
  health=$(docker inspect -f '{{if .State.Health}}{{.State.Health.Status}}{{else}}none{{end}}' "$container_id" 2>/dev/null || printf 'unknown')
  if [[ "$state" != running ]]; then
    INSTALLATION_SERVICES_OK=false
    display="NOT RUNNING ($state)"
  elif [[ "$health" == unhealthy || "$health" == starting || "$health" == unknown ]]; then
    INSTALLATION_SERVICES_OK=false
    display="NOT READY ($health)"
  elif [[ "$health" == healthy ]]; then
    display="HEALTHY"
  else
    display="RUNNING"
  fi
  SERVICE_STATUS_OUTPUT+=$(printf '  %-18s %s' "$service" "$display")
}

SERVICE_STATUS_OUTPUT=""
service_summary nginx
service_summary admin
service_summary backend
service_summary mongodb
service_summary redis
service_summary certbot

PANEL_HOST="${DOMAIN_NAME:-$PUBLIC_IP}"
PANEL_URL="$PUBLIC_SCHEME://$PANEL_HOST:$PANEL_PORT"
if [[ "$ACCESS_MODE" == domain && "$USE_LETSENCRYPT" == true ]]; then
  ACCESS_LABEL="Domain + Let's Encrypt HTTPS"
  HTTP_URL="http://$DOMAIN_NAME (redirects to HTTPS)"
  CERT_FILE="$INSTALL_DIR/certbot/conf/live/$DOMAIN_NAME/fullchain.pem"
elif [[ "$ACCESS_MODE" == domain ]]; then
  ACCESS_LABEL="Domain + HTTP"
  HTTP_URL="http://$DOMAIN_NAME:$PANEL_PORT"
  CERT_FILE=""
else
  ACCESS_LABEL="Public IP + self-signed HTTPS"
  HTTP_URL="Not configured"
  CERT_FILE=""
fi

CERT_STATUS="NOT CONFIGURED"
CERT_EXPIRY="N/A"
if [[ "$ACCESS_MODE" == ip ]]; then
  CERT_STATUS="SELF-SIGNED"
  CERT_FILE="$INSTALL_DIR/certbot/conf/selfsigned.crt"
elif [[ "$USE_LETSENCRYPT" == true ]]; then
  if [[ -s "$CERT_FILE" ]] && openssl x509 -in "$CERT_FILE" -noout >/dev/null 2>&1; then
    CERT_STATUS="ACTIVE (Let's Encrypt)"
    CERT_END_DATE=$(openssl x509 -in "$CERT_FILE" -noout -enddate | cut -d= -f2-)
    CERT_EXPIRY=$(date -d "$CERT_END_DATE" '+%Y-%m-%d %H:%M UTC' 2>/dev/null || printf '%s' "$CERT_END_DATE")
  else
    CERT_STATUS="MISSING / NOT VERIFIED"
    INSTALLATION_SERVICES_OK=false
  fi
fi

PANEL_HTTP_STATUS="UNVERIFIED"
if [[ "$ACCESS_MODE" == domain && "$USE_LETSENCRYPT" == true ]]; then
  PANEL_HTTP_STATUS=$(curl -kfsS -o /dev/null -w '%{http_code}' --resolve "$DOMAIN_NAME:$PANEL_PORT:127.0.0.1" "$PANEL_URL/login" 2>/dev/null || printf 'FAILED')
else
  PANEL_HTTP_STATUS=$(curl -kfsS -o /dev/null -w '%{http_code}' "$PANEL_URL/login" 2>/dev/null || printf 'FAILED')
fi
if [[ ! "$PANEL_HTTP_STATUS" =~ ^2[0-9][0-9]$ ]]; then
  INSTALLATION_SERVICES_OK=false
fi

printf '\n'
printf '%s\n' '============================================================'
printf '                 %s INSTALLATION SUMMARY\n' "$APP_NAME"
printf '%s\n' '============================================================'
if [[ "$INSTALLATION_SERVICES_OK" == true ]]; then
  printf '  Installation Status : SUCCESS\n'
else
  printf '  Installation Status : WARNING - CHECK REQUIRED\n'
fi
printf '\n'
printf '  Application Name    : %s\n' "$APP_NAME"
printf '  Access Mode         : %s\n' "$ACCESS_LABEL"
if [[ "$ACCESS_MODE" == domain ]]; then
  printf '  Domain              : %s\n' "$DOMAIN_NAME"
else
  printf '  Public IP           : %s\n' "$PUBLIC_IP"
fi
printf '  Panel Port          : %s/tcp\n' "$PANEL_PORT"
printf '  Panel URL           : %s\n' "$PANEL_URL"
printf '  HTTP Access         : %s\n' "$HTTP_URL"
printf '  Panel HTTP Status   : %s (/login)\n' "$PANEL_HTTP_STATUS"
printf '  SSL Certificate     : %s\n' "$CERT_STATUS"
printf '  SSL Expiration      : %s\n' "$CERT_EXPIRY"
printf '\n'
printf '  Docker Services:\n'
printf '%s\n' "$SERVICE_STATUS_OUTPUT"
printf '\n'
printf '  Install Directory   : %s\n' "$INSTALL_DIR"
printf '  Admin Credentials   : %s/.admin-credentials\n' "$INSTALL_DIR"
printf '%s\n' '============================================================'
if [[ "$INSTALLATION_SERVICES_OK" == true ]]; then
  printf '  %s has been installed successfully!\n' "$APP_NAME"
  printf '  Open the Panel URL above to access your admin panel.\n'
  exit 0
fi

printf '  Installation finished with warnings. Review the service\n'
printf '  statuses above and run: docker compose -f %s/docker-compose.prod.yml ps\n' "$INSTALL_DIR"
exit 1
\n'
}

SERVICE_STATUS_OUTPUT=""
service_summary nginx
service_summary admin
service_summary backend
service_summary mongodb
service_summary redis
service_summary certbot

PANEL_HOST="${DOMAIN_NAME:-$PUBLIC_IP}"
PANEL_URL="$PUBLIC_SCHEME://$PANEL_HOST:$PANEL_PORT"
if [[ "$ACCESS_MODE" == domain && "$USE_LETSENCRYPT" == true ]]; then
  ACCESS_LABEL="Domain + Let's Encrypt HTTPS"
  HTTP_URL="http://$DOMAIN_NAME (redirects to HTTPS)"
  CERT_FILE="$INSTALL_DIR/certbot/conf/live/$DOMAIN_NAME/fullchain.pem"
elif [[ "$ACCESS_MODE" == domain ]]; then
  ACCESS_LABEL="Domain + HTTP"
  HTTP_URL="http://$DOMAIN_NAME:$PANEL_PORT"
  CERT_FILE=""
else
  ACCESS_LABEL="Public IP + self-signed HTTPS"
  HTTP_URL="Not configured"
  CERT_FILE=""
fi

CERT_STATUS="NOT CONFIGURED"
CERT_EXPIRY="N/A"
if [[ "$ACCESS_MODE" == ip ]]; then
  CERT_STATUS="SELF-SIGNED"
  CERT_FILE="$INSTALL_DIR/certbot/conf/selfsigned.crt"
elif [[ "$USE_LETSENCRYPT" == true ]]; then
  if [[ -s "$CERT_FILE" ]] && openssl x509 -in "$CERT_FILE" -noout >/dev/null 2>&1; then
    CERT_STATUS="ACTIVE (Let's Encrypt)"
    CERT_END_DATE=$(openssl x509 -in "$CERT_FILE" -noout -enddate | cut -d= -f2-)
    CERT_EXPIRY=$(date -d "$CERT_END_DATE" '+%Y-%m-%d %H:%M UTC' 2>/dev/null || printf '%s' "$CERT_END_DATE")
  else
    CERT_STATUS="MISSING / NOT VERIFIED"
    INSTALLATION_SERVICES_OK=false
  fi
fi

PANEL_HTTP_STATUS="UNVERIFIED"
if [[ "$ACCESS_MODE" == domain && "$USE_LETSENCRYPT" == true ]]; then
  PANEL_HTTP_STATUS=$(curl -kfsS -o /dev/null -w '%{http_code}' --resolve "$DOMAIN_NAME:$PANEL_PORT:127.0.0.1" "$PANEL_URL/login" 2>/dev/null || printf 'FAILED')
else
  PANEL_HTTP_STATUS=$(curl -kfsS -o /dev/null -w '%{http_code}' "$PANEL_URL/login" 2>/dev/null || printf 'FAILED')
fi
if [[ ! "$PANEL_HTTP_STATUS" =~ ^2[0-9][0-9]$ ]]; then
  INSTALLATION_SERVICES_OK=false
fi

printf '\n'
printf '%s\n' '============================================================'
printf '                 %s INSTALLATION SUMMARY\n' "$APP_NAME"
printf '%s\n' '============================================================'
if [[ "$INSTALLATION_SERVICES_OK" == true ]]; then
  printf '  Installation Status : SUCCESS\n'
else
  printf '  Installation Status : WARNING - CHECK REQUIRED\n'
fi
printf '\n'
printf '  Application Name    : %s\n' "$APP_NAME"
printf '  Access Mode         : %s\n' "$ACCESS_LABEL"
if [[ "$ACCESS_MODE" == domain ]]; then
  printf '  Domain              : %s\n' "$DOMAIN_NAME"
else
  printf '  Public IP           : %s\n' "$PUBLIC_IP"
fi
printf '  Panel Port          : %s/tcp\n' "$PANEL_PORT"
printf '  Panel URL           : %s\n' "$PANEL_URL"
printf '  HTTP Access         : %s\n' "$HTTP_URL"
printf '  Panel HTTP Status   : %s (/login)\n' "$PANEL_HTTP_STATUS"
printf '  SSL Certificate     : %s\n' "$CERT_STATUS"
printf '  SSL Expiration      : %s\n' "$CERT_EXPIRY"
printf '\n'
printf '  Docker Services:\n'
printf '%s\n' "$SERVICE_STATUS_OUTPUT"
printf '\n'
printf '  Install Directory   : %s\n' "$INSTALL_DIR"
printf '  Admin Credentials   : %s/.admin-credentials\n' "$INSTALL_DIR"
printf '%s\n' '============================================================'
if [[ "$INSTALLATION_SERVICES_OK" == true ]]; then
  printf '  %s has been installed successfully!\n' "$APP_NAME"
  printf '  Open the Panel URL above to access your admin panel.\n'
  exit 0
fi

printf '  Installation finished with warnings. Review the service\n'
printf '  statuses above and run: docker compose -f %s/docker-compose.prod.yml ps\n' "$INSTALL_DIR"
exit 1
\n'
}

SERVICE_STATUS_OUTPUT=""
service_summary nginx
service_summary admin
service_summary backend
service_summary mongodb
service_summary redis
service_summary certbot

PANEL_HOST="${DOMAIN_NAME:-$PUBLIC_IP}"
PANEL_URL="$PUBLIC_SCHEME://$PANEL_HOST:$PANEL_PORT"
if [[ "$ACCESS_MODE" == domain && "$USE_LETSENCRYPT" == true ]]; then
  ACCESS_LABEL="Domain + Let's Encrypt HTTPS"
  HTTP_URL="http://$DOMAIN_NAME (redirects to HTTPS)"
  CERT_FILE="$INSTALL_DIR/certbot/conf/live/$DOMAIN_NAME/fullchain.pem"
elif [[ "$ACCESS_MODE" == domain ]]; then
  ACCESS_LABEL="Domain + HTTP"
  HTTP_URL="http://$DOMAIN_NAME:$PANEL_PORT"
  CERT_FILE=""
else
  ACCESS_LABEL="Public IP + self-signed HTTPS"
  HTTP_URL="Not configured"
  CERT_FILE=""
fi

CERT_STATUS="NOT CONFIGURED"
CERT_EXPIRY="N/A"
if [[ "$ACCESS_MODE" == ip ]]; then
  CERT_STATUS="SELF-SIGNED"
  CERT_FILE="$INSTALL_DIR/certbot/conf/selfsigned.crt"
elif [[ "$USE_LETSENCRYPT" == true ]]; then
  if [[ -s "$CERT_FILE" ]] && openssl x509 -in "$CERT_FILE" -noout >/dev/null 2>&1; then
    CERT_STATUS="ACTIVE (Let's Encrypt)"
    CERT_END_DATE=$(openssl x509 -in "$CERT_FILE" -noout -enddate | cut -d= -f2-)
    CERT_EXPIRY=$(date -d "$CERT_END_DATE" '+%Y-%m-%d %H:%M UTC' 2>/dev/null || printf '%s' "$CERT_END_DATE")
  else
    CERT_STATUS="MISSING / NOT VERIFIED"
    INSTALLATION_SERVICES_OK=false
  fi
fi

PANEL_HTTP_STATUS="UNVERIFIED"
if [[ "$ACCESS_MODE" == domain && "$USE_LETSENCRYPT" == true ]]; then
  PANEL_HTTP_STATUS=$(curl -kfsS -o /dev/null -w '%{http_code}' --resolve "$DOMAIN_NAME:$PANEL_PORT:127.0.0.1" "$PANEL_URL/login" 2>/dev/null || printf 'FAILED')
else
  PANEL_HTTP_STATUS=$(curl -kfsS -o /dev/null -w '%{http_code}' "$PANEL_URL/login" 2>/dev/null || printf 'FAILED')
fi
if [[ ! "$PANEL_HTTP_STATUS" =~ ^2[0-9][0-9]$ ]]; then
  INSTALLATION_SERVICES_OK=false
fi

printf '\n'
printf '%s\n' '============================================================'
printf '                 %s INSTALLATION SUMMARY\n' "$APP_NAME"
printf '%s\n' '============================================================'
if [[ "$INSTALLATION_SERVICES_OK" == true ]]; then
  printf '  Installation Status : SUCCESS\n'
else
  printf '  Installation Status : WARNING - CHECK REQUIRED\n'
fi
printf '\n'
printf '  Application Name    : %s\n' "$APP_NAME"
printf '  Access Mode         : %s\n' "$ACCESS_LABEL"
if [[ "$ACCESS_MODE" == domain ]]; then
  printf '  Domain              : %s\n' "$DOMAIN_NAME"
else
  printf '  Public IP           : %s\n' "$PUBLIC_IP"
fi
printf '  Panel Port          : %s/tcp\n' "$PANEL_PORT"
printf '  Panel URL           : %s\n' "$PANEL_URL"
printf '  HTTP Access         : %s\n' "$HTTP_URL"
printf '  Panel HTTP Status   : %s (/login)\n' "$PANEL_HTTP_STATUS"
printf '  SSL Certificate     : %s\n' "$CERT_STATUS"
printf '  SSL Expiration      : %s\n' "$CERT_EXPIRY"
printf '\n'
printf '  Docker Services:\n'
printf '%s\n' "$SERVICE_STATUS_OUTPUT"
printf '\n'
printf '  Install Directory   : %s\n' "$INSTALL_DIR"
printf '  Admin Credentials   : %s/.admin-credentials\n' "$INSTALL_DIR"
printf '%s\n' '============================================================'
if [[ "$INSTALLATION_SERVICES_OK" == true ]]; then
  printf '  %s has been installed successfully!\n' "$APP_NAME"
  printf '  Open the Panel URL above to access your admin panel.\n'
  exit 0
fi

printf '  Installation finished with warnings. Review the service\n'
printf '  statuses above and run: docker compose -f %s/docker-compose.prod.yml ps\n' "$INSTALL_DIR"
exit 1
\n'
    return
  fi

  state=$(docker inspect -f '{{.State.Status}}' "$container_id" 2>/dev/null || printf 'unknown')
  health=$(docker inspect -f '{{if .State.Health}}{{.State.Health.Status}}{{else}}none{{end}}' "$container_id" 2>/dev/null || printf 'unknown')
  if [[ "$state" != running ]]; then
    INSTALLATION_SERVICES_OK=false
    display="NOT RUNNING ($state)"
  elif [[ "$health" == unhealthy || "$health" == starting || "$health" == unknown ]]; then
    INSTALLATION_SERVICES_OK=false
    display="NOT READY ($health)"
  elif [[ "$health" == healthy ]]; then
    display="HEALTHY"
  else
    display="RUNNING"
  fi
  SERVICE_STATUS_OUTPUT+=$(printf '  %-18s %s\n' "$service" "$display")
}

SERVICE_STATUS_OUTPUT=""
service_summary nginx
service_summary admin
service_summary backend
service_summary mongodb
service_summary redis
service_summary certbot

PANEL_HOST="${DOMAIN_NAME:-$PUBLIC_IP}"
PANEL_URL="$PUBLIC_SCHEME://$PANEL_HOST:$PANEL_PORT"
if [[ "$ACCESS_MODE" == domain && "$USE_LETSENCRYPT" == true ]]; then
  ACCESS_LABEL="Domain + Let's Encrypt HTTPS"
  HTTP_URL="http://$DOMAIN_NAME (redirects to HTTPS)"
  CERT_FILE="$INSTALL_DIR/certbot/conf/live/$DOMAIN_NAME/fullchain.pem"
elif [[ "$ACCESS_MODE" == domain ]]; then
  ACCESS_LABEL="Domain + HTTP"
  HTTP_URL="http://$DOMAIN_NAME:$PANEL_PORT"
  CERT_FILE=""
else
  ACCESS_LABEL="Public IP + self-signed HTTPS"
  HTTP_URL="Not configured"
  CERT_FILE=""
fi

CERT_STATUS="NOT CONFIGURED"
CERT_EXPIRY="N/A"
if [[ "$ACCESS_MODE" == ip ]]; then
  CERT_STATUS="SELF-SIGNED"
  CERT_FILE="$INSTALL_DIR/certbot/conf/selfsigned.crt"
elif [[ "$USE_LETSENCRYPT" == true ]]; then
  if [[ -s "$CERT_FILE" ]] && openssl x509 -in "$CERT_FILE" -noout >/dev/null 2>&1; then
    CERT_STATUS="ACTIVE (Let's Encrypt)"
    CERT_END_DATE=$(openssl x509 -in "$CERT_FILE" -noout -enddate | cut -d= -f2-)
    CERT_EXPIRY=$(date -d "$CERT_END_DATE" '+%Y-%m-%d %H:%M UTC' 2>/dev/null || printf '%s' "$CERT_END_DATE")
  else
    CERT_STATUS="MISSING / NOT VERIFIED"
    INSTALLATION_SERVICES_OK=false
  fi
fi

PANEL_HTTP_STATUS="UNVERIFIED"
if [[ "$ACCESS_MODE" == domain && "$USE_LETSENCRYPT" == true ]]; then
  PANEL_HTTP_STATUS=$(curl -kfsS -o /dev/null -w '%{http_code}' --resolve "$DOMAIN_NAME:$PANEL_PORT:127.0.0.1" "$PANEL_URL/login" 2>/dev/null || printf 'FAILED')
else
  PANEL_HTTP_STATUS=$(curl -kfsS -o /dev/null -w '%{http_code}' "$PANEL_URL/login" 2>/dev/null || printf 'FAILED')
fi
if [[ ! "$PANEL_HTTP_STATUS" =~ ^2[0-9][0-9]$ ]]; then
  INSTALLATION_SERVICES_OK=false
fi

printf '\n'
printf '%s\n' '============================================================'
printf '                 %s INSTALLATION SUMMARY\n' "$APP_NAME"
printf '%s\n' '============================================================'
if [[ "$INSTALLATION_SERVICES_OK" == true ]]; then
  printf '  Installation Status : SUCCESS\n'
else
  printf '  Installation Status : WARNING - CHECK REQUIRED\n'
fi
printf '\n'
printf '  Application Name    : %s\n' "$APP_NAME"
printf '  Access Mode         : %s\n' "$ACCESS_LABEL"
if [[ "$ACCESS_MODE" == domain ]]; then
  printf '  Domain              : %s\n' "$DOMAIN_NAME"
else
  printf '  Public IP           : %s\n' "$PUBLIC_IP"
fi
printf '  Panel Port          : %s/tcp\n' "$PANEL_PORT"
printf '  Panel URL           : %s\n' "$PANEL_URL"
printf '  HTTP Access         : %s\n' "$HTTP_URL"
printf '  Panel HTTP Status   : %s (/login)\n' "$PANEL_HTTP_STATUS"
printf '  SSL Certificate     : %s\n' "$CERT_STATUS"
printf '  SSL Expiration      : %s\n' "$CERT_EXPIRY"
printf '\n'
printf '  Docker Services:\n'
printf '%s\n' "$SERVICE_STATUS_OUTPUT"
printf '\n'
printf '  Install Directory   : %s\n' "$INSTALL_DIR"
printf '  Admin Credentials   : %s/.admin-credentials\n' "$INSTALL_DIR"
printf '%s\n' '============================================================'
if [[ "$INSTALLATION_SERVICES_OK" == true ]]; then
  printf '  %s has been installed successfully!\n' "$APP_NAME"
  printf '  Open the Panel URL above to access your admin panel.\n'
  exit 0
fi

printf '  Installation finished with warnings. Review the service\n'
printf '  statuses above and run: docker compose -f %s/docker-compose.prod.yml ps\n' "$INSTALL_DIR"
exit 1
\n'
}

SERVICE_STATUS_OUTPUT=""
service_summary nginx
service_summary admin
service_summary backend
service_summary mongodb
service_summary redis
service_summary certbot

PANEL_HOST="${DOMAIN_NAME:-$PUBLIC_IP}"
PANEL_URL="$PUBLIC_SCHEME://$PANEL_HOST:$PANEL_PORT"
if [[ "$ACCESS_MODE" == domain && "$USE_LETSENCRYPT" == true ]]; then
  ACCESS_LABEL="Domain + Let's Encrypt HTTPS"
  HTTP_URL="http://$DOMAIN_NAME (redirects to HTTPS)"
  CERT_FILE="$INSTALL_DIR/certbot/conf/live/$DOMAIN_NAME/fullchain.pem"
elif [[ "$ACCESS_MODE" == domain ]]; then
  ACCESS_LABEL="Domain + HTTP"
  HTTP_URL="http://$DOMAIN_NAME:$PANEL_PORT"
  CERT_FILE=""
else
  ACCESS_LABEL="Public IP + self-signed HTTPS"
  HTTP_URL="Not configured"
  CERT_FILE=""
fi

CERT_STATUS="NOT CONFIGURED"
CERT_EXPIRY="N/A"
if [[ "$ACCESS_MODE" == ip ]]; then
  CERT_STATUS="SELF-SIGNED"
  CERT_FILE="$INSTALL_DIR/certbot/conf/selfsigned.crt"
elif [[ "$USE_LETSENCRYPT" == true ]]; then
  if [[ -s "$CERT_FILE" ]] && openssl x509 -in "$CERT_FILE" -noout >/dev/null 2>&1; then
    CERT_STATUS="ACTIVE (Let's Encrypt)"
    CERT_END_DATE=$(openssl x509 -in "$CERT_FILE" -noout -enddate | cut -d= -f2-)
    CERT_EXPIRY=$(date -d "$CERT_END_DATE" '+%Y-%m-%d %H:%M UTC' 2>/dev/null || printf '%s' "$CERT_END_DATE")
  else
    CERT_STATUS="MISSING / NOT VERIFIED"
    INSTALLATION_SERVICES_OK=false
  fi
fi

PANEL_HTTP_STATUS="UNVERIFIED"
if [[ "$ACCESS_MODE" == domain && "$USE_LETSENCRYPT" == true ]]; then
  PANEL_HTTP_STATUS=$(curl -kfsS -o /dev/null -w '%{http_code}' --resolve "$DOMAIN_NAME:$PANEL_PORT:127.0.0.1" "$PANEL_URL/login" 2>/dev/null || printf 'FAILED')
else
  PANEL_HTTP_STATUS=$(curl -kfsS -o /dev/null -w '%{http_code}' "$PANEL_URL/login" 2>/dev/null || printf 'FAILED')
fi
if [[ ! "$PANEL_HTTP_STATUS" =~ ^2[0-9][0-9]$ ]]; then
  INSTALLATION_SERVICES_OK=false
fi

printf '\n'
printf '%s\n' '============================================================'
printf '                 %s INSTALLATION SUMMARY\n' "$APP_NAME"
printf '%s\n' '============================================================'
if [[ "$INSTALLATION_SERVICES_OK" == true ]]; then
  printf '  Installation Status : SUCCESS\n'
else
  printf '  Installation Status : WARNING - CHECK REQUIRED\n'
fi
printf '\n'
printf '  Application Name    : %s\n' "$APP_NAME"
printf '  Access Mode         : %s\n' "$ACCESS_LABEL"
if [[ "$ACCESS_MODE" == domain ]]; then
  printf '  Domain              : %s\n' "$DOMAIN_NAME"
else
  printf '  Public IP           : %s\n' "$PUBLIC_IP"
fi
printf '  Panel Port          : %s/tcp\n' "$PANEL_PORT"
printf '  Panel URL           : %s\n' "$PANEL_URL"
printf '  HTTP Access         : %s\n' "$HTTP_URL"
printf '  Panel HTTP Status   : %s (/login)\n' "$PANEL_HTTP_STATUS"
printf '  SSL Certificate     : %s\n' "$CERT_STATUS"
printf '  SSL Expiration      : %s\n' "$CERT_EXPIRY"
printf '\n'
printf '  Docker Services:\n'
printf '%s\n' "$SERVICE_STATUS_OUTPUT"
printf '\n'
printf '  Install Directory   : %s\n' "$INSTALL_DIR"
printf '  Admin Credentials   : %s/.admin-credentials\n' "$INSTALL_DIR"
printf '%s\n' '============================================================'
if [[ "$INSTALLATION_SERVICES_OK" == true ]]; then
  printf '  %s has been installed successfully!\n' "$APP_NAME"
  printf '  Open the Panel URL above to access your admin panel.\n'
  exit 0
fi

printf '  Installation finished with warnings. Review the service\n'
printf '  statuses above and run: docker compose -f %s/docker-compose.prod.yml ps\n' "$INSTALL_DIR"
exit 1
\n'
    return
  fi

  state=$(docker inspect -f '{{.State.Status}}' "$container_id" 2>/dev/null || printf 'unknown')
  health=$(docker inspect -f '{{if .State.Health}}{{.State.Health.Status}}{{else}}none{{end}}' "$container_id" 2>/dev/null || printf 'unknown')
  if [[ "$state" != running ]]; then
    INSTALLATION_SERVICES_OK=false
    display="NOT RUNNING ($state)"
  elif [[ "$health" == unhealthy || "$health" == starting || "$health" == unknown ]]; then
    INSTALLATION_SERVICES_OK=false
    display="NOT READY ($health)"
  elif [[ "$health" == healthy ]]; then
    display="HEALTHY"
  else
    display="RUNNING"
  fi
  SERVICE_STATUS_OUTPUT+=$(printf '  %-18s %s' "$service" "$display")
}

SERVICE_STATUS_OUTPUT=""
service_summary nginx
service_summary admin
service_summary backend
service_summary mongodb
service_summary redis
service_summary certbot

PANEL_HOST="${DOMAIN_NAME:-$PUBLIC_IP}"
PANEL_URL="$PUBLIC_SCHEME://$PANEL_HOST:$PANEL_PORT"
if [[ "$ACCESS_MODE" == domain && "$USE_LETSENCRYPT" == true ]]; then
  ACCESS_LABEL="Domain + Let's Encrypt HTTPS"
  HTTP_URL="http://$DOMAIN_NAME (redirects to HTTPS)"
  CERT_FILE="$INSTALL_DIR/certbot/conf/live/$DOMAIN_NAME/fullchain.pem"
elif [[ "$ACCESS_MODE" == domain ]]; then
  ACCESS_LABEL="Domain + HTTP"
  HTTP_URL="http://$DOMAIN_NAME:$PANEL_PORT"
  CERT_FILE=""
else
  ACCESS_LABEL="Public IP + self-signed HTTPS"
  HTTP_URL="Not configured"
  CERT_FILE=""
fi

CERT_STATUS="NOT CONFIGURED"
CERT_EXPIRY="N/A"
if [[ "$ACCESS_MODE" == ip ]]; then
  CERT_STATUS="SELF-SIGNED"
  CERT_FILE="$INSTALL_DIR/certbot/conf/selfsigned.crt"
elif [[ "$USE_LETSENCRYPT" == true ]]; then
  if [[ -s "$CERT_FILE" ]] && openssl x509 -in "$CERT_FILE" -noout >/dev/null 2>&1; then
    CERT_STATUS="ACTIVE (Let's Encrypt)"
    CERT_END_DATE=$(openssl x509 -in "$CERT_FILE" -noout -enddate | cut -d= -f2-)
    CERT_EXPIRY=$(date -d "$CERT_END_DATE" '+%Y-%m-%d %H:%M UTC' 2>/dev/null || printf '%s' "$CERT_END_DATE")
  else
    CERT_STATUS="MISSING / NOT VERIFIED"
    INSTALLATION_SERVICES_OK=false
  fi
fi

PANEL_HTTP_STATUS="UNVERIFIED"
if [[ "$ACCESS_MODE" == domain && "$USE_LETSENCRYPT" == true ]]; then
  PANEL_HTTP_STATUS=$(curl -kfsS -o /dev/null -w '%{http_code}' --resolve "$DOMAIN_NAME:$PANEL_PORT:127.0.0.1" "$PANEL_URL/login" 2>/dev/null || printf 'FAILED')
else
  PANEL_HTTP_STATUS=$(curl -kfsS -o /dev/null -w '%{http_code}' "$PANEL_URL/login" 2>/dev/null || printf 'FAILED')
fi
if [[ ! "$PANEL_HTTP_STATUS" =~ ^2[0-9][0-9]$ ]]; then
  INSTALLATION_SERVICES_OK=false
fi

printf '\n'
printf '%s\n' '============================================================'
printf '                 %s INSTALLATION SUMMARY\n' "$APP_NAME"
printf '%s\n' '============================================================'
if [[ "$INSTALLATION_SERVICES_OK" == true ]]; then
  printf '  Installation Status : SUCCESS\n'
else
  printf '  Installation Status : WARNING - CHECK REQUIRED\n'
fi
printf '\n'
printf '  Application Name    : %s\n' "$APP_NAME"
printf '  Access Mode         : %s\n' "$ACCESS_LABEL"
if [[ "$ACCESS_MODE" == domain ]]; then
  printf '  Domain              : %s\n' "$DOMAIN_NAME"
else
  printf '  Public IP           : %s\n' "$PUBLIC_IP"
fi
printf '  Panel Port          : %s/tcp\n' "$PANEL_PORT"
printf '  Panel URL           : %s\n' "$PANEL_URL"
printf '  HTTP Access         : %s\n' "$HTTP_URL"
printf '  Panel HTTP Status   : %s (/login)\n' "$PANEL_HTTP_STATUS"
printf '  SSL Certificate     : %s\n' "$CERT_STATUS"
printf '  SSL Expiration      : %s\n' "$CERT_EXPIRY"
printf '\n'
printf '  Docker Services:\n'
printf '%s\n' "$SERVICE_STATUS_OUTPUT"
printf '\n'
printf '  Install Directory   : %s\n' "$INSTALL_DIR"
printf '  Admin Credentials   : %s/.admin-credentials\n' "$INSTALL_DIR"
printf '%s\n' '============================================================'
if [[ "$INSTALLATION_SERVICES_OK" == true ]]; then
  printf '  %s has been installed successfully!\n' "$APP_NAME"
  printf '  Open the Panel URL above to access your admin panel.\n'
  exit 0
fi

printf '  Installation finished with warnings. Review the service\n'
printf '  statuses above and run: docker compose -f %s/docker-compose.prod.yml ps\n' "$INSTALL_DIR"
exit 1
\n'
}

SERVICE_STATUS_OUTPUT=""
service_summary nginx
service_summary admin
service_summary backend
service_summary mongodb
service_summary redis
service_summary certbot

PANEL_HOST="${DOMAIN_NAME:-$PUBLIC_IP}"
PANEL_URL="$PUBLIC_SCHEME://$PANEL_HOST:$PANEL_PORT"
if [[ "$ACCESS_MODE" == domain && "$USE_LETSENCRYPT" == true ]]; then
  ACCESS_LABEL="Domain + Let's Encrypt HTTPS"
  HTTP_URL="http://$DOMAIN_NAME (redirects to HTTPS)"
  CERT_FILE="$INSTALL_DIR/certbot/conf/live/$DOMAIN_NAME/fullchain.pem"
elif [[ "$ACCESS_MODE" == domain ]]; then
  ACCESS_LABEL="Domain + HTTP"
  HTTP_URL="http://$DOMAIN_NAME:$PANEL_PORT"
  CERT_FILE=""
else
  ACCESS_LABEL="Public IP + self-signed HTTPS"
  HTTP_URL="Not configured"
  CERT_FILE=""
fi

CERT_STATUS="NOT CONFIGURED"
CERT_EXPIRY="N/A"
if [[ "$ACCESS_MODE" == ip ]]; then
  CERT_STATUS="SELF-SIGNED"
  CERT_FILE="$INSTALL_DIR/certbot/conf/selfsigned.crt"
elif [[ "$USE_LETSENCRYPT" == true ]]; then
  if [[ -s "$CERT_FILE" ]] && openssl x509 -in "$CERT_FILE" -noout >/dev/null 2>&1; then
    CERT_STATUS="ACTIVE (Let's Encrypt)"
    CERT_END_DATE=$(openssl x509 -in "$CERT_FILE" -noout -enddate | cut -d= -f2-)
    CERT_EXPIRY=$(date -d "$CERT_END_DATE" '+%Y-%m-%d %H:%M UTC' 2>/dev/null || printf '%s' "$CERT_END_DATE")
  else
    CERT_STATUS="MISSING / NOT VERIFIED"
    INSTALLATION_SERVICES_OK=false
  fi
fi

PANEL_HTTP_STATUS="UNVERIFIED"
if [[ "$ACCESS_MODE" == domain && "$USE_LETSENCRYPT" == true ]]; then
  PANEL_HTTP_STATUS=$(curl -kfsS -o /dev/null -w '%{http_code}' --resolve "$DOMAIN_NAME:$PANEL_PORT:127.0.0.1" "$PANEL_URL/login" 2>/dev/null || printf 'FAILED')
else
  PANEL_HTTP_STATUS=$(curl -kfsS -o /dev/null -w '%{http_code}' "$PANEL_URL/login" 2>/dev/null || printf 'FAILED')
fi
if [[ ! "$PANEL_HTTP_STATUS" =~ ^2[0-9][0-9]$ ]]; then
  INSTALLATION_SERVICES_OK=false
fi

printf '\n'
printf '%s\n' '============================================================'
printf '                 %s INSTALLATION SUMMARY\n' "$APP_NAME"
printf '%s\n' '============================================================'
if [[ "$INSTALLATION_SERVICES_OK" == true ]]; then
  printf '  Installation Status : SUCCESS\n'
else
  printf '  Installation Status : WARNING - CHECK REQUIRED\n'
fi
printf '\n'
printf '  Application Name    : %s\n' "$APP_NAME"
printf '  Access Mode         : %s\n' "$ACCESS_LABEL"
if [[ "$ACCESS_MODE" == domain ]]; then
  printf '  Domain              : %s\n' "$DOMAIN_NAME"
else
  printf '  Public IP           : %s\n' "$PUBLIC_IP"
fi
printf '  Panel Port          : %s/tcp\n' "$PANEL_PORT"
printf '  Panel URL           : %s\n' "$PANEL_URL"
printf '  HTTP Access         : %s\n' "$HTTP_URL"
printf '  Panel HTTP Status   : %s (/login)\n' "$PANEL_HTTP_STATUS"
printf '  SSL Certificate     : %s\n' "$CERT_STATUS"
printf '  SSL Expiration      : %s\n' "$CERT_EXPIRY"
printf '\n'
printf '  Docker Services:\n'
printf '%s\n' "$SERVICE_STATUS_OUTPUT"
printf '\n'
printf '  Install Directory   : %s\n' "$INSTALL_DIR"
printf '  Admin Credentials   : %s/.admin-credentials\n' "$INSTALL_DIR"
printf '%s\n' '============================================================'
if [[ "$INSTALLATION_SERVICES_OK" == true ]]; then
  printf '  %s has been installed successfully!\n' "$APP_NAME"
  printf '  Open the Panel URL above to access your admin panel.\n'
  exit 0
fi

printf '  Installation finished with warnings. Review the service\n'
printf '  statuses above and run: docker compose -f %s/docker-compose.prod.yml ps\n' "$INSTALL_DIR"
exit 1
\n'
    return
  fi

  state=$(docker inspect -f '{{.State.Status}}' "$container_id" 2>/dev/null || printf 'unknown')
  health=$(docker inspect -f '{{if .State.Health}}{{.State.Health.Status}}{{else}}none{{end}}' "$container_id" 2>/dev/null || printf 'unknown')
  if [[ "$state" != running ]]; then
    INSTALLATION_SERVICES_OK=false
    display="NOT RUNNING ($state)"
  elif [[ "$health" == unhealthy || "$health" == starting || "$health" == unknown ]]; then
    INSTALLATION_SERVICES_OK=false
    display="NOT READY ($health)"
  elif [[ "$health" == healthy ]]; then
    display="HEALTHY"
  else
    display="RUNNING"
  fi
  SERVICE_STATUS_OUTPUT+=$(printf '  %-18s %s' "$service" "$display")
}

SERVICE_STATUS_OUTPUT=""
service_summary nginx
service_summary admin
service_summary backend
service_summary mongodb
service_summary redis
service_summary certbot

PANEL_HOST="${DOMAIN_NAME:-$PUBLIC_IP}"
PANEL_URL="$PUBLIC_SCHEME://$PANEL_HOST:$PANEL_PORT"
if [[ "$ACCESS_MODE" == domain && "$USE_LETSENCRYPT" == true ]]; then
  ACCESS_LABEL="Domain + Let's Encrypt HTTPS"
  HTTP_URL="http://$DOMAIN_NAME (redirects to HTTPS)"
  CERT_FILE="$INSTALL_DIR/certbot/conf/live/$DOMAIN_NAME/fullchain.pem"
elif [[ "$ACCESS_MODE" == domain ]]; then
  ACCESS_LABEL="Domain + HTTP"
  HTTP_URL="http://$DOMAIN_NAME:$PANEL_PORT"
  CERT_FILE=""
else
  ACCESS_LABEL="Public IP + self-signed HTTPS"
  HTTP_URL="Not configured"
  CERT_FILE=""
fi

CERT_STATUS="NOT CONFIGURED"
CERT_EXPIRY="N/A"
if [[ "$ACCESS_MODE" == ip ]]; then
  CERT_STATUS="SELF-SIGNED"
  CERT_FILE="$INSTALL_DIR/certbot/conf/selfsigned.crt"
elif [[ "$USE_LETSENCRYPT" == true ]]; then
  if [[ -s "$CERT_FILE" ]] && openssl x509 -in "$CERT_FILE" -noout >/dev/null 2>&1; then
    CERT_STATUS="ACTIVE (Let's Encrypt)"
    CERT_END_DATE=$(openssl x509 -in "$CERT_FILE" -noout -enddate | cut -d= -f2-)
    CERT_EXPIRY=$(date -d "$CERT_END_DATE" '+%Y-%m-%d %H:%M UTC' 2>/dev/null || printf '%s' "$CERT_END_DATE")
  else
    CERT_STATUS="MISSING / NOT VERIFIED"
    INSTALLATION_SERVICES_OK=false
  fi
fi

PANEL_HTTP_STATUS="UNVERIFIED"
if [[ "$ACCESS_MODE" == domain && "$USE_LETSENCRYPT" == true ]]; then
  PANEL_HTTP_STATUS=$(curl -kfsS -o /dev/null -w '%{http_code}' --resolve "$DOMAIN_NAME:$PANEL_PORT:127.0.0.1" "$PANEL_URL/login" 2>/dev/null || printf 'FAILED')
else
  PANEL_HTTP_STATUS=$(curl -kfsS -o /dev/null -w '%{http_code}' "$PANEL_URL/login" 2>/dev/null || printf 'FAILED')
fi
if [[ ! "$PANEL_HTTP_STATUS" =~ ^2[0-9][0-9]$ ]]; then
  INSTALLATION_SERVICES_OK=false
fi

printf '\n'
printf '%s\n' '============================================================'
printf '                 %s INSTALLATION SUMMARY\n' "$APP_NAME"
printf '%s\n' '============================================================'
if [[ "$INSTALLATION_SERVICES_OK" == true ]]; then
  printf '  Installation Status : SUCCESS\n'
else
  printf '  Installation Status : WARNING - CHECK REQUIRED\n'
fi
printf '\n'
printf '  Application Name    : %s\n' "$APP_NAME"
printf '  Access Mode         : %s\n' "$ACCESS_LABEL"
if [[ "$ACCESS_MODE" == domain ]]; then
  printf '  Domain              : %s\n' "$DOMAIN_NAME"
else
  printf '  Public IP           : %s\n' "$PUBLIC_IP"
fi
printf '  Panel Port          : %s/tcp\n' "$PANEL_PORT"
printf '  Panel URL           : %s\n' "$PANEL_URL"
printf '  HTTP Access         : %s\n' "$HTTP_URL"
printf '  Panel HTTP Status   : %s (/login)\n' "$PANEL_HTTP_STATUS"
printf '  SSL Certificate     : %s\n' "$CERT_STATUS"
printf '  SSL Expiration      : %s\n' "$CERT_EXPIRY"
printf '\n'
printf '  Docker Services:\n'
printf '%s\n' "$SERVICE_STATUS_OUTPUT"
printf '\n'
printf '  Install Directory   : %s\n' "$INSTALL_DIR"
printf '  Admin Credentials   : %s/.admin-credentials\n' "$INSTALL_DIR"
printf '%s\n' '============================================================'
if [[ "$INSTALLATION_SERVICES_OK" == true ]]; then
  printf '  %s has been installed successfully!\n' "$APP_NAME"
  printf '  Open the Panel URL above to access your admin panel.\n'
  exit 0
fi

printf '  Installation finished with warnings. Review the service\n'
printf '  statuses above and run: docker compose -f %s/docker-compose.prod.yml ps\n' "$INSTALL_DIR"
exit 1
\n'
    return
  fi

  state=$(docker inspect -f '{{.State.Status}}' "$container_id" 2>/dev/null || printf 'unknown')
  health=$(docker inspect -f '{{if .State.Health}}{{.State.Health.Status}}{{else}}none{{end}}' "$container_id" 2>/dev/null || printf 'unknown')
  if [[ "$state" != running ]]; then
    INSTALLATION_SERVICES_OK=false
    display="NOT RUNNING ($state)"
  elif [[ "$health" == unhealthy || "$health" == starting || "$health" == unknown ]]; then
    INSTALLATION_SERVICES_OK=false
    display="NOT READY ($health)"
  elif [[ "$health" == healthy ]]; then
    display="HEALTHY"
  else
    display="RUNNING"
  fi
  SERVICE_STATUS_OUTPUT+=$(printf '  %-18s %s\n' "$service" "$display")
}

SERVICE_STATUS_OUTPUT=""
service_summary nginx
service_summary admin
service_summary backend
service_summary mongodb
service_summary redis
service_summary certbot

PANEL_HOST="${DOMAIN_NAME:-$PUBLIC_IP}"
PANEL_URL="$PUBLIC_SCHEME://$PANEL_HOST:$PANEL_PORT"
if [[ "$ACCESS_MODE" == domain && "$USE_LETSENCRYPT" == true ]]; then
  ACCESS_LABEL="Domain + Let's Encrypt HTTPS"
  HTTP_URL="http://$DOMAIN_NAME (redirects to HTTPS)"
  CERT_FILE="$INSTALL_DIR/certbot/conf/live/$DOMAIN_NAME/fullchain.pem"
elif [[ "$ACCESS_MODE" == domain ]]; then
  ACCESS_LABEL="Domain + HTTP"
  HTTP_URL="http://$DOMAIN_NAME:$PANEL_PORT"
  CERT_FILE=""
else
  ACCESS_LABEL="Public IP + self-signed HTTPS"
  HTTP_URL="Not configured"
  CERT_FILE=""
fi

CERT_STATUS="NOT CONFIGURED"
CERT_EXPIRY="N/A"
if [[ "$ACCESS_MODE" == ip ]]; then
  CERT_STATUS="SELF-SIGNED"
  CERT_FILE="$INSTALL_DIR/certbot/conf/selfsigned.crt"
elif [[ "$USE_LETSENCRYPT" == true ]]; then
  if [[ -s "$CERT_FILE" ]] && openssl x509 -in "$CERT_FILE" -noout >/dev/null 2>&1; then
    CERT_STATUS="ACTIVE (Let's Encrypt)"
    CERT_END_DATE=$(openssl x509 -in "$CERT_FILE" -noout -enddate | cut -d= -f2-)
    CERT_EXPIRY=$(date -d "$CERT_END_DATE" '+%Y-%m-%d %H:%M UTC' 2>/dev/null || printf '%s' "$CERT_END_DATE")
  else
    CERT_STATUS="MISSING / NOT VERIFIED"
    INSTALLATION_SERVICES_OK=false
  fi
fi

PANEL_HTTP_STATUS="UNVERIFIED"
if [[ "$ACCESS_MODE" == domain && "$USE_LETSENCRYPT" == true ]]; then
  PANEL_HTTP_STATUS=$(curl -kfsS -o /dev/null -w '%{http_code}' --resolve "$DOMAIN_NAME:$PANEL_PORT:127.0.0.1" "$PANEL_URL/login" 2>/dev/null || printf 'FAILED')
else
  PANEL_HTTP_STATUS=$(curl -kfsS -o /dev/null -w '%{http_code}' "$PANEL_URL/login" 2>/dev/null || printf 'FAILED')
fi
if [[ ! "$PANEL_HTTP_STATUS" =~ ^2[0-9][0-9]$ ]]; then
  INSTALLATION_SERVICES_OK=false
fi

printf '\n'
printf '%s\n' '============================================================'
printf '                 %s INSTALLATION SUMMARY\n' "$APP_NAME"
printf '%s\n' '============================================================'
if [[ "$INSTALLATION_SERVICES_OK" == true ]]; then
  printf '  Installation Status : SUCCESS\n'
else
  printf '  Installation Status : WARNING - CHECK REQUIRED\n'
fi
printf '\n'
printf '  Application Name    : %s\n' "$APP_NAME"
printf '  Access Mode         : %s\n' "$ACCESS_LABEL"
if [[ "$ACCESS_MODE" == domain ]]; then
  printf '  Domain              : %s\n' "$DOMAIN_NAME"
else
  printf '  Public IP           : %s\n' "$PUBLIC_IP"
fi
printf '  Panel Port          : %s/tcp\n' "$PANEL_PORT"
printf '  Panel URL           : %s\n' "$PANEL_URL"
printf '  HTTP Access         : %s\n' "$HTTP_URL"
printf '  Panel HTTP Status   : %s (/login)\n' "$PANEL_HTTP_STATUS"
printf '  SSL Certificate     : %s\n' "$CERT_STATUS"
printf '  SSL Expiration      : %s\n' "$CERT_EXPIRY"
printf '\n'
printf '  Docker Services:\n'
printf '%s\n' "$SERVICE_STATUS_OUTPUT"
printf '\n'
printf '  Install Directory   : %s\n' "$INSTALL_DIR"
printf '  Admin Credentials   : %s/.admin-credentials\n' "$INSTALL_DIR"
printf '%s\n' '============================================================'
if [[ "$INSTALLATION_SERVICES_OK" == true ]]; then
  printf '  %s has been installed successfully!\n' "$APP_NAME"
  printf '  Open the Panel URL above to access your admin panel.\n'
  exit 0
fi

printf '  Installation finished with warnings. Review the service\n'
printf '  statuses above and run: docker compose -f %s/docker-compose.prod.yml ps\n' "$INSTALL_DIR"
exit 1
\n'
}

SERVICE_STATUS_OUTPUT=""
service_summary nginx
service_summary admin
service_summary backend
service_summary mongodb
service_summary redis
service_summary certbot

PANEL_HOST="${DOMAIN_NAME:-$PUBLIC_IP}"
PANEL_URL="$PUBLIC_SCHEME://$PANEL_HOST:$PANEL_PORT"
if [[ "$ACCESS_MODE" == domain && "$USE_LETSENCRYPT" == true ]]; then
  ACCESS_LABEL="Domain + Let's Encrypt HTTPS"
  HTTP_URL="http://$DOMAIN_NAME (redirects to HTTPS)"
  CERT_FILE="$INSTALL_DIR/certbot/conf/live/$DOMAIN_NAME/fullchain.pem"
elif [[ "$ACCESS_MODE" == domain ]]; then
  ACCESS_LABEL="Domain + HTTP"
  HTTP_URL="http://$DOMAIN_NAME:$PANEL_PORT"
  CERT_FILE=""
else
  ACCESS_LABEL="Public IP + self-signed HTTPS"
  HTTP_URL="Not configured"
  CERT_FILE=""
fi

CERT_STATUS="NOT CONFIGURED"
CERT_EXPIRY="N/A"
if [[ "$ACCESS_MODE" == ip ]]; then
  CERT_STATUS="SELF-SIGNED"
  CERT_FILE="$INSTALL_DIR/certbot/conf/selfsigned.crt"
elif [[ "$USE_LETSENCRYPT" == true ]]; then
  if [[ -s "$CERT_FILE" ]] && openssl x509 -in "$CERT_FILE" -noout >/dev/null 2>&1; then
    CERT_STATUS="ACTIVE (Let's Encrypt)"
    CERT_END_DATE=$(openssl x509 -in "$CERT_FILE" -noout -enddate | cut -d= -f2-)
    CERT_EXPIRY=$(date -d "$CERT_END_DATE" '+%Y-%m-%d %H:%M UTC' 2>/dev/null || printf '%s' "$CERT_END_DATE")
  else
    CERT_STATUS="MISSING / NOT VERIFIED"
    INSTALLATION_SERVICES_OK=false
  fi
fi

PANEL_HTTP_STATUS="UNVERIFIED"
if [[ "$ACCESS_MODE" == domain && "$USE_LETSENCRYPT" == true ]]; then
  PANEL_HTTP_STATUS=$(curl -kfsS -o /dev/null -w '%{http_code}' --resolve "$DOMAIN_NAME:$PANEL_PORT:127.0.0.1" "$PANEL_URL/login" 2>/dev/null || printf 'FAILED')
else
  PANEL_HTTP_STATUS=$(curl -kfsS -o /dev/null -w '%{http_code}' "$PANEL_URL/login" 2>/dev/null || printf 'FAILED')
fi
if [[ ! "$PANEL_HTTP_STATUS" =~ ^2[0-9][0-9]$ ]]; then
  INSTALLATION_SERVICES_OK=false
fi

printf '\n'
printf '%s\n' '============================================================'
printf '                 %s INSTALLATION SUMMARY\n' "$APP_NAME"
printf '%s\n' '============================================================'
if [[ "$INSTALLATION_SERVICES_OK" == true ]]; then
  printf '  Installation Status : SUCCESS\n'
else
  printf '  Installation Status : WARNING - CHECK REQUIRED\n'
fi
printf '\n'
printf '  Application Name    : %s\n' "$APP_NAME"
printf '  Access Mode         : %s\n' "$ACCESS_LABEL"
if [[ "$ACCESS_MODE" == domain ]]; then
  printf '  Domain              : %s\n' "$DOMAIN_NAME"
else
  printf '  Public IP           : %s\n' "$PUBLIC_IP"
fi
printf '  Panel Port          : %s/tcp\n' "$PANEL_PORT"
printf '  Panel URL           : %s\n' "$PANEL_URL"
printf '  HTTP Access         : %s\n' "$HTTP_URL"
printf '  Panel HTTP Status   : %s (/login)\n' "$PANEL_HTTP_STATUS"
printf '  SSL Certificate     : %s\n' "$CERT_STATUS"
printf '  SSL Expiration      : %s\n' "$CERT_EXPIRY"
printf '\n'
printf '  Docker Services:\n'
printf '%s\n' "$SERVICE_STATUS_OUTPUT"
printf '\n'
printf '  Install Directory   : %s\n' "$INSTALL_DIR"
printf '  Admin Credentials   : %s/.admin-credentials\n' "$INSTALL_DIR"
printf '%s\n' '============================================================'
if [[ "$INSTALLATION_SERVICES_OK" == true ]]; then
  printf '  %s has been installed successfully!\n' "$APP_NAME"
  printf '  Open the Panel URL above to access your admin panel.\n'
  exit 0
fi

printf '  Installation finished with warnings. Review the service\n'
printf '  statuses above and run: docker compose -f %s/docker-compose.prod.yml ps\n' "$INSTALL_DIR"
exit 1
\n'
    return
  fi

  state=$(docker inspect -f '{{.State.Status}}' "$container_id" 2>/dev/null || printf 'unknown')
  health=$(docker inspect -f '{{if .State.Health}}{{.State.Health.Status}}{{else}}none{{end}}' "$container_id" 2>/dev/null || printf 'unknown')
  if [[ "$state" != running ]]; then
    INSTALLATION_SERVICES_OK=false
    display="NOT RUNNING ($state)"
  elif [[ "$health" == unhealthy || "$health" == starting || "$health" == unknown ]]; then
    INSTALLATION_SERVICES_OK=false
    display="NOT READY ($health)"
  elif [[ "$health" == healthy ]]; then
    display="HEALTHY"
  else
    display="RUNNING"
  fi
  SERVICE_STATUS_OUTPUT+=$(printf '  %-18s %s' "$service" "$display")
}

SERVICE_STATUS_OUTPUT=""
service_summary nginx
service_summary admin
service_summary backend
service_summary mongodb
service_summary redis
service_summary certbot

PANEL_HOST="${DOMAIN_NAME:-$PUBLIC_IP}"
PANEL_URL="$PUBLIC_SCHEME://$PANEL_HOST:$PANEL_PORT"
if [[ "$ACCESS_MODE" == domain && "$USE_LETSENCRYPT" == true ]]; then
  ACCESS_LABEL="Domain + Let's Encrypt HTTPS"
  HTTP_URL="http://$DOMAIN_NAME (redirects to HTTPS)"
  CERT_FILE="$INSTALL_DIR/certbot/conf/live/$DOMAIN_NAME/fullchain.pem"
elif [[ "$ACCESS_MODE" == domain ]]; then
  ACCESS_LABEL="Domain + HTTP"
  HTTP_URL="http://$DOMAIN_NAME:$PANEL_PORT"
  CERT_FILE=""
else
  ACCESS_LABEL="Public IP + self-signed HTTPS"
  HTTP_URL="Not configured"
  CERT_FILE=""
fi

CERT_STATUS="NOT CONFIGURED"
CERT_EXPIRY="N/A"
if [[ "$ACCESS_MODE" == ip ]]; then
  CERT_STATUS="SELF-SIGNED"
  CERT_FILE="$INSTALL_DIR/certbot/conf/selfsigned.crt"
elif [[ "$USE_LETSENCRYPT" == true ]]; then
  if [[ -s "$CERT_FILE" ]] && openssl x509 -in "$CERT_FILE" -noout >/dev/null 2>&1; then
    CERT_STATUS="ACTIVE (Let's Encrypt)"
    CERT_END_DATE=$(openssl x509 -in "$CERT_FILE" -noout -enddate | cut -d= -f2-)
    CERT_EXPIRY=$(date -d "$CERT_END_DATE" '+%Y-%m-%d %H:%M UTC' 2>/dev/null || printf '%s' "$CERT_END_DATE")
  else
    CERT_STATUS="MISSING / NOT VERIFIED"
    INSTALLATION_SERVICES_OK=false
  fi
fi

PANEL_HTTP_STATUS="UNVERIFIED"
if [[ "$ACCESS_MODE" == domain && "$USE_LETSENCRYPT" == true ]]; then
  PANEL_HTTP_STATUS=$(curl -kfsS -o /dev/null -w '%{http_code}' --resolve "$DOMAIN_NAME:$PANEL_PORT:127.0.0.1" "$PANEL_URL/login" 2>/dev/null || printf 'FAILED')
else
  PANEL_HTTP_STATUS=$(curl -kfsS -o /dev/null -w '%{http_code}' "$PANEL_URL/login" 2>/dev/null || printf 'FAILED')
fi
if [[ ! "$PANEL_HTTP_STATUS" =~ ^2[0-9][0-9]$ ]]; then
  INSTALLATION_SERVICES_OK=false
fi

printf '\n'
printf '%s\n' '============================================================'
printf '                 %s INSTALLATION SUMMARY\n' "$APP_NAME"
printf '%s\n' '============================================================'
if [[ "$INSTALLATION_SERVICES_OK" == true ]]; then
  printf '  Installation Status : SUCCESS\n'
else
  printf '  Installation Status : WARNING - CHECK REQUIRED\n'
fi
printf '\n'
printf '  Application Name    : %s\n' "$APP_NAME"
printf '  Access Mode         : %s\n' "$ACCESS_LABEL"
if [[ "$ACCESS_MODE" == domain ]]; then
  printf '  Domain              : %s\n' "$DOMAIN_NAME"
else
  printf '  Public IP           : %s\n' "$PUBLIC_IP"
fi
printf '  Panel Port          : %s/tcp\n' "$PANEL_PORT"
printf '  Panel URL           : %s\n' "$PANEL_URL"
printf '  HTTP Access         : %s\n' "$HTTP_URL"
printf '  Panel HTTP Status   : %s (/login)\n' "$PANEL_HTTP_STATUS"
printf '  SSL Certificate     : %s\n' "$CERT_STATUS"
printf '  SSL Expiration      : %s\n' "$CERT_EXPIRY"
printf '\n'
printf '  Docker Services:\n'
printf '%s\n' "$SERVICE_STATUS_OUTPUT"
printf '\n'
printf '  Install Directory   : %s\n' "$INSTALL_DIR"
printf '  Admin Credentials   : %s/.admin-credentials\n' "$INSTALL_DIR"
printf '%s\n' '============================================================'
if [[ "$INSTALLATION_SERVICES_OK" == true ]]; then
  printf '  %s has been installed successfully!\n' "$APP_NAME"
  printf '  Open the Panel URL above to access your admin panel.\n'
  exit 0
fi

printf '  Installation finished with warnings. Review the service\n'
printf '  statuses above and run: docker compose -f %s/docker-compose.prod.yml ps\n' "$INSTALL_DIR"
exit 1
\n'
}

SERVICE_STATUS_OUTPUT=""
service_summary nginx
service_summary admin
service_summary backend
service_summary mongodb
service_summary redis
service_summary certbot

PANEL_HOST="${DOMAIN_NAME:-$PUBLIC_IP}"
PANEL_URL="$PUBLIC_SCHEME://$PANEL_HOST:$PANEL_PORT"
if [[ "$ACCESS_MODE" == domain && "$USE_LETSENCRYPT" == true ]]; then
  ACCESS_LABEL="Domain + Let's Encrypt HTTPS"
  HTTP_URL="http://$DOMAIN_NAME (redirects to HTTPS)"
  CERT_FILE="$INSTALL_DIR/certbot/conf/live/$DOMAIN_NAME/fullchain.pem"
elif [[ "$ACCESS_MODE" == domain ]]; then
  ACCESS_LABEL="Domain + HTTP"
  HTTP_URL="http://$DOMAIN_NAME:$PANEL_PORT"
  CERT_FILE=""
else
  ACCESS_LABEL="Public IP + self-signed HTTPS"
  HTTP_URL="Not configured"
  CERT_FILE=""
fi

CERT_STATUS="NOT CONFIGURED"
CERT_EXPIRY="N/A"
if [[ "$ACCESS_MODE" == ip ]]; then
  CERT_STATUS="SELF-SIGNED"
  CERT_FILE="$INSTALL_DIR/certbot/conf/selfsigned.crt"
elif [[ "$USE_LETSENCRYPT" == true ]]; then
  if [[ -s "$CERT_FILE" ]] && openssl x509 -in "$CERT_FILE" -noout >/dev/null 2>&1; then
    CERT_STATUS="ACTIVE (Let's Encrypt)"
    CERT_END_DATE=$(openssl x509 -in "$CERT_FILE" -noout -enddate | cut -d= -f2-)
    CERT_EXPIRY=$(date -d "$CERT_END_DATE" '+%Y-%m-%d %H:%M UTC' 2>/dev/null || printf '%s' "$CERT_END_DATE")
  else
    CERT_STATUS="MISSING / NOT VERIFIED"
    INSTALLATION_SERVICES_OK=false
  fi
fi

PANEL_HTTP_STATUS="UNVERIFIED"
if [[ "$ACCESS_MODE" == domain && "$USE_LETSENCRYPT" == true ]]; then
  PANEL_HTTP_STATUS=$(curl -kfsS -o /dev/null -w '%{http_code}' --resolve "$DOMAIN_NAME:$PANEL_PORT:127.0.0.1" "$PANEL_URL/login" 2>/dev/null || printf 'FAILED')
else
  PANEL_HTTP_STATUS=$(curl -kfsS -o /dev/null -w '%{http_code}' "$PANEL_URL/login" 2>/dev/null || printf 'FAILED')
fi
if [[ ! "$PANEL_HTTP_STATUS" =~ ^2[0-9][0-9]$ ]]; then
  INSTALLATION_SERVICES_OK=false
fi

printf '\n'
printf '%s\n' '============================================================'
printf '                 %s INSTALLATION SUMMARY\n' "$APP_NAME"
printf '%s\n' '============================================================'
if [[ "$INSTALLATION_SERVICES_OK" == true ]]; then
  printf '  Installation Status : SUCCESS\n'
else
  printf '  Installation Status : WARNING - CHECK REQUIRED\n'
fi
printf '\n'
printf '  Application Name    : %s\n' "$APP_NAME"
printf '  Access Mode         : %s\n' "$ACCESS_LABEL"
if [[ "$ACCESS_MODE" == domain ]]; then
  printf '  Domain              : %s\n' "$DOMAIN_NAME"
else
  printf '  Public IP           : %s\n' "$PUBLIC_IP"
fi
printf '  Panel Port          : %s/tcp\n' "$PANEL_PORT"
printf '  Panel URL           : %s\n' "$PANEL_URL"
printf '  HTTP Access         : %s\n' "$HTTP_URL"
printf '  Panel HTTP Status   : %s (/login)\n' "$PANEL_HTTP_STATUS"
printf '  SSL Certificate     : %s\n' "$CERT_STATUS"
printf '  SSL Expiration      : %s\n' "$CERT_EXPIRY"
printf '\n'
printf '  Docker Services:\n'
printf '%s\n' "$SERVICE_STATUS_OUTPUT"
printf '\n'
printf '  Install Directory   : %s\n' "$INSTALL_DIR"
printf '  Admin Credentials   : %s/.admin-credentials\n' "$INSTALL_DIR"
printf '%s\n' '============================================================'
if [[ "$INSTALLATION_SERVICES_OK" == true ]]; then
  printf '  %s has been installed successfully!\n' "$APP_NAME"
  printf '  Open the Panel URL above to access your admin panel.\n'
  exit 0
fi

printf '  Installation finished with warnings. Review the service\n'
printf '  statuses above and run: docker compose -f %s/docker-compose.prod.yml ps\n' "$INSTALL_DIR"
exit 1
