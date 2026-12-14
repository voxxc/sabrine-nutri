-- CRM da Sabrine Nutri · Instagram Chat e Meta Ads (15/12/2026)
-- Instagram entra como mais um tipo de canal na mesma caixa de conversas (como no CRM Solvenza).

-- canais: tipo 'instagram' + ids da Página e da conta profissional do Instagram
alter table public.wa_canais drop constraint if exists wa_canais_tipo_check;
alter table public.wa_canais add constraint wa_canais_tipo_check check (tipo in ('evolution', 'meta', 'instagram'));
alter table public.wa_canais add column if not exists meta_page_id text;
alter table public.wa_canais add column if not exists ig_user_id text;
alter table public.wa_canais add column if not exists ig_username text;
create unique index if not exists wa_canais_ig_user on public.wa_canais (ig_user_id) where ig_user_id is not null;

-- conversas: no Instagram o "telefone" é o id da pessoa (IGSID, 16+ dígitos) — a chave usa o id inteiro;
-- em telefone continua valendo os 8 últimos dígitos (tolera o 9º dígito e o DDI)
alter table public.wa_conversas drop constraint if exists wa_conversas_canal_id_chave_key;
alter table public.wa_conversas drop column if exists chave;
alter table public.wa_conversas add column chave text generated always as (
  case when length(regexp_replace(telefone, '\D', '', 'g')) > 14
       then regexp_replace(telefone, '\D', '', 'g')
       else right(regexp_replace(telefone, '\D', '', 'g'), 8) end
) stored;
alter table public.wa_conversas add constraint wa_conversas_canal_id_chave_key unique (canal_id, chave);
alter table public.wa_conversas add column if not exists usuario text;   -- @ do Instagram

-- mensagens: menções em story, reações e compartilhamentos do Instagram viram "notificações"
alter table public.wa_mensagens add column if not exists notificacao boolean not null default false;
create index if not exists wa_mensagens_notificacoes on public.wa_mensagens (canal_id, created_at desc) where notificacao;

-- Meta Ads: a conexão do Lead Ads ganha a conta de anúncios (relatórios)
alter table public.meta_conexoes add column if not exists ad_account_id text;
