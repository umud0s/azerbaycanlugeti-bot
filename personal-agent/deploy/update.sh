#!/usr/bin/env bash
# Branşda dəyişiklik varsa çəkir və yenidən qurur. Quruluş uğursuz olarsa köhnə versiya işləməyə davam edir.
# Bütün məntiq funksiyanın içindədir: bash faylı əvvəlcə tam oxuyur, ona görə `git reset` bu faylın özünü
# dəyişdirsə belə icra yarımçıq oxunmur.
set -euo pipefail
DIR="${DIR:-/opt/personal-agent}"
BRANCH="${BRANCH:-ccr-218e9ea7-z5pmr1}"

# Domen siyahısı depoda saxlanılır: dəyişsə, kod dəyişməsə belə Caddy yenilənir.
apply_site() {
  local rc=0
  bash "$DIR/personal-agent/deploy/apply-site.sh" "$DIR/personal-agent/.env" "$DIR/personal-agent/deploy/site-address" || rc=$?
  if [ "$rc" -eq 0 ]; then
    echo "Domen yeniləndi."
    (cd "$DIR/personal-agent" && docker compose up -d caddy)
  fi
}

main() {
  exec 9>/var/lock/personal-agent-update.lock
  flock -n 9 || return 0

  git -C "$DIR" fetch --quiet origin "$BRANCH"
  local local_sha remote_sha
  local_sha=$(git -C "$DIR" rev-parse HEAD)
  remote_sha=$(git -C "$DIR" rev-parse "origin/$BRANCH")
  if [ "$local_sha" = "$remote_sha" ]; then apply_site; return 0; fi

  echo "Yeniləmə: $local_sha -> $remote_sha"
  git -C "$DIR" reset --hard "origin/$BRANCH"
  cd "$DIR/personal-agent"
  if docker compose build; then
    apply_site
    docker compose up -d
    docker image prune -f >/dev/null 2>&1 || true
    echo "Yeniləmə tamamlandı."
  else
    echo "Quruluş uğursuz oldu, köhnə versiya saxlanıldı." >&2
    git -C "$DIR" reset --hard "$local_sha"
    return 1
  fi
}

main "$@"
exit $?
