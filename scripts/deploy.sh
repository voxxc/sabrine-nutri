#!/usr/bin/env bash
# Publica o NeuroPaladar. O BUILD RODA NO PC (regra fixa: nunca buildar na VPS); a VPS só recebe o dist/.
# Uso no Git Bash:  bash scripts/deploy.sh
# O nginx (infra/nginx/neuropaladar.conf) serve /var/www/neuropaladar e manda a API para o
# Supabase da Sabrine (127.0.0.1:8003). O .env do PC precisa apontar para https://neuropaladar.vouti.com.br.
set -euo pipefail
cd "$(dirname "$0")/.."
VPS=${VPS:-root@195.182.200.205}
CHAVE=${CHAVE:-$HOME/.ssh/hosthunter}
DESTINO=${DESTINO:-/var/www/neuropaladar}

[ -f .env ] || { echo "Falta o .env (copie de .env.example)."; exit 1; }
npm ci --no-audit --no-fund
npm run typecheck
npm run build

tar -C dist -czf - . | ssh -F /dev/null -i "$CHAVE" -o BatchMode=yes "$VPS" "
  set -e
  [ -d '$DESTINO' ] || { echo 'Pasta $DESTINO não existe na VPS (crie com mkdir na VPS).'; exit 1; }
  novo=\$(mktemp -d '$DESTINO.novo.XXXX')
  tar --no-same-owner -xzf - -C \"\$novo\"
  # assets/ novos entram sem apagar os antigos (abas abertas não quebram); index.html por último
  mkdir -p '$DESTINO'/assets
  cp -a \"\$novo\"/assets/. '$DESTINO'/assets/
  # demais pastas do public/ (ex.: marca/) e, por último, os arquivos soltos (index.html)
  find \"\$novo\" -mindepth 1 -maxdepth 1 -type d ! -name assets -exec cp -a {} '$DESTINO'/ \;
  find \"\$novo\" -maxdepth 1 -type f -exec cp -a {} '$DESTINO'/ \;
  rm -rf \"\$novo\"
  chown -R root:root '$DESTINO'
  echo DEPLOY_OK
"
