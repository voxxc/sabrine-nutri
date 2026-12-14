#!/usr/bin/env bash
# Sobe a Evolution API própria da Sabrine (/root/evolution-sabrine). Roda NA VPS, na cópia do repositório.
#  - cria o database "evolution" no supabase-db-sabrine
#  - gera .env com chave de API NOVA (opções todas aqui no script; não depende de nenhuma outra stack)
#  - grava EVOLUTION_API_URL/KEY no .env da stack supabase-sabrine e recria só o container das funções
# Não imprime segredos. Recusa rodar se /root/evolution-sabrine/.env já existir.
set -Eeuo pipefail
REPO=$(cd "$(dirname "$0")/../.." && pwd)
DEST=/root/evolution-sabrine
STACK=/root/supabase-sabrine

[ -f "$DEST/.env" ] && { echo "já existe $DEST/.env — nada feito"; exit 1; }
mkdir -p "$DEST"; chmod 700 "$DEST"
cp "$REPO/infra/evolution/docker-compose.yml" "$DEST/"

PG=$(grep ^POSTGRES_PASSWORD= "$STACK/.env" | cut -d= -f2-)
CHAVE=$(openssl rand -hex 24)

if ! docker exec supabase-db-sabrine psql -U supabase_admin -d postgres -tAc "select 1 from pg_database where datname='evolution'" </dev/null | grep -q 1; then
  docker exec supabase-db-sabrine psql -U supabase_admin -d postgres -c "create database evolution owner postgres" </dev/null >/dev/null
fi

umask 077
{
  echo "DATABASE_ENABLED=true"
  echo "DATABASE_PROVIDER=postgresql"
  echo "DATABASE_SAVE_DATA_INSTANCE=true"
  echo "DATABASE_SAVE_DATA_NEW_MESSAGE=true"
  echo "DATABASE_SAVE_MESSAGE_UPDATE=true"
  echo "DATABASE_SAVE_DATA_CHATS=true"
  echo "DATABASE_SAVE_DATA_CONTACTS=true"
  echo "CACHE_REDIS_ENABLED=false"
  echo "CACHE_LOCAL_ENABLED=true"
  echo "LOG_LEVEL=ERROR"
  echo "LOG_BAILEYS=error"
  echo "DEL_INSTANCE=false"
  echo "QRCODE_LIMIT=30"
  echo "AUTHENTICATION_EXPOSE_IN_FETCH_INSTANCES=true"
  echo "DATABASE_CONNECTION_URI=postgresql://postgres:${PG}@supabase-db-sabrine:5432/evolution?schema=public"
  echo "DATABASE_CONNECTION_CLIENT_NAME=evolution_sabrine"
  echo "SERVER_URL=http://evolution-api-sabrine:8080"
  echo "AUTHENTICATION_API_KEY=${CHAVE}"
  echo "CONFIG_SESSION_PHONE_CLIENT=Sabrine Nutri"
  echo "CONFIG_SESSION_PHONE_NAME=Chrome"
} > "$DEST/.env"

# a stack da Sabrine passa a conhecer a Evolution (só as funções usam)
sed -i '/^EVOLUTION_API_URL=/d; /^EVOLUTION_API_KEY=/d' "$STACK/.env"
printf 'EVOLUTION_API_URL=http://evolution-api-sabrine:8080\nEVOLUTION_API_KEY=%s\n' "$CHAVE" >> "$STACK/.env"
cp "$REPO/infra/supabase/docker-compose.sabrine.yml" "$STACK/"

cd "$DEST" && docker compose up -d
cd "$STACK" && docker compose up -d functions

for i in $(seq 1 40); do
  if docker exec supabase-edge-functions-sabrine sh -c 'exec 3<>/dev/tcp/evolution-api-sabrine/8080' 2>/dev/null; then break; fi
  sleep 3
done
docker ps --format '{{.Names}} {{.Status}}' | grep -E 'evolution-api-sabrine|edge-functions-sabrine'
echo "EVOLUTION_OK"
