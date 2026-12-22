-- Fase 2 da IA de atendimento (21/12/2026): ouvir áudio, preencher a triagem, marcar consulta na agenda real,
-- confirmar a consulta na véspera e lembrar quem parou de responder.

-- áudio: o texto transcrito fica junto da mensagem (o áudio continua no armazenamento)
alter table public.wa_mensagens add column if not exists transcricao text;

-- o Gemini também transcreve (Daniel pediu o Gemini para ouvir os áudios); vira o padrão
alter table public.crm_ajustes drop constraint if exists crm_ajustes_stt_provedor_check;
alter table public.crm_ajustes add constraint crm_ajustes_stt_provedor_check check (stt_provedor in ('gemini', 'deepgram', 'openai'));
alter table public.crm_ajustes alter column stt_provedor set default 'gemini';
update public.crm_ajustes set stt_provedor = 'gemini', stt_modelo = 'gemini-2.5-flash'
 where not exists (select 1 from public.crm_chaves where nome = crm_ajustes.stt_provedor);

-- consulta: quem marcou (IA ou equipe), aviso de véspera e confirmação da família
alter table public.crm_consultas
  add column if not exists marcada_por text check (marcada_por in ('ia', 'equipe')),
  add column if not exists confirmacao_enviada_em timestamptz,
  add column if not exists confirmada_em timestamptz;

-- IA por número × público: agenda, véspera e lembrete
alter table public.wa_ia
  add column if not exists agendar boolean not null default true,          -- a IA oferece horários e marca consulta
  add column if not exists confirmar_vespera boolean not null default true, -- manda a confirmação na véspera
  add column if not exists lembrete_horas int check (lembrete_horas is null or lembrete_horas between 2 and 720),
  add column if not exists lembrete_msg text not null default '';

-- uma vez por silêncio: o lembrete só volta a sair depois que a família escrever de novo
alter table public.wa_conversas add column if not exists lembrete_em timestamptz;
