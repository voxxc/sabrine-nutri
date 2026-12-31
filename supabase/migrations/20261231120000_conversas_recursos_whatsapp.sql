-- Conversas do CRM com os recursos do WhatsApp trazidos do Vouti CRM (31/12/2026).
-- Só ACRESCENTA colunas, uma tabela e uma regra de envio de arquivo; nada é apagado.
--  * reação na bolha (em vez de virar mensagem solta)
--  * mensagem apagada "para todos" e editada: a hora fica marcada e o texto anterior vai para o histórico
--  * resposta (citação) de uma mensagem, nos dois sentidos
--  * segredo da mensagem (messageSecret): o WhatsApp novo manda a edição cifrada com ele
--  * menu do botão direito na conversa, por USUÁRIO (como no WhatsApp de cada um): arquivar, fixar,
--    favoritar, marcar como não lida, silenciar, limpar e apagar. Limpar/apagar só escondem da tela
--  * bloquear vale para todos (é no WhatsApp do número), então fica na conversa

alter table public.wa_mensagens
  add column if not exists reacoes jsonb,              -- [{emoji, de: 'eu' | 'contato', em}]
  add column if not exists apagada_em timestamptz,     -- apagada "para todos" (o texto continua no CRM)
  add column if not exists editada_em timestamptz,     -- hora da última edição
  add column if not exists edicoes jsonb,              -- versões anteriores [{texto, ate}]
  add column if not exists citada_externo_id text,     -- responde (cita) esta mensagem do WhatsApp
  add column if not exists citada_texto text,          -- resumo da citada, caso ela não esteja no CRM
  add column if not exists citada_de_mim boolean,      -- a citada foi enviada por nós?
  add column if not exists segredo text,               -- messageSecret (base64) para abrir edição cifrada
  add column if not exists jid text;                   -- remoteJid do WhatsApp (…@s.whatsapp.net ou …@lid)

alter table public.wa_conversas
  add column if not exists bloqueada boolean not null default false;

-- ------------------------------------------------------------------ preferências por usuário
create table if not exists public.wa_conversa_prefs (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  conversa_id uuid not null references public.wa_conversas(id) on delete cascade,
  arquivada boolean not null default false,
  fixada boolean not null default false,
  favorita boolean not null default false,
  nao_lida boolean not null default false,
  silenciada_ate timestamptz,
  limpa_em timestamptz,
  apagada_em timestamptz,
  updated_at timestamptz not null default now(),
  primary key (user_id, conversa_id)
);
alter table public.wa_conversa_prefs enable row level security;
drop policy if exists wa_conversa_prefs_dono on public.wa_conversa_prefs;
create policy wa_conversa_prefs_dono on public.wa_conversa_prefs for all to authenticated
  using (user_id = auth.uid() and public.crm_pode(auth.uid()))
  with check (user_id = auth.uid() and public.crm_pode(auth.uid()));
revoke all on public.wa_conversa_prefs from anon;
grant select, insert, update, delete on public.wa_conversa_prefs to authenticated;

-- ------------------------------------------------------------------ anexos enviados pelo CRM
-- O navegador sobe o arquivo em wa-midia/envios/<usuário>/… e a função wa-enviar manda pelo WhatsApp.
drop policy if exists wa_midia_enviar on storage.objects;
create policy wa_midia_enviar on storage.objects for insert to authenticated
  with check (bucket_id = 'wa-midia' and (storage.foldername(name))[1] = 'envios'
              and (storage.foldername(name))[2] = auth.uid()::text and public.crm_pode(auth.uid()));
