#!/usr/bin/env bash
# Скачивает шрифты DejaVu Sans (свободная лицензия, поддержка кириллицы)
# для генерации PDF-документов на стороне worker'а.
#
# Запуск: bash infra/fonts/download.sh

set -euo pipefail

cd "$(dirname "$0")"

BASE_URL="https://github.com/dejavu-fonts/dejavu-fonts/raw/version_2_37/ttf"

if [ ! -f DejaVuSans.ttf ]; then
  echo "→ DejaVuSans.ttf"
  curl -fsSL -o DejaVuSans.ttf "$BASE_URL/DejaVuSans.ttf"
fi

if [ ! -f DejaVuSans-Bold.ttf ]; then
  echo "→ DejaVuSans-Bold.ttf"
  curl -fsSL -o DejaVuSans-Bold.ttf "$BASE_URL/DejaVuSans-Bold.ttf"
fi

echo "Готово. Шрифты в $(pwd)"
