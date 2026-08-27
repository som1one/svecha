#!/usr/bin/env bash
# Выкладка «Свечи» на хостинг. Запускать на сервере из копии репозитория:
#
#   cd /srv/svecha && git pull && deploy/deploy.sh
#
# Скрипт кладёт в корень сайта только то, что нужно браузеру: документация,
# archive/, db/ и vendor/ остаются в репозитории и наружу не уходят.
set -euo pipefail

DOMAIN=svechabrest.ariettaweb.ru
ROOT=/var/www/$DOMAIN
SRC=$(cd "$(dirname "$0")/.." && pwd)

# Файлы страницы. Список явный: случайно попавший в репозиторий файл
# не уедет на хостинг сам по себе.
FILES=(
  index.html admin.html
  styles.css admin.css
  main.js booking.js cms.js config.js content-map.js store.js admin.js
  content.json robots.txt sitemap.xml
)

mkdir -p "$ROOT"

for f in "${FILES[@]}"; do
  # config.js и content.json на хостинге живут своей жизнью: в первом
  # боевые ключи Supabase, во втором — правки владельца из панели.
  # Уже лежащие на сервере не трогаем, иначе выкладка стёрла бы и то и другое.
  if [ -e "$ROOT/$f" ] && { [ "$f" = config.js ] || [ "$f" = content.json ]; }; then
    echo "оставлено как есть: $f"
    continue
  fi
  install -m 0644 "$SRC/$f" "$ROOT/$f"
done

rsync -a --delete "$SRC/assets/" "$ROOT/assets/"
# Паспорта генерации картинок и заметки к папкам нужны только в репозитории.
find "$ROOT/assets" \( -name '*.json' -o -name '*.md' \) -delete

chown -R www-data:www-data "$ROOT"
find "$ROOT" -type d -exec chmod 755 {} +

nginx -t && systemctl reload nginx
echo "выложено: https://$DOMAIN/"
