#!/usr/bin/env bash
set -Eeuo pipefail

INSTALL_DIR=${INSTALL_DIR:-/opt/datingbot}
BACKUP_ROOT=${BACKUP_ROOT:-$INSTALL_DIR/backups}
RETENTION_DAYS=${RETENTION_DAYS:-14}
TIMESTAMP=$(date -u +%Y%m%dT%H%M%SZ)
TARGET="$BACKUP_ROOT/$TIMESTAMP"
mkdir -p "$TARGET"
chmod 700 "$TARGET"

cd "$INSTALL_DIR"
cp .env "$TARGET/.env"
chmod 600 "$TARGET/.env"

docker exec nexora-mongodb mongodump --db datingbot --archive --gzip > "$TARGET/mongodb_datingbot.archive.gz"

docker run --rm \
  -v nexora_backend_uploads:/data:ro \
  -v "$TARGET:/backup" \
  alpine:3.20 tar czf /backup/uploads.tar.gz -C /data .

if [[ -d certbot/conf ]]; then
  tar czf "$TARGET/certbot.tar.gz" -C certbot conf
fi

find "$BACKUP_ROOT" -mindepth 1 -maxdepth 1 -type d -mtime +"$RETENTION_DAYS" -exec rm -rf {} +
echo "Backup created at $TARGET"
