#!/usr/bin/env bash
set -Eeuo pipefail

INSTALL_DIR=${INSTALL_DIR:-/opt/datingbot}
GITHUB_REPOSITORY=${GITHUB_REPOSITORY:-}
RELEASE_TAG=${RELEASE_TAG:-latest}
cd "$INSTALL_DIR"

[[ -f .env ]] || { echo "Missing $INSTALL_DIR/.env" >&2; exit 1; }
[[ -f docker-compose.prod.yml ]] || { echo "Missing production compose file" >&2; exit 1; }

BACKUP_DIR="${BACKUP_DIR:-$INSTALL_DIR/backups/pre-update-$(date -u +%Y%m%dT%H%M%SZ)}"
mkdir -p "$BACKUP_DIR"
cp .env "$BACKUP_DIR/.env"
chmod 600 "$BACKUP_DIR/.env"

docker exec nexora-mongodb mongodump --db datingbot --archive --gzip > "$BACKUP_DIR/mongodb.archive.gz"

if [[ -d .git ]]; then
  git fetch --prune origin
  if [[ "$RELEASE_TAG" == latest ]]; then
    git checkout main >/dev/null 2>&1 || git checkout master >/dev/null 2>&1
  else
    git checkout "$RELEASE_TAG"
  fi
  git pull --ff-only || true
else
  [[ -n "$GITHUB_REPOSITORY" ]] || { echo "Set GITHUB_REPOSITORY for source updates" >&2; exit 1; }
  TMP_DIR=$(mktemp -d)
  if [[ "$RELEASE_TAG" == latest ]]; then
    TAG=$(curl -fsSL "https://api.github.com/repos/$GITHUB_REPOSITORY/releases/latest" | jq -r '.tag_name // empty')
  else
    TAG="$RELEASE_TAG"
  fi
  URL=${TAG:+https://github.com/$GITHUB_REPOSITORY/archive/refs/tags/$TAG.tar.gz}
  URL=${URL:-https://github.com/$GITHUB_REPOSITORY/archive/refs/heads/main.tar.gz}
  curl -fL "$URL" -o "$TMP_DIR/release.tar.gz"
  tar -xzf "$TMP_DIR/release.tar.gz" --strip-components=1 -C "$TMP_DIR"
  cp "$BACKUP_DIR/.env" .env
  cp -a "$TMP_DIR"/. .
  cp "$BACKUP_DIR/.env" .env
  chmod 600 .env
  rm -rf "$TMP_DIR"
fi

cp "$BACKUP_DIR/.env" .env
chmod 600 .env
docker compose -f docker-compose.prod.yml -f docker-compose.override.yml pull
docker compose -f docker-compose.prod.yml -f docker-compose.override.yml up -d --build

docker compose -f docker-compose.prod.yml -f docker-compose.override.yml exec -T backend npm run migrate:multi-admin || true

for i in {1..30}; do
  if curl -fsS http://127.0.0.1:4000/api/v1/health/live >/dev/null 2>&1; then
    echo "DatingBot update completed. Backup: $BACKUP_DIR"
    exit 0
  fi
  sleep 2
done

echo "Update completed, but health verification timed out." >&2
exit 1
