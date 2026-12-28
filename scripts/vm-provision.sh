#!/usr/bin/env bash
# Installs what tax-filler needs on its Linux host: Docker Engine with Compose, JDK 21, Python, Tesseract and small
# tools (shellcheck, shfmt). For an Ubuntu 24.04 machine on Intel, AMD or ARM (Lima or OrbStack on a Mac, WSL, or Ubuntu itself).
# `pnpm vm:create` runs it for a new Mac VM. Idempotent: safe to run again, it keeps an engine that is already there.
# Run (any OS):  pnpm vm vm-provision.sh      k3s comes later, with pnpm k8s:up. Check: pnpm vm vm-check.sh
set -euo pipefail

log() { printf '\n== %s\n' "$*"; }
# this script arrives on stdin: apt must not read it
apt_get() { sudo env DEBIAN_FRONTEND=noninteractive apt-get -o DPkg::Lock::Timeout=300 -y -qq "$@" </dev/null; }

# shellcheck disable=SC1091
. /etc/os-release
if [ "$ID" != ubuntu ]; then
  echo "this script is for Ubuntu, this machine is ${PRETTY_NAME:-$ID}" >&2
  exit 1
fi
if [ ! -d /run/systemd/system ]; then
  echo "systemd is not running; on Windows set [boot] systemd=true in /etc/wsl.conf and restart the VM" >&2
  exit 1
fi
# a new cloud image may still be setting itself up
if command -v cloud-init >/dev/null 2>&1; then sudo cloud-init status --wait >/dev/null 2>&1 || true; fi

log "packages"
apt_get update
apt_get install ca-certificates curl git jq rsync unzip openssl file python3 python3-venv \
  openjdk-21-jdk-headless tesseract-ocr tesseract-ocr-eng tesseract-ocr-bul tesseract-ocr-osd \
  shellcheck shfmt

log "Docker Engine"
if command -v docker >/dev/null 2>&1 && docker compose version >/dev/null 2>&1; then
  docker --version
else
  # https://docs.docker.com/engine/install/ubuntu/
  sudo install -d -m 0755 /etc/apt/keyrings
  sudo curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
  sudo chmod a+r /etc/apt/keyrings/docker.asc
  echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/ubuntu $VERSION_CODENAME stable" |
    sudo tee /etc/apt/sources.list.d/docker.list >/dev/null
  apt_get update
  apt_get install docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
fi
sudo systemctl enable --now docker >/dev/null 2>&1
sudo usermod -aG docker "$(id -un)"

log "limits"
# many containers and pods watch files; the defaults (128 instances) run out with every service up
sudo tee /etc/sysctl.d/60-taxfiller.conf >/dev/null <<'CONF'
fs.inotify.max_user_instances = 1024
fs.inotify.max_user_watches = 524288
CONF
sudo sysctl -q --system >/dev/null 2>&1 || true

log "done"
echo "$(uname -m), Docker $(sudo docker version --format '{{.Server.Version}}')"
id -nG | grep -qw docker || echo "docker without sudo works after the next login (pnpm vm:create restarts the machine)"
