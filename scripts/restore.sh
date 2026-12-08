#!/usr/bin/env bash
set -Eeuo pipefail

if [[ $# -lt 1 ]]; then
  echo "Usage: $0 <backup-directory>" >&2
  exit 1
fi

BACKUP_DIR=$1
INSTALL_DIR=${INSTALL_DIR:-/opt/datingbot}
[[ -d "$BACKUP_DIR" ]] || { echo "Backup directory not found: $BACKUP_DIR" >&2; exit 1; }
[[ -f "$BACKUP_DIR/mongodb_datingbot.archive.gz" ]] || { echo "MongoDB archive missing" >&2; exit 1; }

read -r -p "Type RESTORE to replace DatingBot database data: " CONFIRM
[[ "$CONFIRM" == RESTORE ]] || { echo "Aborted."; exit 0; }

cd "$INSTALL_DIR"
docker compose -f docker-compose.prod.yml -f docker-compose.override.yml stop backend admin nginx

docker exec -i nexora-mongodb mongorestore --archive --gzip --nsInclude='datingbot.*' --drop < "$BACKUP_DIR/mongodb_datingbot.archive.gz"

if [[ -f "$BACKUP_DIR/uploads.tar.gz" ]]; then
  docker run --rm \
    -v nexora_backend_uploads:/data \
    -v "$BACKUP_DIR:/backup:ro" \
    alpine:3.20 sh -c 'rm -rf /data/* /data/.[!.]* /data/..?* 2>/dev/null || true; tar xzf /backup/uploads.tar.gz -C /data'
fi

if [[ -f "$BACKUP_DIR/.env" ]]; then
  cp "$BACKUP_DIR/.env" .env
  chmod 600 .env
fi
if [[ -f "$BACKUP_DIR/certbot.tar.gz" ]]; then
  tar xzf "$BACKUP_DIR/certbot.tar.gz" -C certbot
fi

docker compose -f docker-compose.prod.yml -f docker-compose.override.yml up -d
echo "Restore completed."
