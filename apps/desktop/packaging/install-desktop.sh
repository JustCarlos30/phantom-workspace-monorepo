#!/usr/bin/env bash
# Instala la entrada de escritorio del paquete generado, para el usuario actual. No lo corre ningún script del
# repo: lo ejecuta quien quiera ver Phantom Workspace en su lanzador.
#   packaging/install-desktop.sh            instala
#   packaging/install-desktop.sh --remove   la quita
set -euo pipefail
ROOT="$(dirname "$(dirname "$(readlink -f "$0")")")"
ARCH="$(uname -m | sed 's/x86_64/x64/; s/aarch64/arm64/')"
PACKAGE="$ROOT/dist/Phantom Workspace-linux-$ARCH"
APPLICATIONS="${XDG_DATA_HOME:-$HOME/.local/share}/applications"
ENTRY="phantom-desktop.desktop"
if [[ "${1:-}" == "--remove" ]]; then
  rm -f "${APPLICATIONS:?}/${ENTRY:?}"
  echo "Quitada: $APPLICATIONS/$ENTRY"
  exit 0
fi
if [[ ! -f "$PACKAGE/$ENTRY" ]]; then
  echo "No hay paquete en $PACKAGE: ejecuta 'npm run package -w phantom-desktop'." >&2
  exit 1
fi
install -Dm644 "$PACKAGE/$ENTRY" "$APPLICATIONS/$ENTRY"
if command -v update-desktop-database >/dev/null; then update-desktop-database "$APPLICATIONS" || true; fi
echo "Instalada: $APPLICATIONS/$ENTRY"
