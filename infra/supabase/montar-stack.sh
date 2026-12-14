#!/usr/bin/env bash
# Monta a stack Supabase PRÓPRIA da Sabrine Nutri na VPS (/root/supabase-sabrine).
# Roda NA VPS, a partir de uma cópia deste repositório (ex.: /root/sabrine-nutri).
#
#  - Usa o docker-compose.yml oficial que já roda a stack da Val (mesmas versões de imagem,
#    nada para baixar), trocando só o nome dos containers (-val -> -sabrine).
#  - Segredos NOVOS (gerar-env.mjs): nada é compartilhado com Vouti/Val/CRM.
#  - Sobe só o que o sistema usa: db auth rest storage imgproxy functions api-gw.
#    (realtime, studio, meta e pooler ficam desligados.)
#  - Gateway só em 127.0.0.1:8003; o nginx do neuropaladar.vouti.com.br faz o proxy.
#
# Não mexe em nenhuma outra stack. Recusa rodar se a pasta de destino já existir.
set -Eeuo pipefail

MOLDE=${MOLDE:-/root/supabase-val}
DEST=${DEST:-/root/supabase-sabrine}
REPO=$(cd "$(dirname "$0")/../.." && pwd)
SERVICOS="db auth rest storage imgproxy functions api-gw"

[ -e "$DEST" ] && { echo "já existe: $DEST — nada feito"; exit 1; }
[ -f "$MOLDE/docker-compose.yml" ] || { echo "molde não encontrado: $MOLDE"; exit 1; }

mkdir -p "$DEST/volumes/db/init" "$DEST/volumes/storage" "$DEST/volumes/functions"

# compose oficial, com nomes próprios
sed 's/^\(    container_name: .*\)-val$/\1-sabrine/' "$MOLDE/docker-compose.yml" > "$DEST/docker-compose.yml"
if grep -q -- '-val$' "$DEST/docker-compose.yml"; then echo "sobrou nome -val no compose"; exit 1; fi
cp "$REPO/infra/supabase/docker-compose.limits.yml" "$REPO/infra/supabase/docker-compose.sabrine.yml" "$DEST/"

# gateway (envoy) e scripts de inicialização do banco — são ARQUIVOS (se faltar, o docker cria pasta)
cp -r "$MOLDE/volumes/api" "$DEST/volumes/"
for f in realtime webhooks roles jwt _supabase logs pooler; do
  [ -f "$MOLDE/volumes/db/$f.sql" ] || { echo "faltou $f.sql no molde"; exit 1; }
  cp "$MOLDE/volumes/db/$f.sql" "$DEST/volumes/db/"
done
: > "$DEST/volumes/db/init/data.sql"

# funções: roteador oficial + as do sistema
cp -r "$MOLDE/volumes/functions/main" "$DEST/volumes/functions/"
[ -f "$MOLDE/volumes/functions/deno.jsonc" ] && cp "$MOLDE/volumes/functions/deno.jsonc" "$DEST/volumes/functions/"
for fn in "$REPO"/supabase/functions/*/; do cp -r "$fn" "$DEST/volumes/functions/"; done

# .env com segredos novos
node "$REPO/infra/supabase/gerar-env.mjs" "$MOLDE/.env" "$DEST/.env"

cd "$DEST"
docker compose config -q
docker compose up -d $SERVICOS

echo "aguardando os serviços ficarem saudáveis..."
for i in $(seq 1 60); do
  ruins=$(docker compose ps --format '{{.Name}} {{.Health}}' $SERVICOS | awk '$2!="healthy" && $2!=""' | wc -l)
  [ "$ruins" = 0 ] && break
  sleep 5
done
docker compose ps --format 'table {{.Name}}\t{{.Status}}' $SERVICOS
echo "MONTAGEM_OK"
