#!/usr/bin/env bash
set -Eeuo pipefail

MANIFEST_DIR="/var/lib/datingbot"
MANIFEST_FILE="$MANIFEST_DIR/install-manifest"
REQUESTED_INSTALL_DIR="${INSTALL_DIR:-}"
CONFIRM_UNINSTALL="${CONFIRM_UNINSTALL:-}"
declare -a REMOVED=()
declare -a ALREADY_ABSENT=()
declare -a PRESERVED=()
declare -a FAILED=()
declare -a OWNED_CONTAINERS=()
declare -a OWNED_IMAGES=()
declare -a OWNED_IMAGE_TAGS=()
declare -a OWNED_VOLUMES=()
declare -a OWNED_NETWORKS=()
declare -a UNVERIFIED_DOCKER_RESOURCES=()
declare -a TRACKED_PACKAGES=()
declare -a TRACKED_FIREWALL_RULES=()
declare -a DOCKER_PACKAGES=()
DOCKER_PACKAGES_REMOVED=false

log() { printf '[DatingBot Uninstall] %s\n' "$*"; }
warn() { printf '[DatingBot Uninstall Warning] %s\n' "$*" >&2; }

UNINSTALL_FINAL_STATUS_REPORTED=false
uninstall_exit_trap() {
  local exit_code=$?
  if [[ "$UNINSTALL_FINAL_STATUS_REPORTED" != true && "$exit_code" -ne 0 ]]; then
    warn "UNINSTALL FAILED: the script stopped before final verification (exit code $exit_code). Review the messages above before retrying."
  fi
}
trap uninstall_exit_trap EXIT

manifest_get() {
  local key=$1
  [[ -f "$MANIFEST_FILE" ]] || return 0
  awk -F= -v key="$key" '$1 == key { sub(/^[^=]*=/, ""); value = $0 } END { print value }' "$MANIFEST_FILE"
}

add_unique() {
  local -n list=$1
  local value=$2 item
  for item in "${list[@]}"; do
    [[ "$item" == "$value" ]] && return 0
  done
  list+=("$value")
}

add_unique_image() {
  local image=$1 image_id
  image_id=$(docker image inspect --format '{{.Id}}' "$image" 2>/dev/null || true)
  [[ -n "$image_id" ]] || return 0
  add_unique OWNED_IMAGES "$image_id"
}

purge_plan_is_scoped() {
  local plan=$1 action package expected matched
  shift
  while read -r action package _; do
    [[ "$action" == Remv || "$action" == Purg ]] || continue
    matched=false
    for expected in "$@"; do
      if [[ "${expected%%:*}" == "${package%%:*}" ]]; then
        matched=true
        break
      fi
    done
    [[ "$matched" == true ]] || return 1
  done <<< "$plan"
}

is_safe_install_path() {
  local path=$1
  [[ "$path" == /* && "$path" != "/" && "$path" != *$'\n'* ]] || return 1
  [[ "$(realpath -m -- "$path" 2>/dev/null)" == "$path" ]] || return 1
  [[ ! -L "$path" ]] || return 1
}

if [[ ${EUID:-$(id -u)} -ne 0 ]]; then
  warn "Run this operation with sudo or as root."
  exit 1
fi

if [[ -f "$MANIFEST_FILE" ]]; then
  [[ ! -L "$MANIFEST_DIR" && ! -L "$MANIFEST_FILE" ]] || {
    warn "The installation manifest path is a symbolic link; refusing to trust it."
    exit 2
  }
  [[ "$(stat -c '%u' "$MANIFEST_FILE" 2>/dev/null || echo unknown)" == 0 ]] || {
    warn "The installation manifest is not owned by root; refusing to trust it."
    exit 2
  }
  MANIFEST_INSTALL_DIR=$(manifest_get install_dir)
  if [[ -n "$REQUESTED_INSTALL_DIR" && "$REQUESTED_INSTALL_DIR" != "$MANIFEST_INSTALL_DIR" ]]; then
    warn "The manifest belongs to $MANIFEST_INSTALL_DIR, not $REQUESTED_INSTALL_DIR; refusing to guess."
    exit 2
  fi
  INSTALL_DIR="$MANIFEST_INSTALL_DIR"
else
  INSTALL_DIR="${REQUESTED_INSTALL_DIR:-/opt/datingbot}"
  if [[ -f "$INSTALL_DIR/datingbot.conf" ]]; then
    while IFS='=' read -r key value; do
      case "$key" in
        INSTALL_DIR)
          [[ -n "$REQUESTED_INSTALL_DIR" ]] || INSTALL_DIR=${value%$'\r'}
          ;;
      esac
    done < "$INSTALL_DIR/datingbot.conf"
  fi
fi

if ! is_safe_install_path "$INSTALL_DIR"; then
  warn "Refusing unsafe installation path: $INSTALL_DIR"
  exit 2
fi

# Remove only management-command symlinks that point to this installation.
for manager_command in nexora datingbot; do
  manager_link="/usr/local/bin/$manager_command"
  if [[ -L "$manager_link" ]]; then
    manager_target=$(readlink "$manager_link" 2>/dev/null || true)
    if [[ "$manager_target" == "$INSTALL_DIR/scripts/manage.sh" ]]; then
      if rm -f -- "$manager_link"; then
        REMOVED+=("Nexora management command: $manager_link")
      else
        FAILED+=("Could not remove management command symlink: $manager_link")
      fi
    fi
  fi
done

if [[ -f "$MANIFEST_FILE" ]]; then
  IFS='|' read -r -a TRACKED_PACKAGES <<< "$(manifest_get packages_added)"
  IFS='|' read -r -a TRACKED_FIREWALL_RULES <<< "$(manifest_get firewall_rules_created)"
  IFS='|' read -r -a OWNED_IMAGE_TAGS <<< "$(manifest_get docker_image_tags_added)"
fi

INSTALL_DIR_EXISTS=false
if [[ -d "$INSTALL_DIR" ]]; then
  INSTALL_DIR_EXISTS=true
  if [[ ! -f "$INSTALL_DIR/docker-compose.prod.yml" && ! -f "$INSTALL_DIR/scripts/uninstall.sh" ]]; then
    warn "The directory lacks DatingBot installation markers; refusing to delete it."
    exit 2
  fi
fi

PROJECT_NAME=$(manifest_get compose_project)
if [[ -z "$PROJECT_NAME" ]]; then
  PROJECT_NAME=$(basename "$INSTALL_DIR" | tr '[:upper:]' '[:lower:]' | sed 's/[^a-z0-9_-]/-/g')
fi
[[ "$PROJECT_NAME" =~ ^[a-z0-9][a-z0-9_-]*$ ]] || PROJECT_NAME=""

DOCKER_AVAILABLE=false
if command -v docker >/dev/null 2>&1; then
  DOCKER_AVAILABLE=true
fi

PROJECT_CONTEXT_VERIFIED=false
if [[ -f "$MANIFEST_FILE" && -n "$(manifest_get compose_project)" ]]; then
  PROJECT_CONTEXT_VERIFIED=true
fi

known_service_name() {
  case "$1:$2" in
    mongodb:nexora-mongodb|mongodb:datingbot-mongodb|redis:nexora-redis|redis:datingbot-redis|backend:nexora-backend|backend:datingbot-backend|admin:nexora-admin|admin:datingbot-admin|nginx:nexora-nginx|nginx:datingbot-nginx|certbot:nexora-certbot|certbot:datingbot-certbot) return 0 ;;
    *) return 1 ;;
  esac
}

if [[ "$DOCKER_AVAILABLE" == true ]]; then
  if [[ -z "$(manifest_get compose_project)" ]]; then
    for candidate in nexora-backend nexora-mongodb nexora-redis nexora-admin nexora-nginx nexora-certbot datingbot-backend datingbot-mongodb datingbot-redis datingbot-admin datingbot-nginx datingbot-certbot; do
      project=$(docker inspect --type container -f '{{ index .Config.Labels "com.docker.compose.project" }}' "$candidate" 2>/dev/null || true)
      service=$(docker inspect --type container -f '{{ index .Config.Labels "com.docker.compose.service" }}' "$candidate" 2>/dev/null || true)
      working_dir=$(docker inspect --type container -f '{{ index .Config.Labels "com.docker.compose.project.working_dir" }}' "$candidate" 2>/dev/null || true)
      if [[ -n "$project" ]] && known_service_name "$service" "$candidate" &&
         { [[ -z "$working_dir" ]] || [[ "$working_dir" == "$INSTALL_DIR" ]]; }; then
        PROJECT_NAME=$project
        PROJECT_CONTEXT_VERIFIED=true
        break
      fi
    done
  fi

  if [[ -n "$PROJECT_NAME" ]]; then
    while IFS= read -r container; do
      [[ -n "$container" ]] || continue
      service=$(docker inspect -f '{{ index .Config.Labels "com.docker.compose.service" }}' "$container" 2>/dev/null || true)
      name=$(docker inspect -f '{{.Name}}' "$container" 2>/dev/null | sed 's#^/##' || true)
      working_dir=$(docker inspect -f '{{ index .Config.Labels "com.docker.compose.project.working_dir" }}' "$container" 2>/dev/null || true)
      project=$(docker inspect -f '{{ index .Config.Labels "com.docker.compose.project" }}' "$container" 2>/dev/null || true)
      if [[ "$project" == "$PROJECT_NAME" ]] &&
         { [[ "$working_dir" == "$INSTALL_DIR" ]] || known_service_name "$service" "$name"; }; then
        add_unique OWNED_CONTAINERS "$container"
        PROJECT_CONTEXT_VERIFIED=true
      else
        add_unique PRESERVED "Container $name has project label $project but cannot be safely attributed to $INSTALL_DIR."
      fi
    done < <(docker ps -aq --no-trunc --filter "label=com.docker.compose.project=$PROJECT_NAME" 2>/dev/null || true)
  fi

  if [[ "$PROJECT_CONTEXT_VERIFIED" == true && -n "$PROJECT_NAME" ]]; then
    if [[ -f "$MANIFEST_FILE" ]]; then
      IFS='|' read -r -a tracked_volumes <<< "$(manifest_get docker_volumes_added)"
      IFS='|' read -r -a tracked_networks <<< "$(manifest_get docker_networks_added)"
      for resource in "${tracked_volumes[@]}"; do
        [[ -n "$resource" ]] || continue
        resource_project=$(docker volume inspect -f '{{ index .Labels "com.docker.compose.project" }}' "$resource" 2>/dev/null || true)
        if [[ "$resource_project" == "$PROJECT_NAME" ]]; then
          add_unique OWNED_VOLUMES "$resource"
        else
          add_unique PRESERVED "Docker volume $resource is not verified as DatingBot-owned."
        fi
      done
      for resource in "${tracked_networks[@]}"; do
        [[ -n "$resource" ]] || continue
        resource_project=$(docker network inspect -f '{{ index .Labels "com.docker.compose.project" }}' "$resource" 2>/dev/null || true)
        if [[ "$resource_project" == "$PROJECT_NAME" ]]; then
          add_unique OWNED_NETWORKS "$resource"
        else
          add_unique PRESERVED "Docker network $resource is not verified as DatingBot-owned."
        fi
      done
    else
      while IFS= read -r resource; do
        [[ -n "$resource" ]] && add_unique OWNED_VOLUMES "$resource"
      done < <(docker volume ls -q --filter "label=com.docker.compose.project=$PROJECT_NAME" 2>/dev/null || true)
      while IFS= read -r resource; do
        [[ -n "$resource" ]] && add_unique OWNED_NETWORKS "$resource"
      done < <(docker network ls -q --filter "label=com.docker.compose.project=$PROJECT_NAME" 2>/dev/null || true)
    fi
    while IFS= read -r image; do
      [[ -n "$image" ]] && add_unique_image "$image"
    done < <(docker image ls -q --filter "label=com.docker.compose.project=$PROJECT_NAME" 2>/dev/null | sort -u || true)
  fi
  while IFS= read -r image; do
    [[ -n "$image" ]] && add_unique_image "$image"
  done < <(manifest_get docker_images_added | tr '|' '\n')

  for candidate in nexora-backend nexora-mongodb nexora-redis nexora-admin nexora-nginx nexora-certbot datingbot-backend datingbot-mongodb datingbot-redis datingbot-admin datingbot-nginx datingbot-certbot; do
    if docker inspect --type container "$candidate" >/dev/null 2>&1; then
      candidate_id=$(docker inspect --type container -f '{{.Id}}' "$candidate" 2>/dev/null || true)
      if [[ -n "$candidate_id" ]]; then
        is_owned=false
        for container in "${OWNED_CONTAINERS[@]}"; do
          [[ "$container" == "$candidate_id" ]] && is_owned=true
        done
        if [[ "$is_owned" == false ]]; then
          add_unique UNVERIFIED_DOCKER_RESOURCES "container $candidate"
        fi
      fi
    fi
  done
  if [[ -n "$PROJECT_NAME" ]]; then
    for candidate in "${PROJECT_NAME}_mongodb_data" "${PROJECT_NAME}_redis_data" "${PROJECT_NAME}_backend_uploads"; do
      if docker volume inspect "$candidate" >/dev/null 2>&1 &&
         [[ ! " ${OWNED_VOLUMES[*]} " =~ " $candidate " ]]; then
        if [[ -f "$MANIFEST_DIR/volumes-before.txt" ]] && grep -Fxq "$candidate" "$MANIFEST_DIR/volumes-before.txt"; then
          add_unique PRESERVED "Pre-existing Docker volume $candidate was preserved."
        else
          add_unique UNVERIFIED_DOCKER_RESOURCES "volume $candidate"
        fi
      fi
    done
    for candidate in "${PROJECT_NAME}-backend" "${PROJECT_NAME}-admin"; do
      if docker image inspect "$candidate" >/dev/null 2>&1; then
        candidate_id=$(docker image inspect -f '{{.Id}}' "$candidate" 2>/dev/null || true)
        if [[ -n "$candidate_id" && ! " ${OWNED_IMAGES[*]} " =~ " $candidate_id " ]]; then
          if [[ -f "$MANIFEST_DIR/images-before.txt" ]] && grep -Fxq "$candidate_id" "$MANIFEST_DIR/images-before.txt"; then
            add_unique PRESERVED "Pre-existing Docker image $candidate ($candidate_id) was preserved."
          else
            add_unique UNVERIFIED_DOCKER_RESOURCES "image $candidate"
          fi
        fi
      fi
    done
  fi
fi

disk_before=$(df -hP "$INSTALL_DIR" 2>/dev/null | awk 'NR == 2 {print $4 " available (" $5 " used)"}' || true)
[[ -n "$disk_before" ]] || disk_before="unavailable"
app_size="already absent"
if [[ "$INSTALL_DIR_EXISTS" == true ]]; then
  app_size=$(du -sh "$INSTALL_DIR" 2>/dev/null | awk '{print $1}' || echo "unknown")
fi

log "Pre-removal summary:"
log "  Installation: $INSTALL_DIR ($app_size)"
log "  Installation manifest: $([[ -f "$MANIFEST_FILE" ]] && echo present || echo absent;)"
log "  systemd unit: $([[ -e /etc/systemd/system/datingbot.service ]] && echo present || echo absent;)"
log "  DatingBot-labeled containers: ${#OWNED_CONTAINERS[@]}"
log "  DatingBot-labeled images: ${#OWNED_IMAGES[@]}"
log "  DatingBot-labeled volumes: ${#OWNED_VOLUMES[@]}"
log "  DatingBot-labeled networks: ${#OWNED_NETWORKS[@]}"
log "  Tracked added packages: ${#TRACKED_PACKAGES[@]}"
log "  Tracked firewall rules: ${#TRACKED_FIREWALL_RULES[@]} (SSH access will be preserved)"
for resource in "${UNVERIFIED_DOCKER_RESOURCES[@]}"; do log "  Ownership not proven: Docker $resource"; done
log "  Docker pre-install state: active=$(manifest_get docker_service_was_active), enabled=$(manifest_get docker_service_was_enabled)"
log "  Matching DatingBot backup/health-check cron entries will be removed; all other scheduled tasks are preserved."
log "  Host Nginx, Node.js/npm, PM2, user/group accounts, external certificates, and untracked cron/log files are not removed."
log "  All owned database volumes, uploads, environment secrets, backups, and app-local certificates will be permanently deleted."
for container in "${OWNED_CONTAINERS[@]}"; do
  log "  Remove container: $(docker inspect -f '{{.Name}}' "$container" 2>/dev/null | sed 's#^/##' || echo "$container")"
done
for image in "${OWNED_IMAGES[@]}"; do log "  Remove owned image ID: $image"; done
for volume in "${OWNED_VOLUMES[@]}"; do log "  Remove owned volume: $volume"; done
for network in "${OWNED_NETWORKS[@]}"; do log "  Remove owned network: $network"; done
for package in "${TRACKED_PACKAGES[@]}"; do log "  Review tracked package: $package"; done
for rule in "${TRACKED_FIREWALL_RULES[@]}"; do log "  Review tracked UFW rule: $rule"; done
[[ ${#OWNED_CONTAINERS[@]} -gt 0 ]] || log "  No attributable DatingBot containers detected."
[[ ${#OWNED_IMAGES[@]} -gt 0 ]] || log "  No attributable DatingBot images detected."
[[ ${#OWNED_VOLUMES[@]} -gt 0 ]] || log "  No attributable DatingBot volumes detected."
[[ ${#OWNED_NETWORKS[@]} -gt 0 ]] || log "  No attributable DatingBot networks detected."

if [[ "$INSTALL_DIR_EXISTS" == false && ! -e /etc/systemd/system/datingbot.service &&
      ${#OWNED_CONTAINERS[@]} -eq 0 && ${#OWNED_IMAGES[@]} -eq 0 &&
      ${#OWNED_VOLUMES[@]} -eq 0 && ${#OWNED_NETWORKS[@]} -eq 0 &&
      ! -f "$MANIFEST_FILE" ]]; then
  ALREADY_ABSENT+=("No tracked DatingBot installation or resources were found.")
  UNINSTALL_FINAL_STATUS_REPORTED=true
  log "Nothing to uninstall."
  log "UNINSTALL SUCCESSFUL: no tracked DatingBot installation or resources were present."
  exit 0
fi

if [[ "$CONFIRM_UNINSTALL" != yes ]]; then
  if [[ -r /dev/tty ]]; then
    printf 'Type UNINSTALL DATINGBOT to permanently remove these resources: ' >/dev/tty
    IFS= read -r confirmation </dev/tty || confirmation=""
    [[ "$confirmation" == "UNINSTALL DATINGBOT" ]] || {
      log "Uninstall cancelled."
      exit 0
    }
  else
    warn "Set CONFIRM_UNINSTALL=yes after reviewing the removal summary."
    exit 2
  fi
fi

mounted_paths=""
if [[ -e "$INSTALL_DIR" ]]; then
  mounted_paths=$(findmnt -rn -o TARGET 2>/dev/null | awk -v root="$INSTALL_DIR" '$0 == root || index($0, root "/") == 1' || true)
  if [[ -n "$mounted_paths" ]]; then
    FAILED+=("Application directory contains mount point(s); preserving it to avoid deleting unrelated mounted data: ${mounted_paths//$'\n'/, }")
  fi
fi

unit_owned=$(manifest_get systemd_unit_owned)
APP_CLEANUP_SAFE=true
if [[ -n "$mounted_paths" ]]; then
  APP_CLEANUP_SAFE=false
fi
if [[ -L /etc/systemd/system/datingbot.service ]]; then
  unit_owned=false
fi
if [[ -e /etc/systemd/system/datingbot.service && "$unit_owned" != true ]] &&
   grep -Fq 'Description=DatingBot Docker Compose Application' /etc/systemd/system/datingbot.service &&
   grep -Fq "WorkingDirectory=$INSTALL_DIR" /etc/systemd/system/datingbot.service; then
  unit_owned=true
fi
if [[ -e /etc/systemd/system/datingbot.service && "$unit_owned" == true ]]; then
  if systemctl disable --now datingbot.service >/dev/null 2>&1; then
    REMOVED+=("Stopped and disabled datingbot.service")
    if rm -f /etc/systemd/system/datingbot.service; then
      REMOVED+=("Removed /etc/systemd/system/datingbot.service")
    else
      FAILED+=("Could not remove /etc/systemd/system/datingbot.service.")
      APP_CLEANUP_SAFE=false
    fi
    systemctl daemon-reload >/dev/null 2>&1 || FAILED+=("systemd daemon-reload failed.")
  else
    FAILED+=("Could not stop/disable datingbot.service; inspect systemctl status datingbot.service.")
    APP_CLEANUP_SAFE=false
  fi
elif [[ -e /etc/systemd/system/datingbot.service ]]; then
  FAILED+=("datingbot.service is not proven to be owned by this DatingBot installation; its application directory and resources were preserved.")
  APP_CLEANUP_SAFE=false
else
  ALREADY_ABSENT+=("DatingBot systemd unit")
fi

if [[ "$APP_CLEANUP_SAFE" == true ]]; then
  for container in "${OWNED_CONTAINERS[@]}"; do
    if docker rm -f "$container" >/dev/null 2>&1; then
      REMOVED+=("Docker container $container")
    else
      FAILED+=("Could not stop/remove Docker container $container.")
    fi
  done

  for volume in "${OWNED_VOLUMES[@]}"; do
    if docker volume rm "$volume" >/dev/null 2>&1; then
      REMOVED+=("Docker volume $volume")
    else
      FAILED+=("Could not remove Docker volume $volume; it may still be mounted or in use.")
    fi
  done

  for network in "${OWNED_NETWORKS[@]}"; do
    if docker network rm "$network" >/dev/null 2>&1; then
      REMOVED+=("Docker network $network")
    else
      FAILED+=("Could not remove Docker network $network; it may still be in use.")
    fi
  done

  for image in "${OWNED_IMAGES[@]}"; do
    references=$(docker ps -aq --filter "ancestor=$image" 2>/dev/null || true)
    if [[ -n "$references" ]]; then
      PRESERVED+=("Docker image $image is still referenced by a container; preserving it.")
    else
      image_tags=$(docker image inspect -f '{{range .RepoTags}}{{println .}}{{end}}' "$image" 2>/dev/null || true)
      removed_image_tag=false
      while IFS= read -r image_tag; do
        [[ -n "$image_tag" ]] || continue
        tag_owned=false
        for tracked_tag in "${OWNED_IMAGE_TAGS[@]}"; do
          [[ "$image_tag" == "$tracked_tag" ]] && tag_owned=true
        done
        if [[ "$tag_owned" == false && "$PROJECT_CONTEXT_VERIFIED" == true ]]; then
          image_project=$(docker image inspect -f '{{ index .Config.Labels "com.docker.compose.project" }}' "$image" 2>/dev/null || true)
          image_service=$(docker image inspect -f '{{ index .Config.Labels "com.docker.compose.service" }}' "$image" 2>/dev/null || true)
          case "$image_project:$image_service:$image_tag" in
            "$PROJECT_NAME:backend:$PROJECT_NAME-backend"*|"$PROJECT_NAME:admin:$PROJECT_NAME-admin"*) tag_owned=true ;;
          esac
        fi
        if [[ "$tag_owned" == true ]]; then
          if docker image rm "$image_tag" >/dev/null 2>&1; then
            REMOVED+=("DatingBot image tag $image_tag")
            removed_image_tag=true
          else
            FAILED+=("Could not remove DatingBot image tag $image_tag.")
          fi
        fi
      done <<< "$image_tags"
      if [[ -z "$(docker image inspect -f '{{range .RepoTags}}{{println .}}{{end}}' "$image" 2>/dev/null || true)" ]]; then
        if docker image rm "$image" >/dev/null 2>&1; then
          REMOVED+=("Unreferenced Docker image $image")
          removed_image_tag=true
        fi
      fi
      if [[ "$removed_image_tag" == false ]]; then
        PRESERVED+=("Docker image $image has no verifiable DatingBot-only tag and was preserved.")
      fi
    fi
  done
else
  PRESERVED+=("DatingBot Docker resources were preserved because a mount-point or service-ownership safety check failed.")
fi

if [[ "$PROJECT_CONTEXT_VERIFIED" == false ]]; then
  PRESERVED+=("Docker resources without DatingBot ownership labels/manifest were left untouched.")
fi
if [[ "$DOCKER_AVAILABLE" == true ]]; then
  if cache_entries=$(docker builder du --format '{{.ID}}' 2>/dev/null); then
    [[ -z "$cache_entries" ]] || PRESERVED+=("Docker build cache was left untouched because it is shared and has no per-project ownership metadata.")
  else
    PRESERVED+=("Docker build cache could not be inspected and was left untouched.")
  fi
  other_container_count=$(docker ps -aq 2>/dev/null | wc -l | tr -d ' ')
  other_image_count=$(docker image ls -q 2>/dev/null | sort -u | wc -l | tr -d ' ')
  other_volume_count=$(docker volume ls -q 2>/dev/null | wc -l | tr -d ' ')
  if network_names=$(docker network ls --format '{{.Name}}' 2>/dev/null); then
    other_network_count=$(printf '%s\n' "$network_names" | awk 'NF && $0 !~ /^(bridge|host|none)$/ { count++ } END { print count+0 }')
  else
    other_network_count=1
    FAILED+=("Could not inspect Docker networks; Docker packages will be preserved.")
  fi
  if [[ "$other_container_count" -gt 0 ]]; then PRESERVED+=("$other_container_count Docker container(s) remain and were not removed."); fi
  if [[ "$other_image_count" -gt 0 ]]; then PRESERVED+=("$other_image_count Docker image(s) remain and were not removed."); fi
  if [[ "$other_volume_count" -gt 0 ]]; then PRESERVED+=("$other_volume_count Docker volume(s) remain and were not removed."); fi
  if [[ "$other_network_count" -gt 0 ]]; then PRESERVED+=("$other_network_count non-default Docker network(s) remain and were not removed."); fi
fi

if [[ "$APP_CLEANUP_SAFE" == true ]] && command -v ufw >/dev/null 2>&1; then
  for rule in "${TRACKED_FIREWALL_RULES[@]}"; do
    [[ -n "$rule" ]] || continue
    if [[ "$rule" == OpenSSH ]]; then
      PRESERVED+=("UFW OpenSSH rule was preserved to avoid locking out server administrators.")
      continue
    fi
    if [[ "$PROJECT_CONTEXT_VERIFIED" == false && ! -f "$MANIFEST_FILE" ]]; then
      PRESERVED+=("UFW rule '$rule' has no reliable ownership record.")
      continue
    fi
    if ufw show added 2>/dev/null | grep -Fqx "ufw allow $rule"; then
      port=${rule%/tcp}
      if [[ "$port" =~ ^[0-9]+$ ]] &&
         { ss -H -ltn 2>/dev/null | awk -v suffix=":$port" '$4 ~ (suffix "$") { found=1 } END { exit !found }' ||
           docker ps --filter "publish=$port" -q 2>/dev/null | grep -q .; }; then
        PRESERVED+=("UFW rule '$rule' is still needed by a listening host or another published container.")
        continue
      fi
      if ufw --force delete allow "$rule" >/dev/null 2>&1; then
        REMOVED+=("DatingBot-created UFW rule: $rule")
      else
        FAILED+=("Could not remove tracked UFW rule '$rule'.")
      fi
    else
      ALREADY_ABSENT+=("UFW rule '$rule'")
    fi
  done
fi
if [[ "$(manifest_get ufw_was_active)" == false ]] &&
   command -v ufw >/dev/null 2>&1 && ufw status 2>/dev/null | grep -q '^Status: active'; then
  PRESERVED+=("UFW was enabled during installation and remains enabled to protect other firewall rules and remote access.")
fi
if [[ "$(manifest_get docker_installed_by_datingbot)" != true && "$DOCKER_AVAILABLE" == true ]]; then
  if [[ "$(manifest_get docker_service_was_active)" == false ]] && systemctl is-active --quiet docker.service; then
    PRESERVED+=("Pre-existing Docker was started during installation and remains active because other applications may now depend on it.")
  fi
  if [[ "$(manifest_get docker_service_was_enabled)" == false ]] && systemctl is-enabled --quiet docker.service; then
    PRESERVED+=("Pre-existing Docker was enabled during installation and remains enabled to avoid disrupting other workloads.")
  fi
fi

if [[ "$APP_CLEANUP_SAFE" != true ]]; then
  PRESERVED+=("Application files were preserved because a mount-point or service-ownership safety check failed.")
elif [[ "$INSTALL_DIR_EXISTS" == true && -d "$INSTALL_DIR" ]]; then
  if [[ -n "$mounted_paths" ]]; then
    PRESERVED+=("Application files containing mount points were preserved.")
  elif rm -rf -- "$INSTALL_DIR"; then
    REMOVED+=("Application directory, secrets, app-local certificates, backups, and generated files: $INSTALL_DIR")
  else
    FAILED+=("Could not remove application directory $INSTALL_DIR.")
  fi
else
  ALREADY_ABSENT+=("Application directory $INSTALL_DIR")
fi

if command -v crontab >/dev/null 2>&1; then
  while IFS=: read -r username _; do
    temporary=$(mktemp)
    if crontab -l -u "$username" > "$temporary" 2>/dev/null; then
      filtered="${temporary}.filtered"
      awk -v path="$INSTALL_DIR" '
        index($0, path) && ($0 ~ /scripts\/(backup|backup-mongodb|health-check|restore)\.sh/) { next }
        { print }
      ' "$temporary" > "$filtered"
      if ! cmp -s "$temporary" "$filtered"; then
        if crontab -u "$username" "$filtered" 2>/dev/null; then
          REMOVED+=("DatingBot script cron entries for user $username")
        else
          FAILED+=("Could not update cron entries for user $username.")
        fi
      fi
      rm -f "$filtered"
    fi
    rm -f "$temporary"
  done < <(getent passwd | cut -d: -f1)
fi

for cron_file in /etc/crontab /etc/cron.d/*; do
  [[ -f "$cron_file" ]] || continue
  if [[ -L "$cron_file" ]]; then
    if grep -Fq "$INSTALL_DIR" "$cron_file" 2>/dev/null; then
      FAILED+=("DatingBot cron entry is in a symlinked system cron file and was preserved: $cron_file")
    fi
    continue
  fi
  cron_temp=$(mktemp "${cron_file}.tmp.XXXXXX")
  awk -v path="$INSTALL_DIR" '
    index($0, path) && ($0 ~ /scripts\/(backup|backup-mongodb|health-check|restore)\.sh/) { next }
    { print }
  ' "$cron_file" > "$cron_temp"
  if ! cmp -s "$cron_file" "$cron_temp"; then
    if chown --reference="$cron_file" "$cron_temp" &&
       chmod --reference="$cron_file" "$cron_temp" &&
       mv -f -- "$cron_temp" "$cron_file"; then
      REMOVED+=("DatingBot cron entries in $cron_file")
    else
      rm -f "$cron_temp"
      FAILED+=("Could not update system cron file $cron_file.")
    fi
  else
    rm -f "$cron_temp"
  fi
done

if command -v crontab >/dev/null 2>&1; then
  while IFS=: read -r username _; do
    if crontab -l -u "$username" 2>/dev/null |
       awk -v path="$INSTALL_DIR" 'index($0, path) && ($0 ~ /scripts\/(backup|backup-mongodb|health-check|restore)\.sh/) { found=1 } END { exit !found }'; then
      FAILED+=("DatingBot cron entries remain in user $username's crontab.")
    fi
  done < <(getent passwd | cut -d: -f1)
fi
for cron_file in /etc/crontab /etc/cron.d/*; do
  [[ -f "$cron_file" ]] || continue
  if awk -v path="$INSTALL_DIR" 'index($0, path) && ($0 ~ /scripts\/(backup|backup-mongodb|health-check|restore)\.sh/) { found=1 } END { exit !found }' "$cron_file"; then
    FAILED+=("DatingBot cron entries remain in $cron_file.")
  fi
done

# Removing only tracked Docker packages is safe only when the installer owns Docker
# and no remaining Docker workloads or local data may belong to another application.
if [[ "$(manifest_get docker_installed_by_datingbot)" == true && "$DOCKER_AVAILABLE" == true ]]; then
  remaining_containers=$(docker ps -aq 2>/dev/null || true)
  remaining_images=$(docker image ls -q 2>/dev/null | sort -u || true)
  remaining_volumes=$(docker volume ls -q 2>/dev/null || true)
  remaining_networks=$(docker network ls --format '{{.Name}}' 2>/dev/null | grep -Ev '^(bridge|host|none)$' || true)
  cache_check_succeeded=false
  if remaining_cache=$(docker builder du --format '{{.ID}}' 2>/dev/null); then
    cache_check_succeeded=true
  else
    remaining_cache="unknown"
  fi
  if [[ -z "$remaining_containers" && -z "$remaining_images" && -z "$remaining_volumes" &&
        -z "$remaining_networks" && -z "$remaining_cache" && "$cache_check_succeeded" == true ]]; then
    for package in "${TRACKED_PACKAGES[@]}"; do
      case "${package%%:*}" in
        docker-ce|docker-ce-cli|docker-ce-rootless-extras|containerd.io|docker-buildx-plugin|docker-compose-plugin)
          if dpkg-query -W -f='${db:Status-Status}' "$package" 2>/dev/null | grep -qx installed; then
            DOCKER_PACKAGES+=("$package")
          fi
          ;;
      esac
    done
    purge_plan=""
    if [[ ${#DOCKER_PACKAGES[@]} -gt 0 ]]; then
      purge_plan=$(apt-get -s purge "${DOCKER_PACKAGES[@]}" 2>/dev/null || true)
    fi
    if [[ ${#DOCKER_PACKAGES[@]} -gt 0 ]] && [[ -n "$purge_plan" ]] &&
       purge_plan_is_scoped "$purge_plan" "${DOCKER_PACKAGES[@]}" &&
       apt-get purge -y "${DOCKER_PACKAGES[@]}"; then
          DOCKER_PACKAGES_REMOVED=true
        REMOVED+=("DatingBot-installed Docker packages: ${DOCKER_PACKAGES[*]}")
        if [[ "$(manifest_get docker_apt_source_created)" == true ]]; then
          if rm -f /etc/apt/sources.list.d/docker.sources; then
            REMOVED+=("DatingBot-created Docker apt source")
          else
            FAILED+=("Could not remove DatingBot-created Docker apt source.")
          fi
        fi
        if [[ "$(manifest_get docker_apt_key_created)" == true ]]; then
          if grep -R -Fq '/etc/apt/keyrings/docker.asc' /etc/apt/sources.list.d /etc/apt/sources.list 2>/dev/null; then
            PRESERVED+=("Docker signing key is still referenced by another apt source and was preserved.")
          elif rm -f /etc/apt/keyrings/docker.asc; then
            REMOVED+=("DatingBot-created Docker apt signing key")
          else
            FAILED+=("Could not remove DatingBot-created Docker apt signing key.")
          fi
        fi
        systemctl daemon-reload >/dev/null 2>&1 || true
    else
      PRESERVED+=("Docker package removal was skipped because the purge plan was empty, failed, or would affect packages not explicitly tracked as DatingBot-installed.")
    fi
  else
    PRESERVED+=("Docker was installed by DatingBot but other Docker resources remain or its build cache could not be inspected; the engine and packages were preserved.")
  fi
elif [[ "$(manifest_get docker_installed_by_datingbot)" == true ]]; then
  PRESERVED+=("Docker installation ownership is recorded, but Docker is already absent.")
  ALREADY_ABSENT+=("Docker engine")
fi

if [[ "$DOCKER_PACKAGES_REMOVED" != true ]]; then
  if [[ "$(manifest_get docker_apt_source_created)" == true && -e /etc/apt/sources.list.d/docker.sources ]]; then
    PRESERVED+=("Docker apt source /etc/apt/sources.list.d/docker.sources was retained because the Docker engine or workloads remain.")
  fi
  if [[ "$(manifest_get docker_apt_key_created)" == true && -e /etc/apt/keyrings/docker.asc ]]; then
    PRESERVED+=("Docker apt signing key /etc/apt/keyrings/docker.asc was retained because the Docker engine or workloads remain.")
  fi
fi

# Purge only tracked non-Docker packages whose removal plan cannot affect
# packages outside the installer's ownership manifest. Keep host security and
# common system utilities because other workloads may rely on them.
declare -a NON_DOCKER_PACKAGES=()
for package in "${TRACKED_PACKAGES[@]}"; do
  [[ -n "$package" ]] || continue
  package_name="${package%%:*}"
  case "$package_name" in
    docker-ce|docker-ce-cli|docker-ce-rootless-extras|containerd.io|docker-buildx-plugin|docker-compose-plugin)
      continue
      ;;
    openssh-server|ufw|ca-certificates|curl|gnupg|git|openssl|jq)
      PRESERVED+=("Tracked host utility package $package was preserved for server access, security, or shared system use.")
      continue
      ;;
  esac
  if dpkg-query -W -f='${db:Status-Status}' "$package" 2>/dev/null | grep -qx installed; then
    add_unique NON_DOCKER_PACKAGES "$package"
  fi
done

if [[ ${#NON_DOCKER_PACKAGES[@]} -gt 0 ]]; then
  non_docker_purge_plan=$(apt-get -s purge --auto-remove "${NON_DOCKER_PACKAGES[@]}" 2>/dev/null || true)
  if [[ -n "$non_docker_purge_plan" ]] &&
     purge_plan_is_scoped "$non_docker_purge_plan" "${NON_DOCKER_PACKAGES[@]}"; then
    if apt-get purge -y --auto-remove "${NON_DOCKER_PACKAGES[@]}"; then
      REMOVED+=("Tracked DatingBot-only packages: ${NON_DOCKER_PACKAGES[*]}")
    else
      FAILED+=("Could not purge tracked non-Docker packages: ${NON_DOCKER_PACKAGES[*]}.")
    fi
  else
    PRESERVED+=("Tracked non-Docker packages were preserved because apt could not prove that their removal would affect only DatingBot-tracked packages.")
  fi
fi

for package in "${TRACKED_PACKAGES[@]}"; do
  if dpkg-query -W -f='${db:Status-Status}' "$package" 2>/dev/null | grep -qx installed; then
    case "${package%%:*}" in
      docker-ce|docker-ce-cli|docker-ce-rootless-extras|containerd.io|docker-buildx-plugin|docker-compose-plugin)
        if [[ "$(manifest_get docker_installed_by_datingbot)" == true ]]; then
          PRESERVED+=("Tracked package $package remains because Docker is shared, has residual resources, or could not be safely removed.")
        else
          PRESERVED+=("Tracked package $package remains because Docker predated DatingBot.")
        fi
        ;;
      *)
        PRESERVED+=("Tracked system package $package remains because its use by other software cannot be ruled out.")
        ;;
    esac
  fi
done

if [[ "$INSTALL_DIR_EXISTS" == false ]]; then
  ALREADY_ABSENT+=("Application files")
fi

for log_file in /var/log/nexora-backup.log /var/log/nexora-health.log; do
  if [[ -e "$log_file" ]]; then
    PRESERVED+=("External log $log_file was preserved because it is not tracked as installer-created.")
  fi
done

disk_after_path="$INSTALL_DIR"
[[ -e "$disk_after_path" ]] || disk_after_path=$(dirname "$INSTALL_DIR")
disk_after=$(df -hP "$disk_after_path" 2>/dev/null | awk 'NR == 2 {print $4 " available (" $5 " used)"}' || true)
[[ -n "$disk_after" ]] || disk_after="unavailable"

log "Final verification:"
verification_remaining=0
if [[ -e "$INSTALL_DIR" ]]; then
  FAILED+=("Application directory still exists: $INSTALL_DIR")
  verification_remaining=1
fi
if [[ -e /etc/systemd/system/datingbot.service && "$unit_owned" == true ]]; then
  FAILED+=("DatingBot systemd unit still exists.")
  verification_remaining=1
fi
if [[ -e /etc/systemd/system/multi-user.target.wants/datingbot.service && "$unit_owned" == true ]]; then
  FAILED+=("DatingBot systemd enablement symlink still exists.")
  verification_remaining=1
fi
if [[ "$DOCKER_AVAILABLE" == true && "$PROJECT_CONTEXT_VERIFIED" == true && -n "$PROJECT_NAME" ]]; then
  remaining_project_containers=$(docker ps -aq --filter "label=com.docker.compose.project=$PROJECT_NAME" 2>/dev/null || true)
  remaining_project_volumes=$(docker volume ls -q --filter "label=com.docker.compose.project=$PROJECT_NAME" 2>/dev/null || true)
  remaining_project_networks=$(docker network ls -q --filter "label=com.docker.compose.project=$PROJECT_NAME" 2>/dev/null || true)
  if [[ -n "$remaining_project_containers" ]]; then
    FAILED+=("DatingBot-labeled containers remain: $remaining_project_containers")
    verification_remaining=1
  fi
  while IFS= read -r resource; do
    [[ -n "$resource" ]] || continue
    if [[ -f "$MANIFEST_DIR/volumes-before.txt" ]] && grep -Fxq "$resource" "$MANIFEST_DIR/volumes-before.txt"; then
      PRESERVED+=("Pre-existing Docker volume $resource was preserved.")
    else
      FAILED+=("DatingBot-labeled volume remains: $resource")
      verification_remaining=1
    fi
  done <<< "$remaining_project_volumes"
  while IFS= read -r resource; do
    [[ -n "$resource" ]] || continue
    if [[ -f "$MANIFEST_DIR/networks-before.txt" ]] && grep -Fxq "$resource" "$MANIFEST_DIR/networks-before.txt"; then
      PRESERVED+=("Pre-existing Docker network $resource was preserved.")
    else
      FAILED+=("DatingBot-labeled network remains: $resource")
      verification_remaining=1
    fi
  done <<< "$remaining_project_networks"
  for image in "${OWNED_IMAGES[@]}"; do
    if docker image inspect "$image" >/dev/null 2>&1; then
      FAILED+=("Tracked DatingBot image remains: $image")
      verification_remaining=1
    fi
  done
fi
if command -v ufw >/dev/null 2>&1; then
  for rule in "${TRACKED_FIREWALL_RULES[@]}"; do
    [[ -n "$rule" && "$rule" != OpenSSH ]] || continue
    if ufw show added 2>/dev/null | grep -Fqx "ufw allow $rule"; then
      FAILED+=("Tracked project firewall rule remains: $rule")
      verification_remaining=1
    fi
  done
fi
if [[ ${#UNVERIFIED_DOCKER_RESOURCES[@]} -gt 0 ]]; then
  FAILED+=("Potential DatingBot Docker resource(s) remain without sufficient ownership evidence: ${UNVERIFIED_DOCKER_RESOURCES[*]}")
  verification_remaining=1
fi
if [[ "$unit_owned" == true ]] && systemctl is-active --quiet datingbot.service; then
  FAILED+=("DatingBot systemd service is still active.")
  verification_remaining=1
fi
if [[ ${#FAILED[@]} -gt 0 ]]; then
  verification_remaining=1
fi

if [[ "$verification_remaining" -eq 0 && -d "$MANIFEST_DIR" ]]; then
  for owned_file in "$MANIFEST_FILE" "$MANIFEST_DIR/packages-before.txt" "$MANIFEST_DIR/images-before.txt" \
                    "$MANIFEST_DIR/volumes-before.txt" "$MANIFEST_DIR/networks-before.txt"; do
    if [[ -e "$owned_file" ]] && ! rm -f -- "$owned_file"; then
      FAILED+=("Could not remove DatingBot tracking file $owned_file.")
      verification_remaining=1
    fi
  done
  for owned_temp in "$MANIFEST_DIR"/install-manifest.tmp.*; do
    [[ -e "$owned_temp" ]] || continue
    if ! rm -f -- "$owned_temp"; then
      FAILED+=("Could not remove temporary tracking file $owned_temp.")
      verification_remaining=1
    fi
  done
  if [[ "$verification_remaining" -eq 0 ]]; then
    if rmdir "$MANIFEST_DIR" 2>/dev/null; then
      REMOVED+=("DatingBot ownership manifest and baseline snapshots")
    elif [[ -d "$MANIFEST_DIR" ]]; then
      PRESERVED+=("Non-DatingBot files remain in $MANIFEST_DIR; they were preserved.")
    fi
  fi
fi

log "Removal report:"
for item in "${REMOVED[@]}"; do log "  REMOVED: $item"; done
for item in "${ALREADY_ABSENT[@]}"; do log "  ALREADY ABSENT: $item"; done
for item in "${PRESERVED[@]}"; do log "  PRESERVED: $item"; done
for item in "${FAILED[@]}"; do warn "  NOT REMOVED: $item"; done
log "Disk space: before ${disk_before}; after ${disk_after}."

if [[ "$verification_remaining" -eq 0 && ${#PRESERVED[@]} -eq 0 ]]; then
  UNINSTALL_FINAL_STATUS_REPORTED=true
  log "UNINSTALL SUCCESSFUL: all tracked DatingBot files and resources were removed."
  exit 0
fi

if [[ "$verification_remaining" -eq 0 ]]; then
  UNINSTALL_FINAL_STATUS_REPORTED=true
  log "UNINSTALL SUCCESSFUL: all verified DatingBot-owned resources were removed; shared or untracked resources were intentionally preserved."
  exit 0
fi

UNINSTALL_FINAL_STATUS_REPORTED=true
warn "UNINSTALL FAILED: project-related files or resources remain or could not be verified. The ownership manifest has been retained for safe retry."
exit 1
