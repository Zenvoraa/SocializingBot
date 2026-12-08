#!/usr/bin/env bash
set -euo pipefail

if [ $# -lt 1 ]; then
  echo "Usage: $0 <path-to-mongodb_datingbot.archive.gz>"
  exit 1
fi

ARCHIVE_PATH="$1"
if [ ! -f "${ARCHIVE_PATH}" ]; then
  echo "Error: Archive file not found: ${ARCHIVE_PATH}"
  exit 1
fi

echo "WARNING: Restoring ${ARCHIVE_PATH} into MongoDB database 'datingbot'."
if [ "${CONFIRM_RESTORE:-}" != "RESTORE" ]; then
  echo "Set CONFIRM_RESTORE=RESTORE to authorize MongoDB restoration." >&2
  exit 2
fi

docker exec -i nexora-mongodb mongorestore --archive --gzip --nsInclude="datingbot.*" --drop < "${ARCHIVE_PATH}"
echo "MongoDB restore completed."
