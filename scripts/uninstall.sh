#!/usr/bin/env bash
set -Eeuo pipefail

INSTALL_DIR="${INSTALL_DIR:-/opt/datingbot}"
CONFIRM_UNINSTALL="${CONFIRM_UNINSTALL:-}"
DELETE_DATA="${DELETE_DATA:-0}"
CONFIRM_DELETE_DATA="${CONFIRM_DELETE_DATA:-}"

if [[ "$CONFIRM_UNINSTALL" != yes ]]; then
  echo "Set CONFIRM_UNINSTALL=yes to uninstall application services." >&2
  exit 2
fi

if [[ -d "$INSTALL_DIR" ]]; then
  cd "$INSTALL_DIR"
  docker compose -f docker-compose.prod.yml -f docker-compose.override.yml down --remove-orphans --timeout 30 2>/dev/null || true
fi
rm -f /etc/systemd/system/datingbot.service
systemctl disable --now datingbot.service 2>/dev/null || true
systemctl daemon-reload

ufw delete allow 80/tcp >/dev/null 2>&1 || true
if [[ -f "$INSTALL_DIR/datingbot.conf" ]]; then
  # shellcheck disable=SC1091
  source "$INSTALL_DIR/datingbot.conf"
  if [[ -n "${PANEL_PORT:-}" ]]; then ufw delete allow "${PANEL_PORT}/tcp" >/dev/null 2>&1 || true; fi
fi

if [[ "$DELETE_DATA" == 1 ]]; then
  [[ "$CONFIRM_DELETE_DATA" == "DELETE DATABASE" ]] || { echo "Set CONFIRM_DELETE_DATA='DELETE DATABASE' to delete persistent data." >&2; exit 3; }
  if [[ -d "$INSTALL_DIR" ]]; then
    cd "$INSTALL_DIR"
    docker compose -f docker-compose.prod.yml -f docker-compose.override.yml down -v --remove-orphans --timeout 30 2>/dev/null || true
  fi
  docker volume rm nexora_mongodb_data nexora_redis_data nexora_backend_uploads 2>/dev/null || true
fi

rm -rf "$INSTALL_DIR"
echo "Removed containers, systemd unit, firewall rules and application files."
echo "DatingBot uninstalled."
