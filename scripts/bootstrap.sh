#!/usr/bin/env bash
# Zero-local-setup bootstrapper for fresh Google AI Studio Build projects.
# Usage inside /app/applet:
#   curl -fsSL https://raw.githubusercontent.com/almazid-shisir/the-studio-ai-ops/main/scripts/bootstrap.sh | bash
set -euo pipefail

TARGET_DIR="${1:-$PWD}"
REPO_URL="${HARNESS_REPO_URL:-https://github.com/almazid-shisir/the-studio-ai-ops.git}"
TMP_HARNESS="$(mktemp -d /tmp/studio-harness.XXXXXX)"
trap 'rm -rf "$TMP_HARNESS"' EXIT

git clone --depth 1 "$REPO_URL" "$TMP_HARNESS" >/dev/null 2>&1
node "$TMP_HARNESS/scripts/init-project.mjs" "$TARGET_DIR"
