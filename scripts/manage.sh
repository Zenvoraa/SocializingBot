#!/usr/bin/env bash
set -Eeuo pipefail

INSTALL_DIR="${INSTALL_DIR:-/opt/datingbot}"
GITHUB_REPOSITORY="Zenvoraa/SocializingBot"

require_root() {
  if [[ ${EUID:-$(id -u)} -ne 0 ]]; then
    echo "This operation requires root. Run it with sudo." >&2
    exit 1
  fi
}

read_prompt() {
  local prompt=$1
  local variable=$2
  if [[ -r /dev/tty ]]; then
    IFS= read -r -p "$prompt" "$variable" </dev/tty
  else
    IFS= read -r -p "$prompt" "$variable"
  fi
}

ensure_installed() {
  if [[ ! -d "$INSTALL_DIR" ]]; then
    echo "DatingBot is not installed in $INSTALL_DIR." >&2
    exit 1
  fi
}

show_status() {
  ensure_installed
  cd "$INSTALL_DIR"
  systemctl status datingbot.service --no-pager || true
  docker compose -f docker-compose.prod.yml -f docker-compose.override.yml ps
}

start_services() {
  require_root
  ensure_installed
  systemctl start docker
  systemctl start datingbot.service
  echo "DatingBot started."
}

stop_services() {
  require_root
  ensure_installed
  systemctl stop datingbot.service
  echo "DatingBot stopped."
}

restart_services() {
  require_root
  ensure_installed
  systemctl restart docker
  systemctl restart datingbot.service
  echo "DatingBot restarted."
}

show_logs() {
  ensure_installed
  cd "$INSTALL_DIR"
  docker compose -f docker-compose.prod.yml -f docker-compose.override.yml logs --tail=200 -f
}

backup_project() {
  require_root
  ensure_installed
  cd "$INSTALL_DIR"
  ./scripts/backup.sh
}

restore_project() {
  require_root
  ensure_installed
  read_prompt "Backup directory: " BACKUP_DIR
  read_prompt "Type RESTORE to continue: " CONFIRM
  if [[ "$CONFIRM" != RESTORE ]]; then
    echo "Restore cancelled."
    return
  fi
  cd "$INSTALL_DIR"
  CONFIRM_RESTORE=RESTORE ./scripts/restore.sh "$BACKUP_DIR"
}

update_project() {
  require_root
  ensure_installed
  cd "$INSTALL_DIR"
  ./scripts/update.sh
}

reinstall_project() {
  require_root
  curl -fsSL "https://raw.githubusercontent.com/$GITHUB_REPOSITORY/main/scripts/install.sh" | sudo bash
}

uninstall_project() {
  require_root
  if [[ ! -f "$INSTALL_DIR/scripts/uninstall.sh" ]]; then
    echo "DatingBot is not installed under $INSTALL_DIR. No uninstall is needed."
    return
  fi
  echo "This will stop and remove DatingBot services and application files."
  read_prompt "Type UNINSTALL to continue: " CONFIRM
  if [[ "$CONFIRM" != UNINSTALL ]]; then
    echo "Uninstall cancelled."
    return
  fi

  read_prompt "Also delete database and uploaded files? (yes/no): " DELETE_DATA
  if [[ "${DELETE_DATA,,}" == yes ]]; then
    read_prompt "Type DELETE DATABASE to confirm permanent data deletion: " CONFIRM_DELETE
    if [[ "$CONFIRM_DELETE" != "DELETE DATABASE" ]]; then
      echo "Permanent data deletion cancelled."
      return
    fi
    CONFIRM_UNINSTALL=yes DELETE_DATA=1 CONFIRM_DELETE_DATA="DELETE DATABASE" bash "$INSTALL_DIR/scripts/uninstall.sh"
  else
    CONFIRM_UNINSTALL=yes DELETE_DATA=0 bash "$INSTALL_DIR/scripts/uninstall.sh"
  fi
}

print_menu() {
  echo ""
  echo "================ DatingBot Manager ================"
  echo "1) Install / Reinstall"
  echo "2) Update"
  echo "3) Status"
  echo "4) Start"
  echo "5) Stop"
  echo "6) Restart"
  echo "7) Logs"
  echo "8) Backup"
  echo "9) Restore Backup"
  echo "10) Complete Uninstall"
  echo "0) Exit"
  echo "=================================================="
}

handle_command() {
  case "${1:-}" in
    install) reinstall_project ;;
    update) update_project ;;
    status) show_status ;;
    start) start_services ;;
    stop) stop_services ;;
    restart) restart_services ;;
    logs) show_logs ;;
    backup) backup_project ;;
    restore) restore_project ;;
    uninstall) uninstall_project ;;
    *) return 1 ;;
  esac
}

if [[ $# -gt 0 ]]; then
  if handle_command "$1"; then exit 0; fi
  echo "Usage: $0 [install|update|status|start|stop|restart|logs|backup|restore|uninstall]" >&2
  exit 2
fi

require_root
if [[ ! -d "$INSTALL_DIR" && "${1:-}" != "install" ]]; then
  echo "DatingBot is not installed under $INSTALL_DIR."
  echo "The installer will be started for option 1."
fi
while true; do
  print_menu
  read_prompt "Select an option: " choice
  case "$choice" in
    1) reinstall_project ;;
    2) update_project ;;
    3) show_status ;;
    4) start_services ;;
    5) stop_services ;;
    6) restart_services ;;
    7) show_logs ;;
    8) backup_project ;;
    9) restore_project ;;
    10) uninstall_project ;;
    0) exit 0 ;;
    *) echo "Invalid option. Please enter a number from 0 to 10." ;;
  esac
done
