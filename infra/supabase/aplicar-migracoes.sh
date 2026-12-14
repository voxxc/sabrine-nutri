#!/usr/bin/env bash
# Aplica no banco da Sabrine (supabase-db-sabrine) as migrations de supabase/migrations/ que ainda
# não rodaram (controle em public._migracoes_aplicadas). Roda NA VPS, numa cópia do repositório.
# Cada arquivo roda numa transação só: se der erro, nada dele fica aplicado.
set -Eeuo pipefail
REPO=$(cd "$(dirname "$0")/../.." && pwd)
DB=${DB:-supabase-db-sabrine}
psql_admin() { docker exec -i "$DB" psql -U supabase_admin -d postgres -v ON_ERROR_STOP=1 -tAX "$@"; }

psql_admin -c "create table if not exists public._migracoes_aplicadas (nome text primary key, em timestamptz default now()); alter table public._migracoes_aplicadas enable row level security; revoke all on public._migracoes_aplicadas from anon, authenticated" </dev/null >/dev/null
n=0
for f in "$REPO"/supabase/migrations/*.sql; do
  nome=$(basename "$f")
  [ "$(psql_admin -c "select 1 from public._migracoes_aplicadas where nome='$nome'" </dev/null)" = 1 ] && continue
  echo "aplicando $nome"
  # arquivo sem begin/commit próprio ganha um; set role postgres = dono igual ao das outras tabelas
  if grep -qiE '^\s*begin\s*;' "$f"; then
    { echo "set role postgres;"; cat "$f"; echo "reset role;"; echo "insert into public._migracoes_aplicadas(nome) values ('$nome');"; } | psql_admin -q >/dev/null
  else
    { echo "begin;"; echo "set role postgres;"; cat "$f"; echo "reset role;"; echo "insert into public._migracoes_aplicadas(nome) values ('$nome');"; echo "commit;"; } | psql_admin -q >/dev/null
  fi
  n=$((n + 1))
done
# o PostgREST precisa reler o schema para enxergar tabelas novas
[ "$n" -gt 0 ] && psql_admin -c "notify pgrst, 'reload schema'" </dev/null >/dev/null
echo "MIGRACOES_OK ($n novas)"
