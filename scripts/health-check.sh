#!/usr/bin/env bash
set -euo pipefail

API_HEALTH_URL="${API_HEALTH_URL:-http://127.0.0.1:4000/api/v1/health}"
INSTALL_DIR="${INSTALL_DIR:-/opt/datingbot}"

echo "Checking API & dependency health at ${API_HEALTH_URL}..."
HTTP_CODE=$(curl -sS -o /tmp/datingbot_health.json -w "%{http_code}" "${API_HEALTH_URL}" || echo "000")
cat /tmp/datingbot_health.json 2>/dev/null || true
echo ""

if [[ "${HTTP_CODE}" != "200" ]]; then
  echo "ALERT: Health check returned HTTP ${HTTP_CODE}" >&2
  exit 1
fi

if [[ -d "$INSTALL_DIR" ]]; then
  cd "$INSTALL_DIR"
  docker compose -f docker-compose.prod.yml -f docker-compose.override.yml ps
fi

DISK_USAGE=$(df -P / | awk 'NR==2 {gsub("%","",$5); print $5}')
echo "Root disk usage: ${DISK_USAGE}%"
if [[ "${DISK_USAGE}" -ge 85 ]]; then
  echo "WARNING: Disk usage is above 85%"
fi

echo "Health check OK."
