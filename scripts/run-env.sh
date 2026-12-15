#!/usr/bin/env bash
set -euo pipefail

PROJECT_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
PROJECT_ID="$(printf '%s' "$PROJECT_ROOT" | cksum | awk '{print $1}')"
ENV_ROOT="/tmp/studio-env"
PIXI_BIN="$ENV_ROOT/bin/pixi"
TARGET_PIX_DIR="$ENV_ROOT/projects/$PROJECT_ID"

export PIXI_HOME="$ENV_ROOT"
export PIXI_CACHE_DIR="$ENV_ROOT/cache"
export RATTLER_CACHE_DIR="$ENV_ROOT/cache"
export PATH="$ENV_ROOT/bin:$PATH"

UPDATE_LOCK=0
SYNC_ONLY=0
CMD_ARGS=()
while [ $# -gt 0 ]; do
  case "$1" in
    --update-lock)
      UPDATE_LOCK=1
      shift
      ;;
    --sync-only)
      SYNC_ONLY=1
      shift
      ;;
    *)
      CMD_ARGS+=("$1")
      break
      ;;
  esac
done
if [ $# -gt 1 ]; then
  shift
  CMD_ARGS+=("$@")
fi

# 1. Self-heal Pixi binary inside /tmp if container restarted
if [ ! -x "$PIXI_BIN" ]; then
  mkdir -p "$ENV_ROOT/bin" "$ENV_ROOT/cache"
  curl -fsSL https://pixi.sh/install.sh | PIXI_HOME="$ENV_ROOT" PIXI_NO_PATH_UPDATE=1 bash
fi

# 2. Keep .pixi binaries outside workspace via symlink into /tmp (self-heal broken symlinks too)
mkdir -p "$TARGET_PIX_DIR"
CURRENT_LINK="$(readlink "$PROJECT_ROOT/.pixi" 2>/dev/null || true)"
if [ ! -L "$PROJECT_ROOT/.pixi" ] || [ "$CURRENT_LINK" != "$TARGET_PIX_DIR" ] || [ ! -d "$PROJECT_ROOT/.pixi" ]; then
  rm -rf "$PROJECT_ROOT/.pixi"
  ln -sfn "$TARGET_PIX_DIR" "$PROJECT_ROOT/.pixi"
fi

# 3. Install/sync pixi environment (--locked when pixi.lock exists unless --update-lock requested)
LOCK_FLAG=()
if [ "$UPDATE_LOCK" -eq 0 ] && [ -f "$PROJECT_ROOT/pixi.lock" ]; then
  LOCK_FLAG+=(--locked)
fi

if [ "$SYNC_ONLY" -eq 1 ] || [ "${#CMD_ARGS[@]}" -eq 0 ]; then
  "$PIXI_BIN" install --manifest-path "$PROJECT_ROOT/pixi.toml" ${LOCK_FLAG[@]+"${LOCK_FLAG[@]}"}
  rm -rf "$ENV_ROOT/cache"
  exit 0
fi

if [ ! -d "$TARGET_PIX_DIR/envs/default" ]; then
  "$PIXI_BIN" install --manifest-path "$PROJECT_ROOT/pixi.toml" ${LOCK_FLAG[@]+"${LOCK_FLAG[@]}"}
  rm -rf "$ENV_ROOT/cache"
fi

exec "$PIXI_BIN" run --manifest-path "$PROJECT_ROOT/pixi.toml" ${LOCK_FLAG[@]+"${LOCK_FLAG[@]}"} "${CMD_ARGS[@]}"
