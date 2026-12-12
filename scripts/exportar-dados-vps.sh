#!/usr/bin/env bash
# Baixa do banco do VOUTI (VPS) tudo o que é do NeuroPaladar, para levar ao banco novo.
# Só LÊ a VPS (nada é alterado lá). Roda no PC, no Git Bash:  bash scripts/exportar-dados-vps.sh
# Saída em backups/<data>/ (pasta fora do Git: tem hash de senha dos usuários).
#   dados-np.sql        INSERTs de todas as tabelas public.np_*
#   auth-usuarios.json  linhas de auth.users das contas do NeuroPaladar (np_perfis)
#   auth-identidades.json  linhas de auth.identities dessas contas
#   storage-objetos.json   linhas de storage.objects do bucket np-midia
#   np-midia.tar.gz        os arquivos do bucket (fotos, vídeos), no layout do storage "file" do Supabase
set -euo pipefail
cd "$(dirname "$0")/.."
VPS=${VPS:-root@195.182.200.205}
CHAVE=${CHAVE:-$HOME/.ssh/hosthunter}
DEST=backups/$(date +%Y-%m-%d_%H%M)
mkdir -p "$DEST"

# Uma conexão só para tudo (SSH em rajada bloqueia o IP no fail2ban).
ssh -F /dev/null -i "$CHAVE" -o BatchMode=yes "$VPS" 'bash -s' <<'REMOTO' > "$DEST/pacote.tar"
set -euo pipefail
T=$(mktemp -d); trap 'rm -rf "$T"' EXIT
PSQL="docker exec supabase-db psql -U postgres -d postgres -tAX"
docker exec supabase-db pg_dump -U postgres -d postgres --data-only --column-inserts --no-owner -t 'public.np_*' </dev/null > "$T/dados-np.sql"
$PSQL </dev/null -c "select coalesce(json_agg(u),'[]') from auth.users u where u.id in (select user_id from public.np_perfis)" > "$T/auth-usuarios.json"
$PSQL </dev/null -c "select coalesce(json_agg(i),'[]') from auth.identities i where i.user_id in (select user_id from public.np_perfis)" > "$T/auth-identidades.json"
$PSQL </dev/null -c "select coalesce(json_agg(o),'[]') from storage.objects o where o.bucket_id='np-midia'" > "$T/storage-objetos.json"
tar -C /root/supabase/docker/volumes/storage/stub/stub -czf "$T/np-midia.tar.gz" np-midia
tar -C "$T" -cf - .
REMOTO

tar -C "$DEST" -xf "$DEST/pacote.tar" && rm "$DEST/pacote.tar"
( cd "$DEST" && sha256sum * > SHA256SUMS )
echo "Exportado em $DEST:"; ls -la "$DEST"
