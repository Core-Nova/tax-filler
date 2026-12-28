#!/usr/bin/env bash
# Y05: Gitea Actions and a runner for it, in the VM. OWNER-RUN: nothing calls this script; it changes the VM.
#   pnpm vm vm-ci-runner.sh install            everything below, idempotent; safe to run again
#   pnpm vm vm-ci-runner.sh build-image        (re)build the job image deploy/ci-runner/Dockerfile (after a version bump)
#   pnpm vm vm-ci-runner.sh register           register the runner with Gitea if it is not yet (install does this)
#   pnpm vm vm-ci-runner.sh status             what runs, what is missing; changes nothing
#   pnpm vm vm-ci-runner.sh rotate             new registration: drops the old runner credentials, registers again
#   pnpm vm vm-ci-runner.sh hosts              refresh the git.taxfiller.localhost entry for the job containers
#   pnpm vm vm-ci-runner.sh prune              remove old images and build cache of the runner's Docker
#   pnpm vm vm-ci-runner.sh remove [--purge]   stop and remove the runner; --purge also deletes its user, images, caches
#
# Design (deploy/ci-runner/README.md): the runner is NOT a pod. Docker-in-Docker needs a privileged container, which
# the Pod Security "restricted" level and tf-pod-security refuse, and a mounted host socket would be root on the node.
# Instead: a dedicated user `ci-runner` with its own ROOTLESS Docker daemon, and act_runner as a systemd service of
# that user. The user has no kubeconfig, is not in the `docker` group (so the VM's own engine, the registry and the
# containers of `pnpm infra:up` are out of reach) and its daemon is capped in memory. The registration token is
# fetched from Gitea at install time, handed to act_runner through a 0600 file and never printed or stored.
set -euo pipefail
export KUBECONFIG="${KUBECONFIG:-$HOME/.kube/config}"
REPO="${REPO:-$(git rev-parse --show-toplevel 2>/dev/null || pwd)}"
D="$REPO/deploy/ci-runner"
G="$REPO/deploy/platform/gitea"
CA="${CA:-$REPO/deploy/k8s/local-ca.crt}"
HOST=git.taxfiller.localhost
SLUG=taxfiller/tax-filler
CI_USER=ci-runner
CI_HOME="/home/$CI_USER"
CI_MEMORY_MAX="${CI_MEMORY_MAX:-5G}" # the runner's Docker (all jobs) may use this much of the VM's memory
# shellcheck disable=SC1091
. "$D/versions.env"
# shellcheck disable=SC1091 # vm_arch, by_arch
. "$REPO/scripts/lib/vm-tools.sh"
ACT_RUNNER_SHA256="$(by_arch "$ACT_RUNNER_SHA256" "$ACT_RUNNER_SHA256_ARM64")"
IMAGE="$IMAGE_NAME:$IMAGE_TAG"

die() {
  echo "vm-ci-runner: $*" >&2
  exit 1
}
say() { echo "== $*"; }
ci_uid() { id -u "$CI_USER"; }
as_ci() { sudo -u "$CI_USER" env "HOME=$CI_HOME" "XDG_RUNTIME_DIR=/run/user/$(ci_uid)" \
  "DOCKER_HOST=unix:///run/user/$(ci_uid)/docker.sock" "DBUS_SESSION_BUS_ADDRESS=unix:path=/run/user/$(ci_uid)/bus" "$@"; }
gitea_pod() { kubectl -n gitea get pod -l app=gitea -o jsonpath='{.items[0].metadata.name}'; }
ingress_ip() { kubectl -n ingress-nginx get svc ingress-nginx-controller -o jsonpath='{.spec.clusterIP}'; }

preflight() {
  [ "$(id -u)" -ne 0 ] || die "run as the normal user (sudo is called where needed)"
  [ -d /run/systemd/system ] || die "systemd is not running in this machine"
  [ -f "$CA" ] || die "$CA not found"
  [ -f "$G/admin.env" ] || die "$G/admin.env missing: run scripts/vm-k8s-gitea.sh first"
  command -v kubectl >/dev/null && kubectl -n gitea get deploy gitea >/dev/null || die "Gitea is not installed (scripts/vm-k8s-gitea.sh)"
  if [ -r /proc/sys/kernel/apparmor_restrict_unprivileged_userns ] &&
    [ "$(cat /proc/sys/kernel/apparmor_restrict_unprivileged_userns)" = 1 ]; then
    echo "WARNING: apparmor_restrict_unprivileged_userns=1: rootless Docker needs a rootlesskit AppArmor profile" \
      "(see deploy/ci-runner/README.md, 'Rootless Docker on Ubuntu 24.04')." >&2
  fi
}

# --- Gitea -----------------------------------------------------------------------------------------------------------
gitea_api() { # method path -> response body on stdout; the credentials go through stdin, not the command line
  # shellcheck disable=SC1091
  . "$G/admin.env"
  printf 'user = "%s:%s"\n' "$GITEA_ADMIN_USER" "$GITEA_ADMIN_PASSWORD" |
    curl -fsS -K - --cacert "$CA" --resolve "$HOST:443:$(ingress_ip)" -X "$1" -H 'Accept: application/json' "https://$HOST/api/v1$2"
}

enable_actions() {
  say "Gitea: Actions enabled (deploy/platform/gitea/deployment.yaml)"
  kubectl apply -k "$G" >/dev/null
  kubectl -n gitea rollout status deploy/gitea --timeout=400s
  local on
  on="$(kubectl -n gitea get deploy gitea -o jsonpath='{.spec.template.spec.containers[0].env[?(@.name=="GITEA__actions__ENABLED")].value}')"
  [ "$on" = true ] || die "GITEA__actions__ENABLED is '$on' in the cluster"
}

registration_token() { # prints the token; callers must not echo it
  local t=""
  if command -v jq >/dev/null; then t="$(gitea_api GET "/repos/$SLUG/actions/runners/registration-token" 2>/dev/null | jq -r '.token // empty' || true)"; fi
  if [ -z "$t" ]; then # older Gitea: the CLI of the pod, still limited to this repository
    t="$(kubectl -n gitea exec "$(gitea_pod)" -- gitea actions generate-runner-token --scope "$SLUG" 2>/dev/null | tail -1 || true)"
  fi
  [ -n "$t" ] || die "could not get a registration token from Gitea (is Actions on? is the version >= 1.22?)"
  printf '%s' "$t"
}

runner_ids() { # ids of this machine's runners registered for the repository (needs Gitea >= 1.24; empty otherwise)
  gitea_api GET "/repos/$SLUG/actions/runners" 2>/dev/null |
    jq -r --arg n "taxfiller-vm-$(hostname)" '(.runners // .)[]? | select(.name == $n) | .id' 2>/dev/null || true
}

# --- the runner user and its rootless Docker ---------------------------------------------------------------------------
install_packages() {
  say "packages: rootless Docker prerequisites"
  sudo apt-get update -qq
  sudo apt-get install -y --no-install-recommends uidmap dbus-user-session slirp4netns curl ca-certificates jq \
    docker-ce-rootless-extras
}

ensure_user() {
  say "user $CI_USER"
  id "$CI_USER" >/dev/null 2>&1 || sudo useradd --create-home --shell /bin/bash --comment "tax-filler CI runner" "$CI_USER"
  if id -nG "$CI_USER" | tr ' ' '\n' | grep -qx docker; then die "$CI_USER is in the docker group: remove it (gpasswd -d $CI_USER docker)"; fi
  grep -q "^$CI_USER:" /etc/subuid || die "no subuid range for $CI_USER (/etc/subuid)"
  sudo loginctl enable-linger "$CI_USER"
  sudo systemctl start "user@$(ci_uid).service"
  for _ in $(seq 1 30); do
    [ -S "/run/user/$(ci_uid)/bus" ] && return 0
    sleep 1
  done
  die "the user session of $CI_USER did not start (no /run/user/$(ci_uid)/bus)"
}

ensure_rootless_docker() {
  say "rootless Docker for $CI_USER (memory cap $CI_MEMORY_MAX)"
  local sock
  sock="/run/user/$(ci_uid)/docker.sock"
  if ! as_ci test -S "$sock"; then
    as_ci dockerd-rootless-setuptool.sh install --force
  fi
  as_ci mkdir -p "$CI_HOME/.config/systemd/user/docker.service.d"
  printf '[Service]\nMemoryHigh=%s\nMemoryMax=%s\nTasksMax=4096\n' "$CI_MEMORY_MAX" "$CI_MEMORY_MAX" |
    as_ci tee "$CI_HOME/.config/systemd/user/docker.service.d/limits.conf" >/dev/null
  as_ci systemctl --user daemon-reload
  as_ci systemctl --user enable docker.service >/dev/null 2>&1 || true
  as_ci systemctl --user restart docker.service
  for _ in $(seq 1 30); do
    as_ci docker info >/dev/null 2>&1 && return 0
    sleep 1
  done
  die "the rootless Docker of $CI_USER does not answer on $sock"
}

# --- act_runner --------------------------------------------------------------------------------------------------------
install_runner_binary() {
  say "act_runner $ACT_RUNNER_VERSION"
  if command -v act_runner >/dev/null && act_runner --version 2>/dev/null | grep -q "$ACT_RUNNER_VERSION"; then return 0; fi
  local url
  url="https://dl.gitea.com/act_runner/$ACT_RUNNER_VERSION/act_runner-$ACT_RUNNER_VERSION-linux-$(vm_arch)"
  local tmp got pub
  tmp="$(mktemp -d)"
  curl -fsSL -o "$tmp/act_runner" "$url"
  got="$(sha256sum "$tmp/act_runner" | cut -d' ' -f1)"
  if [ -n "$ACT_RUNNER_SHA256" ]; then
    [ "$got" = "$ACT_RUNNER_SHA256" ] || die "act_runner checksum $got differs from the pin in versions.env"
  else
    [ "${CI_RUNNER_REQUIRE_PIN:-0}" != 1 ] || die "ACT_RUNNER_SHA256 is not pinned in deploy/ci-runner/versions.env"
    pub="$(curl -fsSL "$url.sha256" | awk '{print $1}')"
    [ "$got" = "$pub" ] || die "act_runner checksum $got differs from the one dl.gitea.com publishes"
    echo "NOTE: pin it: ACT_RUNNER_SHA256=$got in deploy/ci-runner/versions.env"
  fi
  sudo install -m 0755 "$tmp/act_runner" /usr/local/bin/act_runner
  rm -rf "$tmp"
}

install_hosts_helper() {
  say "trust the local CA; git.taxfiller.localhost for the job containers"
  sudo install -m 0644 "$CA" /usr/local/share/ca-certificates/taxfiller-local-ca.crt
  sudo update-ca-certificates >/dev/null
  # The job containers share the rootless daemon's network, where 127.0.0.1 is not the VM's loopback: the name must
  # point at the ingress Service. WSL rewrites /etc/hosts at start, so the service re-applies it before every start.
  sudo install -d -m 0755 /usr/local/lib/taxfiller-ci /etc/taxfiller-ci
  sudo tee /usr/local/lib/taxfiller-ci/ensure-hosts >/dev/null <<'HELPER'
#!/bin/sh
ip="$(cat /etc/taxfiller-ci/ingress-ip 2>/dev/null)" || exit 0
[ -n "$ip" ] || exit 0
sed -i '/# taxfiller-ci$/d' /etc/hosts
echo "$ip git.taxfiller.localhost # taxfiller-ci" >> /etc/hosts
HELPER
  sudo chmod 0755 /usr/local/lib/taxfiller-ci/ensure-hosts
  refresh_hosts
}

refresh_hosts() {
  ingress_ip | sudo tee /etc/taxfiller-ci/ingress-ip >/dev/null
  sudo /usr/local/lib/taxfiller-ci/ensure-hosts
}

render() { # template -> stdout
  sed -e "s#@CI_UID@#$(ci_uid)#g" -e "s#@CI_HOME@#$CI_HOME#g" -e "s#@CI_USER@#$CI_USER#g" -e "s#@IMAGE@#$IMAGE#g" "$1"
}

install_config_and_unit() {
  say "configuration and systemd unit"
  sudo install -d -o "$CI_USER" -g "$CI_USER" -m 0700 "$CI_HOME/act" "$CI_HOME/act/work"
  render "$D/config.yaml.tpl" | sudo -u "$CI_USER" tee "$CI_HOME/act/config.yaml" >/dev/null
  render "$D/act-runner.service.tpl" | sudo tee /etc/systemd/system/act-runner.service >/dev/null
  sudo systemctl daemon-reload
}

build_image() {
  say "job image $IMAGE (labels ubuntu-latest, ubuntu-24.04)"
  local ctx
  ctx="$(as_ci mktemp -d)"
  sudo install -o "$CI_USER" -m 0644 "$D/Dockerfile" "$CA" "$ctx/"
  sudo -u "$CI_USER" mv "$ctx/$(basename "$CA")" "$ctx/local-ca.crt"
  as_ci docker build --pull \
    --build-arg "NODE_VERSION=$NODE_VERSION" --build-arg "TEMURIN_VERSION=$TEMURIN_VERSION" -t "$IMAGE" "$ctx"
  sudo rm -rf "$ctx"
}

register_runner() {
  if sudo -u "$CI_USER" test -s "$CI_HOME/act/.runner"; then
    echo "runner already registered ($CI_HOME/act/.runner)"
    return 0
  fi
  say "register the runner for $SLUG"
  local tmp labels
  tmp="$(as_ci mktemp "$CI_HOME/act/token.XXXXXX")" # mode 0600, owned by the runner user
  registration_token | as_ci tee "$tmp" >/dev/null
  labels="ubuntu-latest:docker://$IMAGE,ubuntu-24.04:docker://$IMAGE"
  as_ci bash -c 'cd "$HOME/act" && GITEA_RUNNER_REGISTRATION_TOKEN="$(cat "$1")" \
      act_runner register --no-interactive --config config.yaml --instance "$2" --name "$3" --labels "$4"; rc=$?; rm -f "$1"; exit $rc' \
    _ "$tmp" "https://$HOST" "taxfiller-vm-$(hostname)" "$labels"
}

start_service() {
  sudo systemctl enable act-runner.service >/dev/null 2>&1
  sudo systemctl restart act-runner.service
  sleep 3
  sudo systemctl is-active --quiet act-runner.service || die "act-runner.service did not start: journalctl -u act-runner"
}

# --- commands ----------------------------------------------------------------------------------------------------------
cmd_install() {
  preflight
  install_packages
  ensure_user
  ensure_rootless_docker
  install_runner_binary
  install_hosts_helper
  enable_actions
  install_config_and_unit
  as_ci docker image inspect "$IMAGE" >/dev/null 2>&1 || build_image
  register_runner
  start_service
  say "done: pnpm vm vm-ci-runner.sh status"
}

cmd_status() {
  local ip hosts
  echo "service:      $(systemctl is-active act-runner.service 2>&1 || true)"
  echo "docker:       $(as_ci docker info --format '{{.ServerVersion}} rootless={{.SecurityOptions}}' 2>&1 | head -1)"
  echo "image $IMAGE: $(as_ci docker image inspect "$IMAGE" --format '{{.Id}}' 2>/dev/null | cut -c1-19 || echo missing)"
  echo "registered:   $(sudo -u "$CI_USER" test -s "$CI_HOME/act/.runner" && echo yes || echo no)"
  echo "actions on:   $(kubectl -n gitea get deploy gitea -o jsonpath='{.spec.template.spec.containers[0].env[?(@.name=="GITEA__actions__ENABLED")].value}')"
  ip="$(ingress_ip)"
  hosts="$(grep 'taxfiller-ci$' /etc/hosts | cut -d' ' -f1 || true)"
  echo "hosts entry:  ${hosts:-missing} (ingress $ip)$([ "$hosts" = "$ip" ] || echo '  -> run: hosts')"
  echo "runners (Gitea >= 1.24): $(runner_ids | tr '\n' ' ')"
  echo "memory:       $(as_ci systemctl --user show docker.service -p MemoryCurrent -p MemoryMax | tr '\n' ' ')"
}

cmd_rotate() {
  preflight
  say "rotate: the old runner credentials are deleted and a fresh registration token is used"
  local id
  sudo systemctl stop act-runner.service || true
  for id in $(runner_ids); do gitea_api DELETE "/repos/$SLUG/actions/runners/$id" >/dev/null || true; done
  sudo -u "$CI_USER" rm -f "$CI_HOME/act/.runner"
  register_runner
  start_service
}

cmd_remove() {
  say "remove the runner"
  local id
  for id in $(runner_ids); do gitea_api DELETE "/repos/$SLUG/actions/runners/$id" >/dev/null || true; done
  sudo systemctl disable --now act-runner.service 2>/dev/null || true
  sudo rm -f /etc/systemd/system/act-runner.service /usr/local/bin/act_runner
  sudo rm -rf /usr/local/lib/taxfiller-ci /etc/taxfiller-ci
  sudo sed -i '/# taxfiller-ci$/d' /etc/hosts
  sudo systemctl daemon-reload
  if [ "${1:-}" = --purge ]; then
    say "purge: user $CI_USER, its images, volumes and caches"
    as_ci systemctl --user disable --now docker.service 2>/dev/null || true
    sudo loginctl disable-linger "$CI_USER" || true
    sudo systemctl stop "user@$(ci_uid).service" 2>/dev/null || true
    sudo userdel --remove "$CI_USER" || true
    sudo rm -f /usr/local/share/ca-certificates/taxfiller-local-ca.crt && sudo update-ca-certificates --fresh >/dev/null
  fi
  echo "Gitea Actions stay enabled in deploy/platform/gitea; the runner entry in Gitea (Settings > Actions > Runners) is gone or can be deleted by hand."
}

case "${1:-}" in
install) cmd_install ;;
build-image)
  preflight
  build_image
  ;;
register)
  preflight
  register_runner
  start_service
  ;;
status) cmd_status ;;
rotate) cmd_rotate ;;
hosts) refresh_hosts ;;
prune)
  as_ci docker system prune --all --force --filter until=168h
  as_ci docker builder prune --force --filter until=168h
  ;;
remove) cmd_remove "${2:-}" ;;
*)
  sed -n '2,10p' "$0"
  exit 2
  ;;
esac
