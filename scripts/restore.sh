#!/usr/bin/env bash
set -Eeuo pipefail

INSTALL_DIR="${INSTALL_DIR:-/opt/datingbot}"
CONFIRM_RESTORE="${CONFIRM_RESTORE:-}"
RESTORE_ENV="${RESTORE_ENV:-0}"

if [[ $# -lt 1 ]]; then
  echo "Usage: sudo $0 <backup-directory> [CONFIRM_RESTORE=RESTORE RESTORE_ENV=0]" >&2
  exit 1
fi
BACKUP_DIR=$1
[[ -d "$BACKUP_DIR" ]] || { echo "Backup directory not found: $BACKUP_DIR" >&2; exit 1; }
[[ -f "$BACKUP_DIR/mongodb_datingbot.archive.gz" ]] || { echo "MongoDB archive missing: $BACKUP_DIR/mongodb_datingbot.archive.gz" >&2; exit 1; }

if [[ "$CONFIRM_RESTORE" != RESTORE ]]; then
  echo "Set CONFIRM_RESTORE=RESTORE to authorize database restoration." >&2
  exit 2
fi

cd "$INSTALL_DIR" || exit 1
docker compose -f docker-compose.prod.yml -f docker-compose.override.yml stop backend admin nginx

docker exec -i nexora-mongodb mongorestore --archive --gzip --nsInclude='datingbot.*' --drop < "$BACKUP_DIR/mongodb_datingbot.archive.gz"

if [[ -f "$BACKUP_DIR/uploads.tar.gz" ]]; then
  docker run --rm -v nexora_backend_uploads:/data -v "$BACKUP_DIR:/backup:ro" alpine:3.20 sh -c 'rm -rf /data/* /data/.[!.]* /data/..?* 2>/dev/null || true; tar xzf /backup/uploads.tar.gz -C /data'
fi

if [[ "$RESTORE_ENV" == 1 && -f "$BACKUP_DIR/.env" ]]; then
  cp "$BACKUP_DIR/.env" .env
  chmod 600 .env
fi
if [[ -f "$BACKUP_DIR/certbot.tar.gz" ]]; then
  tar xzf "$BACKUP_DIR/certbot.tar.gz" -C certbot
fi

docker compose -f docker-compose.prod.yml -f docker-compose.override.yml up -d
echo "Restore completed."
