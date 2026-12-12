-- Importa no banco NOVO o que scripts/exportar-dados-vps.sh baixou.
-- Pré-requisito: Supabase novo no ar e TODAS as migrations de supabase/migrations aplicadas.
-- Uso (dentro do container do banco novo, com os arquivos copiados para /tmp/np):
--   psql -U postgres -d postgres -v ON_ERROR_STOP=1 \
--        -v usuarios="$(cat /tmp/np/auth-usuarios.json)" \
--        -v identidades="$(cat /tmp/np/auth-identidades.json)" \
--        -v objetos="$(cat /tmp/np/storage-objetos.json)" \
--        -f importar-dados.sql
-- Depois: extrair np-midia.tar.gz dentro de volumes/storage/stub/stub/ do Supabase novo.
begin;
-- json_populate_recordset tolera diferença de colunas entre versões do GoTrue/Storage.
insert into auth.users select * from json_populate_recordset(null::auth.users, :'usuarios') on conflict (id) do nothing;
insert into auth.identities select * from json_populate_recordset(null::auth.identities, :'identidades') on conflict do nothing;

-- Dados das tabelas np_* (FKs conferidas ao final, não linha a linha).
set local session_replication_role = replica;
\i /tmp/np/dados-np.sql
set local session_replication_role = origin;

insert into storage.objects select * from json_populate_recordset(null::storage.objects, :'objetos') on conflict do nothing;
commit;

-- Conferência rápida (comparar com os números do banco antigo).
select 'np_perfis' t, count(*) from np_perfis union all
select 'np_pacientes', count(*) from np_pacientes union all
select 'np_conteudos', count(*) from np_conteudos union all
select 'np_registros', count(*) from np_registros union all
select 'storage np-midia', count(*) from storage.objects where bucket_id = 'np-midia';
