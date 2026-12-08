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
read -r -p "Type RESTORE to continue: " CONFIRM
if [ "${CONFIRM}" != "RESTORE" ]; then
  echo "Aborted."
  exit 1
fi

docker exec -i nexora-mongodb mongorestore --archive --gzip --nsInclude="datingbot.*" --drop < "${ARCHIVE_PATH}"
echo "MongoDB restore completed."
