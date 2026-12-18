#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
CACHE_DIR="${XDG_CACHE_HOME:-$HOME/.cache}/discord-orb-completer"
NODE_DIR="$CACHE_DIR/tools/node"

node_ok() {
    [ -x "$1" ] || return 1
    "$1" -e 'process.exit(Number(process.versions.node.split(".")[0]) >= 22 ? 0 : 1)' >/dev/null 2>&1
}

NODE_BIN="$(command -v node || true)"
if [ -z "$NODE_BIN" ] || ! node_ok "$NODE_BIN"; then
    if ! node_ok "$NODE_DIR/bin/node"; then
        echo "[orb-completer] Node.js 22+ не найден, скачиваю portable Node.js..."
        case "$(uname -s)" in
            Linux) node_os="linux" ;;
            Darwin) node_os="darwin" ;;
            *) echo "[orb-completer] Ошибка: неподдерживаемая ОС $(uname -s)" >&2; exit 1 ;;
        esac
        case "$(uname -m)" in
            x86_64|amd64) node_arch="x64" ;;
            arm64|aarch64) node_arch="arm64" ;;
            *) echo "[orb-completer] Ошибка: неподдерживаемая архитектура $(uname -m)" >&2; exit 1 ;;
        esac

        index_json="$(curl -fsSL https://nodejs.org/dist/index.json)"
        node_ver="$(printf '%s' "$index_json" | tr '}' '\n' | awk -F'"' '/"lts":"[A-Za-z]/ { for (i = 1; i <= NF; i++) if ($i == "version" && v == "") v = $(i + 2) } END { if (v != "") print v }')"
        if [ -z "$node_ver" ]; then
            echo "[orb-completer] Ошибка: не удалось определить версию Node.js LTS" >&2
            exit 1
        fi

        archive="$CACHE_DIR/downloads/node-$node_ver-$node_os-$node_arch.tar.gz"
        mkdir -p "$(dirname "$archive")" "$NODE_DIR"
        curl -fsSL "https://nodejs.org/dist/$node_ver/node-$node_ver-$node_os-$node_arch.tar.gz" -o "$archive"
        tar -xzf "$archive" -C "$NODE_DIR" --strip-components=1
        rm -f "$archive"
    fi
    NODE_BIN="$NODE_DIR/bin/node"
    export PATH="$NODE_DIR/bin:$PATH"
fi

exec "$NODE_BIN" "$SCRIPT_DIR/setup.mjs" "$@"
