#!/usr/bin/env bash
set -euo pipefail

BACKUP_ROOT="${BACKUP_ROOT:-./backups}"
RETENTION_DAYS="${RETENTION_DAYS:-14}"
TIMESTAMP="$(date -u +%Y%m%dT%H%M%SZ)"
TARGET_DIR="${BACKUP_ROOT}/${TIMESTAMP}"

mkdir -p "${TARGET_DIR}"

echo "[1/3] Dumping MongoDB database..."
docker exec nexora-mongodb mongodump --db datingbot --archive --gzip > "${TARGET_DIR}/mongodb_datingbot.archive.gz"

echo "[2/3] Archiving backend uploads volume..."
docker run --rm \
  -v nexora_backend_uploads:/data:ro \
  -v "$(pwd)/${TARGET_DIR#./}":/backup \
  alpine tar czf /backup/uploads.tar.gz -C /data . || true

echo "[3/3] Pruning backups older than ${RETENTION_DAYS} days..."
find "${BACKUP_ROOT}" -mindepth 1 -maxdepth 1 -type d -mtime +"${RETENTION_DAYS}" -exec rm -rf {} +

echo "Backup completed at: ${TARGET_DIR}"
echo "Reminder: Back up .env securely in an encrypted secrets vault outside Git."
