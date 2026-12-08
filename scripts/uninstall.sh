#!/usr/bin/env bash
set -Eeuo pipefail

INSTALL_DIR=${INSTALL_DIR:-/opt/datingbot}
read -r -p "Uninstall DatingBot services and application files? (yes/no): " CONFIRM
[[ "${CONFIRM,,}" == yes ]] || { echo "Aborted."; exit 0; }

if [[ -d "$INSTALL_DIR" ]]; then
  cd "$INSTALL_DIR"
  docker compose -f docker-compose.prod.yml -f docker-compose.override.yml down --remove-orphans 2>/dev/null || true
fi

rm -f /etc/systemd/system/datingbot.service
systemctl daemon-reload

read -r -p "Also permanently delete DatingBot database and uploaded files? (yes/no): " DELETE_DATA
if [[ "${DELETE_DATA,,}" == yes ]]; then
  read -r -p "Type DELETE DATABASE to confirm: " FINAL_CONFIRM
  [[ "$FINAL_CONFIRM" == 'DELETE DATABASE' ]] || { echo "Database deletion skipped."; exit 0; }
  cd "$INSTALL_DIR"
  docker compose -f docker-compose.prod.yml -f docker-compose.override.yml down -v --remove-orphans 2>/dev/null || true
fi

rm -rf "$INSTALL_DIR"
echo "DatingBot uninstalled."
