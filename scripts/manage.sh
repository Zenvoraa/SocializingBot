#!/usr/bin/env bash
set -Eeuo pipefail

INSTALL_DIR="${INSTALL_DIR:-/opt/datingbot}"
GITHUB_REPOSITORY="Zenvoraa/SocializingBot"

require_root() {
  if [[ ${EUID:-$(id -u)} -ne 0 ]]; then
    echo "این عملیات باید با sudo اجرا شود." >&2
    exit 1
  fi
}

show_status() {
  cd "$INSTALL_DIR"
  systemctl status datingbot.service --no-pager || true
  docker compose -f docker-compose.prod.yml -f docker-compose.override.yml ps
}

start_services() {
  require_root
  systemctl start docker
  systemctl start datingbot.service
}

stop_services() {
  require_root
  systemctl stop datingbot.service
}

restart_services() {
  require_root
  systemctl restart docker
  systemctl restart datingbot.service
}

show_logs() {
  cd "$INSTALL_DIR"
  docker compose -f docker-compose.prod.yml -f docker-compose.override.yml logs --tail=200 -f
}

backup_project() {
  require_root
  "$INSTALL_DIR/scripts/backup.sh"
}

restore_project() {
  require_root
  read -r -p "Backup directory: " BACKUP_DIR
  read -r -p "Type RESTORE to continue: " CONFIRM
  [[ "$CONFIRM" == RESTORE ]] || { echo "Restore cancelled."; exit 0; }
  CONFIRM_RESTORE=RESTORE "$INSTALL_DIR/scripts/restore.sh" "$BACKUP_DIR"
}

update_project() {
  require_root
  "$INSTALL_DIR/scripts/update.sh"
}

uninstall_project() {
  require_root
  echo "این عملیات سرویس، Docker containers، systemd unit و پوشه پروژه را حذف می‌کند."
  read -r -p "Type UNINSTALL to continue: " CONFIRM
  [[ "$CONFIRM" == UNINSTALL ]] || { echo "Uninstall cancelled."; exit 0; }

  read -r -p "Delete database and uploaded files too? (yes/no): " DELETE_DATA
  if [[ "${DELETE_DATA,,}" == yes ]]; then
    read -r -p "Type DELETE DATABASE to confirm permanent data deletion: " CONFIRM_DELETE
    [[ "$CONFIRM_DELETE" == "DELETE DATABASE" ]] || { echo "Permanent data deletion cancelled."; exit 0; }
    CONFIRM_UNINSTALL=yes DELETE_DATA=1 CONFIRM_DELETE_DATA="DELETE DATABASE" "$INSTALL_DIR/scripts/uninstall.sh"
  else
    CONFIRM_UNINSTALL=yes DELETE_DATA=0 "$INSTALL_DIR/scripts/uninstall.sh"
  fi
}

print_menu() {
  echo ""
  echo "================ DatingBot Manager ================"
  echo "1) نصب / نصب مجدد"
  echo "2) به‌روزرسانی"
  echo "3) وضعیت"
  echo "4) Start"
  echo "5) Stop"
  echo "6) Restart"
  echo "7) لاگ‌ها"
  echo "8) پشتیبان‌گیری"
  echo "9) بازیابی پشتیبان"
  echo "10) حذف کامل پروژه"
  echo "0) خروج"
  echo "=================================================="
}

handle_command() {
  case "${1:-}" in
    install) require_root; curl -fsSL "https://raw.githubusercontent.com/$GITHUB_REPOSITORY/main/scripts/install.sh" | sudo bash ;;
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

if [[ ! -d "$INSTALL_DIR" ]]; then
  echo "DatingBot is not installed under $INSTALL_DIR." >&2
  exit 1
fi

if [[ $# -gt 0 ]]; then
  if handle_command "$1"; then exit 0; fi
  echo "Usage: $0 [install|update|status|start|stop|restart|logs|backup|restore|uninstall]" >&2
  exit 2
fi

require_root
while true; do
  print_menu
  read -r -p "گزینه: " choice
  case "$choice" in
    1) curl -fsSL "https://raw.githubusercontent.com/$GITHUB_REPOSITORY/main/scripts/install.sh" | sudo bash ;;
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
    *) echo "گزینه نامعتبر است." ;;
  esac
done
