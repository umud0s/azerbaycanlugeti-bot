#!/usr/bin/env bash
# deploy/site-address faylındakı domen(lər)i .env-dəki SITE_ADDRESS-ə köçürür.
# Çıxış kodu: 0 = dəyişdi (Caddy yenidən başlamalıdır), 1 = dəyişiklik yoxdur, 2 = fayl səhvdir.
set -euo pipefail
ENV_FILE="${1:?env faylı}"
SITE_FILE="${2:?site-address faylı}"
[ -f "$SITE_FILE" ] || exit 1
want=$(grep -v '^[[:space:]]*#' "$SITE_FILE" | tr -s ' \t\r\n,' ' ' | sed 's/^ //; s/ $//' || true)
[ -n "$want" ] || exit 1
for h in $want; do
  # yalnız domen adı: hərf, rəqəm, nöqtə, tire. Başqa heç nə .env-ə düşməməlidir.
  if ! [[ "$h" =~ ^[A-Za-z0-9]([A-Za-z0-9.-]*[A-Za-z0-9])?$ ]]; then echo "Domen düzgün deyil: $h" >&2; exit 2; fi
done
value=$(echo "$want" | sed 's/ /, /g')
current=$( (grep '^SITE_ADDRESS=' "$ENV_FILE" || true) | head -1 | cut -d= -f2- | tr -d '"')
[ "$current" = "$value" ] && exit 1
tmp=$(mktemp)
(grep -v '^SITE_ADDRESS=' "$ENV_FILE" || true) > "$tmp"
echo "SITE_ADDRESS=\"$value\"" >> "$tmp"
cat "$tmp" > "$ENV_FILE"
rm -f "$tmp"
