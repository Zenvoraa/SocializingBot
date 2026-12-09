#!/usr/bin/env bash
set -Eeuo pipefail

INSTALL_DIR="${INSTALL_DIR:-/opt/datingbot}"
GITHUB_REPOSITORY="Zenvoraa/SocializingBot"
COMPOSE_FILES=(-f "$INSTALL_DIR/docker-compose.prod.yml" -f "$INSTALL_DIR/docker-compose.override.yml")

if [[ ${EUID:-$(id -u)} -ne 0 ]]; then
  if command -v sudo >/dev/null 2>&1; then
    exec sudo -E bash "$0" "$@"
  fi
  echo "Root privileges are required. Install sudo or run this command as root." >&2
  exit 1
fi

read_prompt() {
  local prompt=$1 variable=$2
  if [[ -r /dev/tty ]]; then
    IFS= read -r -p "$prompt" "$variable" </dev/tty || return 1
  else
    IFS= read -r -p "$prompt" "$variable" || return 1
  fi
}

ensure_installed() {
  if [[ ! -f "$INSTALL_DIR/docker-compose.prod.yml" || ! -d "$INSTALL_DIR/scripts" ]]; then
    echo "Nexora is not installed in $INSTALL_DIR." >&2
    return 1
  fi
}

compose() {
  docker compose "${COMPOSE_FILES[@]}" "$@"
}

show_status() {
  ensure_installed
  echo
  systemctl status datingbot.service --no-pager || true
  echo
  compose ps
}

show_panel_url() {
  ensure_installed
  local panel_url panel_port domain
  panel_url=$(awk -F= '$1=="ADMIN_URL" {sub(/^[^=]*=/,""); value=$0} END {print value}' "$INSTALL_DIR/.env" 2>/dev/null || true)
  [[ -n "$panel_url" ]] || panel_url=$(awk -F= '$1=="APP_URL" {sub(/^[^=]*=/,""); value=$0} END {print value}' "$INSTALL_DIR/.env" 2>/dev/null || true)
  if [[ -z "$panel_url" ]]; then
    panel_port=$(awk -F= '$1=="PANEL_PORT" {value=$2} END {print value}' "$INSTALL_DIR/.env" 2>/dev/null || true)
    domain=$(awk -F= '$1=="DOMAIN_NAME" {value=$2} END {print value}' "$INSTALL_DIR/.env" 2>/dev/null || true)
    panel_port="${panel_port:-443}"
    if [[ -n "$domain" ]]; then
      panel_url="https://$domain"
      [[ "$panel_port" == 443 ]] || panel_url+=":$panel_port"
    else
      panel_url="https://$(hostname -I | awk '{print $1}'):$panel_port"
    fi
  fi
  echo "Admin panel URL: $panel_url"
}

show_credentials() {
  ensure_installed
  local credentials_file="$INSTALL_DIR/.admin-credentials" confirm
  if [[ ! -f "$credentials_file" ]]; then
    echo "Admin credentials file was not found."
    return 1
  fi
  echo "This file contains sensitive initial login credentials."
  read_prompt "Type SHOW to reveal the credentials: " confirm || return 1
  if [[ "$confirm" != SHOW ]]; then
    echo "Cancelled."
    return 0
  fi
  echo
  cat "$credentials_file"
  echo
  echo "Note: these are the initially saved credentials; later panel password changes are not reflected here."
}

show_health() {
  ensure_installed
  local panel_port http_code
  panel_port=$(awk -F= '$1=="PANEL_PORT" {value=$2} END {print value}' "$INSTALL_DIR/.env" 2>/dev/null || true)
  panel_port="${panel_port:-443}"
  echo "Docker service status:"
  compose ps
  echo
  echo "Checking panel health endpoint..."
  http_code=$(curl -kfsS -o /dev/null -w '%{http_code}' "https://127.0.0.1:$panel_port/api/v1/health/live" 2>/dev/null || true)
  if [[ "$http_code" != 200 ]]; then
    http_code=$(curl -fsS -o /dev/null -w '%{http_code}' "http://127.0.0.1:$panel_port/api/v1/health/live" 2>/dev/null || true)
  fi
  if [[ "$http_code" == 200 ]]; then
    echo "Health check: OK (HTTP 200)"
  else
    echo "Health check: FAILED (HTTP ${http_code:-no response})" >&2
    return 1
  fi
  echo
  echo "Disk usage:"
  df -hP /
}

start_services() {
  ensure_installed
  systemctl start docker
  systemctl start datingbot.service
  echo "Nexora services started."
}

stop_services() {
  ensure_installed
  systemctl stop datingbot.service
  echo "Nexora services stopped."
}

restart_services() {
  ensure_installed
  systemctl restart docker
  systemctl restart datingbot.service
  echo "Nexora services restarted."
}

show_logs() {
  ensure_installed
  cd "$INSTALL_DIR"
  compose logs --tail=200 -f || {
    local exit_code=$?
    if [[ "$exit_code" -eq 130 || "$exit_code" -eq 143 ]]; then
      return 0
    fi
    return "$exit_code"
  }
}

backup_project() {
  ensure_installed
  cd "$INSTALL_DIR"
  ./scripts/backup.sh
}

restore_project() {
  ensure_installed
  local backup_dir confirm
  read_prompt "Full backup directory path: " backup_dir || return 1
  [[ -n "$backup_dir" ]] || { echo "Backup path is required."; return 1; }
  read_prompt "Type RESTORE to replace current database data: " confirm || return 1
  if [[ "$confirm" != RESTORE ]]; then
    echo "Restore cancelled."
    return 0
  fi
  cd "$INSTALL_DIR"
  CONFIRM_RESTORE=RESTORE ./scripts/restore.sh "$backup_dir"
}

update_project() {
  ensure_installed
  cd "$INSTALL_DIR"
  ./scripts/update.sh
}

install_project() {
  local confirm
  if [[ -f "$INSTALL_DIR/docker-compose.prod.yml" ]]; then
    echo "Nexora already appears to be installed."
    read_prompt "Re-run the installer to reconfigure/repair it? Type INSTALL to continue: " confirm || return 1
    [[ "$confirm" == INSTALL ]] || { echo "Cancelled."; return 0; }
  fi
  curl -fsSL "https://raw.githubusercontent.com/$GITHUB_REPOSITORY/main/scripts/install.sh" | bash
}

uninstall_project() {
  ensure_installed
  echo "WARNING: uninstall removes project data, including database volumes and local backups."
  echo "Create and copy a backup off-server before continuing."
  "$INSTALL_DIR/scripts/uninstall.sh"
}

print_menu() {
  echo
  echo "=================================================="
  echo "                 NEXORA MANAGER"
  echo "=================================================="
  if [[ -f "$INSTALL_DIR/docker-compose.prod.yml" ]]; then
    echo "Installation: detected ($INSTALL_DIR)"
  else
    echo "Installation: not detected"
  fi
  echo
  echo " 1) Install / Reconfigure"
  echo " 2) Update project"
  echo " 3) Create backup"
  echo " 4) Restore backup"
  echo " 5) Show admin panel credentials"
  echo " 6) Show admin panel URL"
  echo " 7) Service status"
  echo " 8) Health check"
  echo " 9) Start services"
  echo "10) Stop services"
  echo "11) Restart services"
  echo "12) View live logs"
  echo "13) Uninstall project"
  echo " 0) Exit"
  echo "=================================================="
}

handle_command() {
  case "${1:-}" in
    install) install_project ;;
    update) update_project ;;
    backup) backup_project ;;
    restore) restore_project ;;
    credentials) show_credentials ;;
    url) show_panel_url ;;
    status) show_status ;;
    health) show_health ;;
    start) start_services ;;
    stop) stop_services ;;
    restart) restart_services ;;
    logs) show_logs ;;
    uninstall) uninstall_project ;;
    menu) exec "$0" ;;
    *) return 1 ;;
  esac
}

if [[ $# -gt 0 ]]; then
  if handle_command "$1"; then exit 0; fi
  echo "Usage: nexora [install|update|backup|restore|credentials|url|status|health|start|stop|restart|logs|uninstall|menu]" >&2
  exit 2
fi

while true; do
  print_menu
  read_prompt "Select an option: " choice || exit 0
  case "$choice" in
    1) install_project ;;
    2) update_project ;;
    3) backup_project ;;
    4) restore_project ;;
    5) show_credentials ;;
    6) show_panel_url ;;
    7) show_status ;;
    8) show_health ;;
    9) start_services ;;
    10) stop_services ;;
    11) restart_services ;;
    12) show_logs ;;
    13) uninstall_project ;;
    0) exit 0 ;;
    *) echo "Invalid option. Choose a number from 0 to 13." ;;
  esac
done
