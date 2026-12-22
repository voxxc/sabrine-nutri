#!/usr/bin/env bash
# Cron da VPS (a cada 15 min): roda as rotinas da IA de atendimento da Sabrine (confirmação de véspera e lembretes).
# Instalado em /etc/cron.d/sabrine-ia-rotinas. A chave fica só na VPS (lida do .env da stack, nunca no repositório).
set -euo pipefail
SR=$(grep '^SERVICE_ROLE_KEY=' /root/supabase-sabrine/.env | cut -d= -f2-)
curl -s -m 110 -X POST http://127.0.0.1:8003/functions/v1/ia-rotinas -H "Authorization: Bearer $SR" -H "apikey: $SR" -H 'Content-Type: application/json' -d '{}'
echo
