#!/usr/bin/env bash
# Şəxsi Agent: serverdə bir dəfəlik quraşdırma. root kimi işlədin.
# İstifadə:  curl -fsSL <raw-url>/bootstrap.sh | bash      (parol soruşulacaq)
#            OWNER_PASSWORD='...' NONINTERACTIVE=1 bash bootstrap.sh
set -euo pipefail

REPO_URL="${REPO_URL:-https://github.com/umud0s/azerbaycanlugeti-bot.git}"
BRANCH="${BRANCH:-ccr-218e9ea7-z5pmr1}"
DIR="${DIR:-/opt/personal-agent}"
APP="$DIR/personal-agent"

# 1) Parolu əvvəl yoxla: sistemə toxunmazdan öncə.
#    Hazır heş verilibsə (OWNER_PASSWORD_HASH), parol soruşulmur. Nəzarətsiz quraşdırma üçündür.
PASSWORD="${OWNER_PASSWORD-}"
HASH="${OWNER_PASSWORD_HASH-}"
if [ -n "$HASH" ]; then
  if ! [[ "$HASH" =~ ^scrypt:[0-9a-f]{32}:[0-9a-f]{128}$ ]]; then
    echo "OWNER_PASSWORD_HASH formatı düzgün deyil (parol xətası)." >&2
    exit 2
  fi
else
  if [ -z "$PASSWORD" ] && [ "${NONINTERACTIVE:-0}" != "1" ] && [ -r /dev/tty ]; then
    read -rsp "Tətbiq üçün yeni parol (ən azı 10 simvol): " PASSWORD < /dev/tty; echo
    read -rsp "Parolu təkrar yazın: " AGAIN < /dev/tty; echo
    [ "$PASSWORD" = "$AGAIN" ] || { echo "Parollar uyğun gəlmir." >&2; exit 2; }
  fi
  if [ "${#PASSWORD}" -lt 10 ]; then
    echo "Parol boş və ya 10 simvoldan qısadır. Quraşdırma dayandırıldı." >&2
    exit 2
  fi
fi
[ "${DRY_RUN:-0}" = "1" ] && { echo "Yoxlama keçdi (DRY_RUN)."; exit 0; }

[ "$(id -u)" -eq 0 ] || { echo "root kimi işlədin." >&2; exit 1; }

# 2) 80 və 443 portlarını başqa xidmət tutursa, toxunmadan dayan.
busy=""
for p in 80 443; do
  if ss -ltn "( sport = :$p )" 2>/dev/null | tail -n +2 | grep -q .; then
    if ! docker ps --format '{{.Names}} {{.Ports}}' 2>/dev/null | grep -q "personal-agent.*:$p->"; then busy="$busy $p"; fi
  fi
done
if [ -n "$busy" ]; then
  echo "Port(lar)$busy artıq başqa xidmət tərəfindən istifadə olunur. Mövcud xidmətə toxunmamaq üçün dayandım." >&2
  echo "Hansı proses tutub: ss -ltnp | grep -E ':(80|443) '" >&2
  exit 3
fi

# 3) Lazım olan proqramlar.
export DEBIAN_FRONTEND=noninteractive
apt-get update -y
apt-get install -y git curl ca-certificates openssl python3
if ! command -v docker >/dev/null 2>&1; then apt-get install -y docker.io; fi
if ! docker compose version >/dev/null 2>&1; then apt-get install -y docker-compose-v2; fi
systemctl enable --now docker

# 4) Yaddaş az olarsa və swap yoxdursa, 1 GB swap (build zamanı yaddaş qurtarmasın deyə).
mem_mb=$(awk '/MemTotal/ {print int($2/1024)}' /proc/meminfo)
if [ "$mem_mb" -lt 1500 ] && [ "$(swapon --show --noheadings | wc -l)" -eq 0 ]; then
  fallocate -l 1G /swapfile && chmod 600 /swapfile && mkswap /swapfile && swapon /swapfile
  grep -q '^/swapfile' /etc/fstab || echo '/swapfile none swap sw 0 0' >> /etc/fstab
fi

# 5) Kod.
if [ -d "$DIR/.git" ]; then
  git -C "$DIR" fetch origin "$BRANCH" && git -C "$DIR" reset --hard "origin/$BRANCH"
else
  git clone --branch "$BRANCH" --single-branch "$REPO_URL" "$DIR"
fi
cd "$APP"

# 6) Ayarlar (.env yalnız bir dəfə yaradılır; mövcud olanı pozmuruq).
if [ ! -f .env ]; then
  ip=$(curl -fsS https://api.ipify.org || hostname -I | awk '{print $1}')
  SITE_ADDRESS="${SITE_ADDRESS:-$(echo "$ip" | tr . -).sslip.io}"
  hash="$HASH"
  [ -n "$hash" ] || hash=$(python3 "$APP/deploy/hash_password.py" <<<"$PASSWORD")
  umask 077
  {
    echo "SITE_ADDRESS=$SITE_ADDRESS"
    echo "SESSION_SECRET=$(openssl rand -hex 32)"
    echo "OWNER_PASSWORD_HASH=$hash"
  } > .env
fi
mkdir -p data
chown 1000:1000 data

# 7) İşə sal.
docker compose up -d --build

# 8) Avtomatik yenilənmə: hər 5 dəqiqədən bir branşı yoxlayır.
cat > /etc/systemd/system/personal-agent-update.service <<UNIT
[Unit]
Description=Şəxsi Agent yenilənməsi
[Service]
Type=oneshot
Environment=DIR=$DIR BRANCH=$BRANCH
ExecStart=/bin/bash $APP/deploy/update.sh
UNIT
cat > /etc/systemd/system/personal-agent-update.timer <<'UNIT'
[Unit]
Description=Şəxsi Agent yenilənmə yoxlaması
[Timer]
OnBootSec=2min
OnUnitActiveSec=5min
[Install]
WantedBy=timers.target
UNIT
systemctl daemon-reload
systemctl enable --now personal-agent-update.timer

set -a; . ./.env; set +a
echo
echo "Hazırdır. Tətbiq: https://$SITE_ADDRESS"
echo "İlk açılışda sertifikat bir-iki dəqiqəyə hazır olur."
