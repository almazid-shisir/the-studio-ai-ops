#!/usr/bin/env bash
# Zero-local-setup bootstrapper for fresh Google AI Studio Build projects.
# Usage inside AI Studio container workspace:
#   curl -fsSL https://raw.githubusercontent.com/almazid-shisir/the-studio-ai-ops/main/scripts/bootstrap.sh | bash
set -euo pipefail

TARGET_DIR="$PWD"
EXTRA_ARGS=()
if [ $# -gt 0 ] && [[ "$1" != -* ]]; then
  TARGET_DIR="$1"
  shift
fi
if [ $# -gt 0 ]; then
  EXTRA_ARGS=("$@")
fi

REPO_URL="${HARNESS_REPO_URL:-https://github.com/almazid-shisir/the-studio-ai-ops.git}"
HARNESS_REF="${HARNESS_REF:-main}"

for cmd in git node; do
  if ! command -v "$cmd" >/dev/null 2>&1; then
    echo "bootstrap ERROR: required command '$cmd' not found in PATH." >&2
    exit 1
  fi
done

TMP_HARNESS="$(mktemp -d /tmp/studio-harness.XXXXXX)"
trap 'rm -rf "$TMP_HARNESS"' EXIT

if git clone --quiet --depth 1 --branch "$HARNESS_REF" "$REPO_URL" "$TMP_HARNESS" 2>/dev/null; then
  :
else
  # Support pinning by immutable commit SHA if HARNESS_REF is not a branch/tag
  rm -rf "$TMP_HARNESS"
  mkdir -p "$TMP_HARNESS"
  git clone --quiet "$REPO_URL" "$TMP_HARNESS"
  git -C "$TMP_HARNESS" checkout --quiet "$HARNESS_REF"
fi

node "$TMP_HARNESS/scripts/init-project.mjs" "$TARGET_DIR" ${EXTRA_ARGS[@]+"${EXTRA_ARGS[@]}"}
