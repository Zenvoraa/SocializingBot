#!/usr/bin/env bash
set -Eeuo pipefail

GITHUB_REPOSITORY="Zenvoraa/SocializingBot"
INSTALL_DIR="/opt/datingbot"
RELEASE_TAG="latest"

log() { printf '\033[1;32m[DatingBot]\033[0m %s\n' "$*"; }
die() { printf '\033[1;31m[DatingBot Error]\033[0m %s\n' "$*" >&2; exit 1; }

[[ ${EUID:-$(id -u)} -eq 0 ]] || die "Run update with sudo or as root."
[[ -f "$INSTALL_DIR/.env" ]] || die "Missing $INSTALL_DIR/.env. Run the installer for a fresh setup."
[[ -f "$INSTALL_DIR/datingbot.conf" ]] && source "$INSTALL_DIR/datingbot.conf"
INSTALL_DIR="${INSTALL_DIR:-/opt/datingbot}"
GITHUB_REPOSITORY="Zenvoraa/SocializingBot"
RELEASE_TAG="${RELEASE_TAG:-latest}"
cd "$INSTALL_DIR" || die "Cannot enter $INSTALL_DIR."

BACKUP_DIR="${BACKUP_DIR:-$INSTALL_DIR/backups/pre-update-$(date -u +%Y%m%dT%H%M%SZ)}"
mkdir -p "$BACKUP_DIR"
chmod 700 "$BACKUP_DIR"
cp .env "$BACKUP_DIR/.env"
chmod 600 "$BACKUP_DIR/.env"
if [[ -f docker-compose.override.yml ]]; then cp docker-compose.override.yml "$BACKUP_DIR/docker-compose.override.yml"; fi

if docker ps --format '{{.Names}}' | grep -qx nexora-mongodb; then
  docker exec nexora-mongodb mongodump --db datingbot --archive --gzip > "$BACKUP_DIR/mongodb.archive.gz" || die "Pre-update MongoDB backup failed."
fi

TMP_DIR=$(mktemp -d)
trap 'rm -rf "$TMP_DIR"' EXIT
TAG="$RELEASE_TAG"
if [[ "$TAG" == latest ]]; then
  TAG=$(curl -fsSL "https://api.github.com/repos/$GITHUB_REPOSITORY/releases/latest" | jq -r '.tag_name // empty' || true)
fi
if [[ -n "$TAG" ]]; then
  ARCHIVE_URL="https://github.com/$GITHUB_REPOSITORY/archive/refs/tags/$TAG.tar.gz"
else
  ARCHIVE_URL="https://github.com/$GITHUB_REPOSITORY/archive/refs/heads/main.tar.gz"
fi

curl -fL "$ARCHIVE_URL" -o "$TMP_DIR/release.tar.gz" || die "Unable to download $ARCHIVE_URL"
tar -xzf "$TMP_DIR/release.tar.gz" --strip-components=1 -C "$TMP_DIR"

# Preserve deployment configuration and runtime data.
cp "$BACKUP_DIR/.env" "$INSTALL_DIR/.env"
if [[ -f "$BACKUP_DIR/docker-compose.override.yml" ]]; then
  cp "$BACKUP_DIR/docker-compose.override.yml" "$INSTALL_DIR/docker-compose.override.yml"
fi
chmod 600 "$INSTALL_DIR/.env"

find "$TMP_DIR" -mindepth 1 -maxdepth 1 -exec cp -a {} "$INSTALL_DIR"/ \;
cp "$BACKUP_DIR/.env" "$INSTALL_DIR/.env"
chmod 600 "$INSTALL_DIR/.env"
if [[ -f "$BACKUP_DIR/docker-compose.override.yml" ]]; then
  cp "$BACKUP_DIR/docker-compose.override.yml" "$INSTALL_DIR/docker-compose.override.yml"
fi

docker compose -f docker-compose.prod.yml -f docker-compose.override.yml pull
docker compose -f docker-compose.prod.yml -f docker-compose.override.yml up -d --build

docker compose -f docker-compose.prod.yml -f docker-compose.override.yml exec -T backend npm run migrate:multi-admin
docker compose -f docker-compose.prod.yml -f docker-compose.override.yml exec -T backend npm run migrate:clear-profile-photos

PANEL_PORT=443
if [[ -f "$INSTALL_DIR/datingbot.conf" ]]; then
  source "$INSTALL_DIR/datingbot.conf"
fi
PANEL_PORT="${PANEL_PORT:-443}"

for i in {1..30}; do
  if curl -fkSs "http://127.0.0.1:${PANEL_PORT}/api/v1/health/live" >/dev/null 2>&1 || curl -fkSs "https://127.0.0.1:${PANEL_PORT}/api/v1/health/live" >/dev/null 2>&1; then
    log "Update completed successfully."
    log "Pre-update backup: $BACKUP_DIR"
    exit 0
  fi
  sleep 2
done

die "Update completed but health verification timed out. Backup: $BACKUP_DIR"
