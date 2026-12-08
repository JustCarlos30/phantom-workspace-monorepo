#!/usr/bin/env bash
# Instala el host de Phantom Workspace como servicio de usuario de systemd. No lo corre ningún script del repo.
#   packaging/install-host-service.sh <checkout-del-host> [--print] [--enable]
#     --print    enseña la unidad y no escribe nada
#     --enable   además la arranca al iniciar sesión (systemctl --user enable)
#   packaging/install-host-service.sh --remove
set -euo pipefail
HERE="$(dirname "$(readlink -f "$0")")"
UNIT="phantom-workspace-host.service"
UNITS="${XDG_CONFIG_HOME:-$HOME/.config}/systemd/user"
if [[ "${1:-}" == "--remove" ]]; then
  systemctl --user disable --now "$UNIT" 2>/dev/null || true
  rm -f "${UNITS:?}/${UNIT:?}"
  systemctl --user daemon-reload
  echo "Quitada: $UNITS/$UNIT"
  exit 0
fi
HOST_ROOT="${1:-}"
if [[ -z "$HOST_ROOT" || ! -f "$HOST_ROOT/host/server.mjs" ]]; then
  echo "Uso: $0 <checkout-del-host> [--print] [--enable]  (debe contener host/server.mjs)" >&2
  exit 1
fi
shift
HOST_ROOT="$(readlink -f "$HOST_ROOT")"
NODE="$(command -v node)"
# systemd interpreta %, comillas y espacios: una ruta con ellos daría una unidad distinta de la pedida.
case "$HOST_ROOT$NODE$PATH" in
  *$'\n'*|*%*|*\"*|*\\*) echo "Las rutas (host, node y PATH) no pueden llevar saltos de línea, '%', comillas ni '\\'." >&2; exit 1;;
esac
case "$HOST_ROOT$NODE" in
  *" "*) echo "La ruta del host y la de node no pueden llevar espacios." >&2; exit 1;;
esac
escape() { printf '%s' "$1" | sed 's/[&|]/\\&/g'; }
RENDERED="$(sed -e "s|@HOST_ROOT@|$(escape "$HOST_ROOT")|g" -e "s|@NODE@|$(escape "$NODE")|g" -e "s|@PATH@|$(escape "$PATH")|g" "$HERE/systemd/$UNIT.in")"
PRINT=0; ENABLE=0
for arg in "$@"; do
  case "$arg" in
    --print) PRINT=1;;
    --enable) ENABLE=1;;
    *) echo "Opción desconocida: $arg" >&2; exit 1;;
  esac
done
if [[ $PRINT == 1 ]]; then printf '%s\n' "$RENDERED"; exit 0; fi
if systemctl --user is-active --quiet "$UNIT"; then
  echo "Ya hay un host en marcha con ese nombre de unidad (quizá transitoria): el archivo se instala y se usará la próxima vez que arranque." >&2
fi
mkdir -p "$UNITS"
printf '%s\n' "$RENDERED" > "$UNITS/$UNIT"
systemctl --user daemon-reload
if [[ $ENABLE == 1 ]]; then systemctl --user enable "$UNIT"; fi
echo "Instalada: $UNITS/$UNIT"
echo "Arranque: systemctl --user start $UNIT   (o el botón «Iniciar host» de la app)"
