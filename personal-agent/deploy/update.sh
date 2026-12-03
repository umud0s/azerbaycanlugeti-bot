#!/usr/bin/env bash
# Branşda dəyişiklik varsa çəkir və yenidən qurur. Quruluş uğursuz olarsa köhnə versiya işləməyə davam edir.
set -euo pipefail
DIR="${DIR:-/opt/personal-agent}"
BRANCH="${BRANCH:-ccr-218e9ea7-z5pmr1}"
exec 9>/var/lock/personal-agent-update.lock
flock -n 9 || exit 0

git -C "$DIR" fetch --quiet origin "$BRANCH"
local_sha=$(git -C "$DIR" rev-parse HEAD)
remote_sha=$(git -C "$DIR" rev-parse "origin/$BRANCH")
[ "$local_sha" = "$remote_sha" ] && exit 0

echo "Yeniləmə: $local_sha -> $remote_sha"
git -C "$DIR" reset --hard "origin/$BRANCH"
cd "$DIR/personal-agent"
if docker compose build; then
  docker compose up -d
  docker image prune -f >/dev/null 2>&1 || true
  echo "Yeniləmə tamamlandı."
else
  echo "Quruluş uğursuz oldu, köhnə versiya saxlanıldı." >&2
  git -C "$DIR" reset --hard "$local_sha"
  exit 1
fi
