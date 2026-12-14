#!/usr/bin/env bash
# Publica as funções de supabase/functions/ na stack da Sabrine e reinicia só o container das funções.
# Roda NA VPS, na cópia do repositório (/root/sabrine-nutri).
set -Eeuo pipefail
REPO=$(cd "$(dirname "$0")/../.." && pwd)
DEST=/root/supabase-sabrine/volumes/functions
for fn in "$REPO"/supabase/functions/*/; do
  nome=$(basename "$fn")
  rm -rf "$DEST/$nome.novo"; cp -r "$fn" "$DEST/$nome.novo"
  rm -rf "$DEST/$nome"; mv "$DEST/$nome.novo" "$DEST/$nome"
done
cd /root/supabase-sabrine && docker compose restart functions >/dev/null
for i in $(seq 1 30); do
  [ "$(docker inspect -f '{{.State.Health.Status}}' supabase-edge-functions-sabrine)" = healthy ] && break; sleep 2
done
ls "$DEST"; echo "FUNCOES_OK"
