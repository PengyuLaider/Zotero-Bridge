#!/usr/bin/env bash
set -euo pipefail

DIR="${ZB_WEBDAV_DIR:-$HOME/Zotero-Bridge-WebDAV}"
USER_NAME="${ZB_WEBDAV_USER:-zotero}"
PORT="${ZB_WEBDAV_PORT:-8765}"
HOST="${ZB_WEBDAV_HOST:-127.0.0.1}"

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
exec python3 "$SCRIPT_DIR/webdav_host.py" \
  --host "$HOST" \
  --port "$PORT" \
  --dir "$DIR" \
  --user "$USER_NAME" "$@"
