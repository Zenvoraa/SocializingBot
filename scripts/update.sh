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

MANIFEST_FILE="/var/lib/datingbot/install-manifest"
record_manifest_resources() {
  [[ -f "$MANIFEST_FILE" && -f "/var/lib/datingbot/images-before.txt" ]] || return 0
  local image image_id compose_project volume network
  manifest_get() {
    local lookup_key=$1
    awk -F= -v key="$lookup_key" '$1 == key { sub(/^[^=]*=/, ""); value = $0 } END { print value }' "$MANIFEST_FILE"
  }
  manifest_add() {
    local add_key=$1 add_value=$2 add_current add_temporary
    add_current=$(manifest_get "$add_key")
    case "|$add_current|" in *"|$add_value|"*) return 0 ;; esac
    add_temporary="$MANIFEST_FILE.tmp.$$"
    grep -v "^${add_key}=" "$MANIFEST_FILE" > "$add_temporary" || true
    if [[ -n "$add_current" ]]; then
      printf '%s=%s|%s\n' "$add_key" "$add_current" "$add_value" >> "$add_temporary"
    else
      printf '%s=%s\n' "$add_key" "$add_value" >> "$add_temporary"
    fi
    chmod 600 "$add_temporary"
    mv -f "$add_temporary" "$MANIFEST_FILE"
  }
  while IFS= read -r image; do
    [[ -n "$image" ]] || continue
    image_id=$(docker image inspect -f '{{.Id}}' "$image" 2>/dev/null || true)
    if [[ -n "$image_id" ]] && ! grep -Fxq "$image_id" /var/lib/datingbot/images-before.txt; then
      manifest_add docker_images_added "$image_id"
      manifest_add docker_image_tags_added "$image"
    fi
  done < <(docker compose -f docker-compose.prod.yml -f docker-compose.override.yml config --images 2>/dev/null | sort -u)
  while IFS= read -r image_id; do
    [[ -n "$image_id" ]] || continue
    if ! grep -Fxq "$image_id" /var/lib/datingbot/images-before.txt; then
      manifest_add docker_images_added "$image_id"
    fi
  done < <(docker compose -f docker-compose.prod.yml -f docker-compose.override.yml images -q 2>/dev/null | sort -u)
  compose_project=$(manifest_get compose_project)
  if [[ -n "$compose_project" ]]; then
    while IFS= read -r volume; do
      [[ -n "$volume" ]] || continue
      if [[ -f /var/lib/datingbot/volumes-before.txt ]] && ! grep -Fxq "$volume" /var/lib/datingbot/volumes-before.txt; then
        manifest_add docker_volumes_added "$volume"
      fi
    done < <(docker volume ls -q --filter "label=com.docker.compose.project=$compose_project" 2>/dev/null || true)
    while IFS= read -r network; do
      [[ -n "$network" ]] || continue
      if [[ -f /var/lib/datingbot/networks-before.txt ]] && ! grep -Fxq "$network" /var/lib/datingbot/networks-before.txt; then
        manifest_add docker_networks_added "$network"
      fi
    done < <(docker network ls -q --filter "label=com.docker.compose.project=$compose_project" 2>/dev/null || true)
  fi
}

TMP_DIR=$(mktemp -d)
trap 'rm -rf "$TMP_DIR"' EXIT
TAG="$RELEASE_TAG"
if [[ "$TAG" == latest ]]; then
  RELEASE_METADATA="$TMP_DIR/latest-release.json"
  if curl -fsSL "https://api.github.com/repos/$GITHUB_REPOSITORY/releases/latest" -o "$RELEASE_METADATA" 2>/dev/null; then
    TAG=$(jq -r '.tag_name // empty' "$RELEASE_METADATA" 2>/dev/null || true)
  else
    TAG=""
  fi
fi

if [[ -n "$TAG" && "$TAG" != latest ]]; then
  ARCHIVE_URL="https://github.com/$GITHUB_REPOSITORY/archive/refs/tags/$TAG.tar.gz"
else
  TAG=""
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
if [[ -d "$INSTALL_DIR/scripts" ]]; then
  find "$INSTALL_DIR/scripts" -maxdepth 1 -type f -name '*.sh' -exec chmod 750 {} +
fi

# Register global management commands after updating an existing installation.
for manager_command in nexora datingbot; do
  manager_link="/usr/local/bin/$manager_command"
  manager_target="$INSTALL_DIR/scripts/manage.sh"
  if [[ -f "$manager_target" ]]; then
    if [[ -L "$manager_link" ]]; then
      current_target=$(readlink "$manager_link" 2>/dev/null || true)
      if [[ "$current_target" == "$manager_target" ]]; then
        ln -sfn "$manager_target" "$manager_link"
      else
        log "Preserving existing $manager_link because it points to another target."
      fi
    elif [[ -e "$manager_link" ]]; then
      log "Preserving existing $manager_link because it is not a symbolic link."
    else
      ln -s "$manager_target" "$manager_link"
      log "Registered management command: $manager_command"
    fi
  fi
done

cp "$BACKUP_DIR/.env" "$INSTALL_DIR/.env"
chmod 600 "$INSTALL_DIR/.env"
if [[ -f "$BACKUP_DIR/docker-compose.override.yml" ]]; then
  cp "$BACKUP_DIR/docker-compose.override.yml" "$INSTALL_DIR/docker-compose.override.yml"
fi

if ! docker compose -f docker-compose.prod.yml -f docker-compose.override.yml pull; then
  record_manifest_resources
  die "Docker Compose image pull failed."
fi
if ! docker compose -f docker-compose.prod.yml -f docker-compose.override.yml up -d --build; then
  record_manifest_resources
  die "Docker Compose update failed."
fi
record_manifest_resources

docker compose -f docker-compose.prod.yml -f docker-compose.override.yml exec -T backend npm run migrate:multi-admin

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
