#!/usr/bin/env bash
set -euo pipefail

PROJECT_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
PROJECT_ID="$(printf '%s' "$PROJECT_ROOT" | cksum | awk '{print $1}')"
ENV_ROOT="/tmp/studio-env"
PIXI_BIN="$ENV_ROOT/bin/pixi"

export PIXI_HOME="$ENV_ROOT"
export PIXI_CACHE_DIR="$ENV_ROOT/cache"
export RATTLER_CACHE_DIR="$ENV_ROOT/cache"
export PATH="$ENV_ROOT/bin:$PATH"

# 1. Self-heal Pixi binary inside /tmp if container restarted
if [ ! -x "$PIXI_BIN" ]; then
  mkdir -p "$ENV_ROOT/bin" "$ENV_ROOT/cache"
  curl -fsSL https://pixi.sh/install.sh | PIXI_HOME="$ENV_ROOT" PIXI_NO_PATH_UPDATE=1 bash
fi

# 2. Keep .pixi binaries outside workspace via symlink into /tmp
mkdir -p "$ENV_ROOT/projects/$PROJECT_ID"
if [ ! -L "$PROJECT_ROOT/.pixi" ]; then
  rm -rf "$PROJECT_ROOT/.pixi"
  ln -s "$ENV_ROOT/projects/$PROJECT_ID" "$PROJECT_ROOT/.pixi"
fi

# 3. Sync-only mode or run command inside pixi manifest environment
if [ "${1:-}" = "--sync-only" ] || [ $# -eq 0 ]; then
  exec "$PIXI_BIN" install --manifest-path "$PROJECT_ROOT/pixi.toml"
fi

exec "$PIXI_BIN" run --manifest-path "$PROJECT_ROOT/pixi.toml" "$@"
