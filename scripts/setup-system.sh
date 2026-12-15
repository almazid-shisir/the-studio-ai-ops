#!/usr/bin/env bash
# Declarative non-interactive Debian apt setup using AI Studio container root access (uid=0).
# Preserves netbase conffiles automatically and cleans apt caches to protect 4 GiB tmpfs RAM.
set -euo pipefail

# Add project-required Debian packages below when Pixi cannot supply them (e.g. ("ffmpeg" "poppler-utils")).
APT_PACKAGES=()

if [ ${#APT_PACKAGES[@]} -eq 0 ]; then
  echo "setup-system: no system apt packages requested."
  exit 0
fi

export DEBIAN_FRONTEND=noninteractive
dpkg --force-confdef --force-confold --configure -a >/dev/null 2>&1 || true
apt-get update -qq
apt-get install -y -qq \
  -o Dpkg::Options::="--force-confdef" \
  -o Dpkg::Options::="--force-confold" \
  "${APT_PACKAGES[@]}"
apt-get clean
rm -rf /var/lib/apt/lists/*
echo "setup-system: installed ${APT_PACKAGES[*]} and cleaned apt cache."
