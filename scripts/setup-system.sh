#!/usr/bin/env bash
# Declarative non-interactive Debian apt setup for AI Studio (uid=0) & CI runners (sudo).
# Preserves netbase conffiles automatically and cleans apt caches to protect 4 GiB tmpfs RAM.
set -euo pipefail

# Add project-required Debian/Ubuntu packages below when Pixi cannot supply them (e.g. ("ffmpeg" "poppler-utils")).
# Note: AI Studio runs Debian 12 while GitHub Actions ubuntu-latest runs Ubuntu 24.04 (verify any `t64`-suffixed shared library names if overriding libs).
APT_PACKAGES=()

if [ ${#APT_PACKAGES[@]} -eq 0 ]; then
  echo "setup-system: no system apt packages requested."
  exit 0
fi

SUDO=""
if [ "$(id -u)" -ne 0 ]; then
  if command -v sudo >/dev/null 2>&1; then
    SUDO="sudo"
  else
    echo "setup-system ERROR: root or sudo is required to install ${APT_PACKAGES[*]}." >&2
    exit 1
  fi
fi

run_root() {
  if [ -n "$SUDO" ]; then
    sudo env DEBIAN_FRONTEND=noninteractive "$@"
  else
    DEBIAN_FRONTEND=noninteractive "$@"
  fi
}

run_root dpkg --force-confdef --force-confold --configure -a >/dev/null 2>&1 || true
run_root apt-get update -qq
run_root apt-get install -y -qq --no-install-recommends \
  -o Dpkg::Options::="--force-confdef" \
  -o Dpkg::Options::="--force-confold" \
  "${APT_PACKAGES[@]}"
run_root apt-get clean
run_root rm -rf /var/lib/apt/lists/*
echo "setup-system: installed ${APT_PACKAGES[*]} and cleaned apt cache."
