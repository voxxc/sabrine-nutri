#!/usr/bin/env bash
# Leva o NeuroPaladar do banco do VOUTI (supabase-db) para o banco PRÓPRIO (supabase-db-sabrine).
# Roda NA VPS, depois de montar-stack.sh. Só LÊ o banco do Vouti.
#   1. aplica supabase/migrations/*.sql no banco novo (se ainda não aplicadas)
#   2. exporta do Vouti: tabelas np_*, as contas (auth.users/identities) e o bucket np-midia
#   3. importa no banco novo e copia os arquivos do storage
#   4. compara as contagens dos dois lados
# Cópia do que foi exportado fica em /root/sabrine-migracao/<data>/ (tem hash de senha: só root lê).
set -Eeuo pipefail
umask 077

REPO=$(cd "$(dirname "$0")/../.." && pwd)
VELHO=supabase-db
NOVO=supabase-db-sabrine
ST_VELHO=/root/supabase/docker/volumes/storage/stub/stub
ST_NOVO=/root/supabase-sabrine/volumes/storage/stub/stub
OUT=/root/sabrine-migracao/$(date +%F_%H%M%S)
mkdir -p "$OUT"

psql_velho() { docker exec -i "$VELHO" psql -U postgres -d postgres -v ON_ERROR_STOP=1 -tAX "$@"; }
psql_novo()  { docker exec -i "$NOVO"  psql -U postgres -d postgres -v ON_ERROR_STOP=1 -tAX "$@"; }
psql_admin() { docker exec -i "$NOVO"  psql -U supabase_admin -d postgres -v ON_ERROR_STOP=1 -tAX "$@"; }

# ---------- 1) migrations ----------
psql_admin -c "create table if not exists public._migracoes_aplicadas (nome text primary key, em timestamptz default now()); alter table public._migracoes_aplicadas enable row level security; revoke all on public._migracoes_aplicadas from anon, authenticated" </dev/null
for f in "$REPO"/supabase/migrations/*.sql; do
  nome=$(basename "$f")
  ja=$(psql_admin -c "select 1 from public._migracoes_aplicadas where nome='$nome'" </dev/null)
  [ "$ja" = 1 ] && continue
  echo "aplicando $nome"
  # supabase_admin: dono dos schemas storage/auth (policies do bucket precisam disso)
  { echo "set role postgres;"; cat "$f"; echo "reset role;"; echo "insert into public._migracoes_aplicadas(nome) values ('$nome');"; } | psql_admin >/dev/null
done

# ---------- 2) exportar do Vouti (somente leitura) ----------
docker exec "$VELHO" pg_dump -U postgres -d postgres --data-only --column-inserts --no-owner -t 'public.np_*' </dev/null > "$OUT/dados-np.sql"
psql_velho -c "select coalesce(json_agg(u),'[]') from auth.users u where u.id in (select user_id from public.np_perfis)" </dev/null > "$OUT/auth-usuarios.json"
psql_velho -c "select coalesce(json_agg(i),'[]') from auth.identities i where i.user_id in (select user_id from public.np_perfis)" </dev/null > "$OUT/auth-identidades.json"
psql_velho -c "select coalesce(json_agg(o),'[]') from storage.objects o where o.bucket_id='np-midia'" </dev/null > "$OUT/storage-objetos.json"
(cd "$OUT" && sha256sum * > SHA256SUMS)
echo "exportado em $OUT"

# ---------- 3) importar ----------
docker cp "$OUT/." "$NOVO:/tmp/np/"
docker exec -i "$NOVO" sh -c 'psql -U supabase_admin -d postgres -v ON_ERROR_STOP=1 -q \
  -v usuarios="$(cat /tmp/np/auth-usuarios.json)" \
  -v identidades="$(cat /tmp/np/auth-identidades.json)" \
  -v objetos="$(cat /tmp/np/storage-objetos.json)" \
  -f /dev/stdin' <<'SQL'
begin;
-- só colunas comuns (sem as geradas, ex.: confirmed_at, identities.email, objects.path_tokens)
select string_agg(quote_ident(column_name), ',' order by ordinal_position) as c_users from information_schema.columns where table_schema='auth' and table_name='users' and is_generated='NEVER' \gset
select string_agg(quote_ident(column_name), ',' order by ordinal_position) as c_ident from information_schema.columns where table_schema='auth' and table_name='identities' and is_generated='NEVER' \gset
select string_agg(quote_ident(column_name), ',' order by ordinal_position) as c_obj from information_schema.columns where table_schema='storage' and table_name='objects' and is_generated='NEVER' \gset
insert into auth.users (:c_users) select :c_users from json_populate_recordset(null::auth.users, :'usuarios') on conflict (id) do nothing;
insert into auth.identities (:c_ident) select :c_ident from json_populate_recordset(null::auth.identities, :'identidades') on conflict do nothing;
set local session_replication_role = replica;
-- as migrations semeiam categorias/objetivos/exemplos; os dados oficiais vêm do Vouti
do $$ begin execute (select 'truncate table '||string_agg('public.'||quote_ident(tablename), ', ')||' cascade'
  from pg_tables where schemaname='public' and tablename like 'np\_%'); end $$;
\i /tmp/np/dados-np.sql
set local session_replication_role = origin;
insert into storage.objects (:c_obj) select :c_obj from json_populate_recordset(null::storage.objects, :'objetos') on conflict do nothing;
commit;
SQL
docker exec "$NOVO" rm -rf /tmp/np

mkdir -p "$ST_NOVO"
rm -rf "$ST_NOVO/np-midia.novo"
cp -a "$ST_VELHO/np-midia" "$ST_NOVO/np-midia.novo"
rm -rf "$ST_NOVO/np-midia"; mv "$ST_NOVO/np-midia.novo" "$ST_NOVO/np-midia"

# ---------- 4) conferência ----------
CONTA="select string_agg(t||'='||n, ' ' order by t) from (
  select 'auth.users' t, (select count(*) from auth.users where id in (select user_id from public.np_perfis)) n
  union all select 'storage', (select count(*) from storage.objects where bucket_id='np-midia')
  $(for t in $(psql_velho -c "select tablename from pg_tables where schemaname='public' and tablename like 'np\_%' order by 1" </dev/null); do
      echo "union all select '$t', (select count(*) from public.$t)"; done)
) x"
A=$(psql_velho -c "$CONTA" </dev/null)
B=$(psql_admin -c "$CONTA" </dev/null)
echo "vouti:   $A"
echo "sabrine: $B"
arq_a=$(find "$ST_VELHO/np-midia" -type f | wc -l); arq_b=$(find "$ST_NOVO/np-midia" -type f | wc -l)
echo "arquivos: vouti=$arq_a sabrine=$arq_b"
[ "$A" = "$B" ] && [ "$arq_a" = "$arq_b" ] && echo "MIGRACAO_OK" || { echo "DIFERENCA — conferir"; exit 1; }
