#!/usr/bin/env bash
# Publica o NeuroPaladar. O BUILD RODA NO PC (regra fixa: nunca buildar na VPS); a VPS só recebe o dist/.
# Uso no Git Bash:  bash scripts/deploy.sh
# Enquanto o nginx de neuropaladar.vouti.com.br ainda aponta para /var/www/vouti (o site do Vouti),
# este script NÃO deve ser usado — ver docs/MIGRACAO.md, etapa 3.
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
  [ -d '$DESTINO' ] || { echo 'Pasta $DESTINO não existe na VPS (etapa 3 do docs/MIGRACAO.md).'; exit 1; }
  novo=\$(mktemp -d '$DESTINO.novo.XXXX')
  tar --no-same-owner -xzf - -C \"\$novo\"
  # assets/ novos entram sem apagar os antigos (abas abertas não quebram); index.html por último
  mkdir -p '$DESTINO'/assets
  cp -a \"\$novo\"/assets/. '$DESTINO'/assets/
  find \"\$novo\" -maxdepth 1 -type f -exec cp -a {} '$DESTINO'/ \;
  rm -rf \"\$novo\"
  chown -R root:root '$DESTINO'
  echo DEPLOY_OK
"
