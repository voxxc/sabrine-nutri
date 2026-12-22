#!/usr/bin/env bash
# Cron da VPS (de hora em hora): traz os últimos 3 dias do Google Ads da Sabrine (o Google ainda corrige os dias recentes).
# Instalado em /etc/cron.d/sabrine-google-ads. A chave fica só na VPS (lida do .env da stack, nunca no repositório).
# Sem conta conectada a função responde {conectado:false} e não faz nada.
set -euo pipefail
SR=$(grep '^SERVICE_ROLE_KEY=' /root/supabase-sabrine/.env | cut -d= -f2-)
curl -s -m 280 -X POST http://127.0.0.1:8003/functions/v1/google-ads -H "Authorization: Bearer $SR" -H "apikey: $SR" -H 'Content-Type: application/json' -d '{"action":"sincronizar_tudo"}'
echo
