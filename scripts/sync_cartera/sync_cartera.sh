#!/usr/bin/env bash
# Sincroniza automáticamente el Excel más reciente de una carpeta hacia SlackC (SO1 o SO2)
# Ejemplo en crontab (todos los días a las 08:05 y 14:05):
#   5 8,14 * * * /ruta/sync_cartera.sh SO2 /ruta/carpeta_excels http://192.168.20.181:3000

set -euo pipefail

CARTERA="${1:-AUTO}"
CARPETA="${2:-.}"
SERVIDOR_URL="${3:-http://192.168.20.181:3000}"
API_KEY="${CARTERA_SYNC_KEY:-SlacIA_Cartera_Sync_2026}"

ULTIMO_EXCEL="$(ls -t "$CARPETA"/*.xlsx 2>/dev/null | head -n 1 || true)"

if [[ -z "$ULTIMO_EXCEL" ]]; then
  echo "No se encontró ningún archivo .xlsx en: $CARPETA"
  exit 1
fi

echo "Sincronizando '$ULTIMO_EXCEL' ($CARTERA) -> $SERVIDOR_URL/api/cartera/upload"
curl -sS -X POST "$SERVIDOR_URL/api/cartera/upload" \
  -H "x-cartera-key: $API_KEY" \
  -F "cartera=$CARTERA" \
  -F "servidor=$(hostname)" \
  -F "file=@$ULTIMO_EXCEL"
echo ""

