#!/usr/bin/env bash
# Lanza Phantom Workspace: el paquete de apps/desktop/dist si existe; si no, el build local con el Electron
# del repo. Acepta una carpeta: `launch.sh ~/proyecto`. Si la app ya está abierta, la enfoca y abre la carpeta.
set -euo pipefail
ROOT="$(dirname "$(dirname "$(readlink -f "$0")")")"
ARCH="$(uname -m | sed 's/x86_64/x64/; s/aarch64/arm64/')"
APP="$ROOT/dist/Phantom Workspace-linux-$ARCH/phantom-desktop"
if [[ -x "$APP" ]]; then
  exec "$APP" "$@"
fi
REPO="$(dirname "$(dirname "$ROOT")")"
if [[ ! -f "$ROOT/out/main/index.js" ]]; then
  echo "Falta el build: ejecuta 'npm run build -w phantom-desktop' o 'npm run package -w phantom-desktop'." >&2
  exit 1
fi
exec "$REPO/node_modules/.bin/electron" "$ROOT" "$@"
