-- CRM da Sabrine Nutri · núcleo (14/12/2026)
-- Funis com etapas configuráveis, contatos (responsável + criança), histórico, tarefas e origens.
-- Inspirado no CRM Solvenza (docs/INVENTARIO-CRM-SOLVENZA.md), escrito do zero:
--   * um card só = o contato (sem tabela "deals" paralela); valor previsto/fechado ficam no contato
--   * histórico (crm_eventos) gravado por trigger, então nenhuma tela esquece de registrar
--   * acesso: quem atende (np_perfis admin/profissional); configurações só admin
-- Família (papel 'familia') e equipe de conteúdo NÃO veem o CRM.

-- ======================================================================= acesso
create or replace function public.crm_pode(_uid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(public.np_papel(_uid) in ('admin', 'profissional'), false)
$$;
revoke all on function public.crm_pode(uuid) from public;
grant execute on function public.crm_pode(uuid) to authenticated, service_role;

-- ======================================================================= funis e etapas
create table if not exists public.crm_funis (
  id uuid primary key default gen_random_uuid(),
  nome text not null check (length(trim(nome)) between 1 and 80),
  ordem int not null default 0,
  padrao boolean not null default false,
  arquivado boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists crm_funis_um_padrao on public.crm_funis (padrao) where padrao;

create table if not exists public.crm_etapas (
  id uuid primary key default gen_random_uuid(),
  funil_id uuid not null references public.crm_funis(id) on delete cascade,
  nome text not null check (length(trim(nome)) between 1 and 60),
  cor text not null default 'oliva',
  ordem int not null default 0,
  tipo text not null default 'aberta' check (tipo in ('aberta', 'ganho', 'perdido')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists crm_etapas_funil on public.crm_etapas (funil_id, ordem);

-- ======================================================================= origens
create table if not exists public.crm_origens (
  id uuid primary key default gen_random_uuid(),
  nome text not null unique check (length(trim(nome)) between 1 and 60),
  ordem int not null default 0,
  ativo boolean not null default true,
  created_at timestamptz not null default now()
);

-- ======================================================================= contatos (o card do funil)
create table if not exists public.crm_contatos (
  id uuid primary key default gen_random_uuid(),
  nome text not null check (length(trim(nome)) between 1 and 120),      -- quem fala com a clínica (mãe, pai…)
  telefone text,
  telefone_digitos text generated always as (nullif(regexp_replace(coalesce(telefone, ''), '\D', '', 'g'), '')) stored,
  email text,
  cidade text,
  crianca_nome text,
  crianca_nascimento date,
  queixa text,                                                            -- queixa alimentar / motivo do contato
  origem_id uuid references public.crm_origens(id) on delete set null,
  indicado_por text,
  funil_id uuid not null references public.crm_funis(id) on delete restrict,
  etapa_id uuid not null references public.crm_etapas(id) on delete restrict,
  posicao double precision not null default 0,                            -- ordem dentro da coluna
  etapa_desde timestamptz not null default now(),
  responsavel_id uuid references auth.users(id) on delete set null,
  valor_previsto numeric(12, 2),
  valor_fechado numeric(12, 2),
  fechado_em timestamptz,
  motivo_perda text,
  observacoes text,
  paciente_id uuid references public.np_pacientes(id) on delete set null, -- quando vira paciente do NeuroPaladar
  arquivado_em timestamptz,
  criado_por uuid references auth.users(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists crm_contatos_quadro on public.crm_contatos (funil_id, etapa_id, posicao) where arquivado_em is null;
create index if not exists crm_contatos_tel on public.crm_contatos (telefone_digitos);
create index if not exists crm_contatos_resp on public.crm_contatos (responsavel_id);

-- etapa tem de ser do mesmo funil
create or replace function public.crm_contato_confere() returns trigger
language plpgsql set search_path = public as $$
declare _funil uuid; _tipo text;
begin
  select funil_id, tipo into _funil, _tipo from public.crm_etapas where id = new.etapa_id;
  if _funil is null or _funil <> new.funil_id then
    raise exception 'A etapa escolhida não pertence a este funil.';
  end if;
  if tg_op = 'INSERT' or new.etapa_id is distinct from old.etapa_id then
    new.etapa_desde := now();
    if _tipo = 'ganho' and new.fechado_em is null then new.fechado_em := now(); end if;
    if _tipo = 'aberta' then new.fechado_em := null; end if;
  end if;
  return new;
end $$;
drop trigger if exists crm_contatos_confere on public.crm_contatos;
create trigger crm_contatos_confere before insert or update on public.crm_contatos
  for each row execute function public.crm_contato_confere();

drop trigger if exists crm_contatos_updated_at on public.crm_contatos;
create trigger crm_contatos_updated_at before update on public.crm_contatos
  for each row execute function public.update_updated_at_column();
drop trigger if exists crm_funis_updated_at on public.crm_funis;
create trigger crm_funis_updated_at before update on public.crm_funis
  for each row execute function public.update_updated_at_column();
drop trigger if exists crm_etapas_updated_at on public.crm_etapas;
create trigger crm_etapas_updated_at before update on public.crm_etapas
  for each row execute function public.update_updated_at_column();

-- ======================================================================= histórico
create table if not exists public.crm_eventos (
  id uuid primary key default gen_random_uuid(),
  contato_id uuid not null references public.crm_contatos(id) on delete cascade,
  tipo text not null check (tipo in ('criado', 'etapa', 'responsavel', 'nota', 'ligacao', 'whatsapp', 'email', 'consulta', 'paciente', 'tarefa')),
  texto text,
  dados jsonb not null default '{}'::jsonb,
  autor_id uuid references auth.users(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now()
);
create index if not exists crm_eventos_contato on public.crm_eventos (contato_id, created_at desc);

create or replace function public.crm_contato_historico() returns trigger
language plpgsql security definer set search_path = public as $$
declare _de text; _para text;
begin
  if tg_op = 'INSERT' then
    select nome into _para from public.crm_etapas where id = new.etapa_id;
    insert into public.crm_eventos (contato_id, tipo, texto, dados, autor_id)
    values (new.id, 'criado', 'Contato criado em ' || coalesce(_para, '—'), jsonb_build_object('etapa_id', new.etapa_id), auth.uid());
    return new;
  end if;
  if new.etapa_id is distinct from old.etapa_id then
    select nome into _de from public.crm_etapas where id = old.etapa_id;
    select nome into _para from public.crm_etapas where id = new.etapa_id;
    insert into public.crm_eventos (contato_id, tipo, texto, dados, autor_id)
    values (new.id, 'etapa', coalesce(_de, '—') || ' → ' || coalesce(_para, '—'),
            jsonb_build_object('de', old.etapa_id, 'para', new.etapa_id), auth.uid());
  end if;
  if new.responsavel_id is distinct from old.responsavel_id then
    select nome into _para from public.np_perfis where user_id = new.responsavel_id;
    insert into public.crm_eventos (contato_id, tipo, texto, dados, autor_id)
    values (new.id, 'responsavel', 'Responsável: ' || coalesce(_para, 'ninguém'),
            jsonb_build_object('de', old.responsavel_id, 'para', new.responsavel_id), auth.uid());
  end if;
  if new.paciente_id is not null and old.paciente_id is null then
    insert into public.crm_eventos (contato_id, tipo, texto, dados, autor_id)
    values (new.id, 'paciente', 'Virou paciente no NeuroPaladar', jsonb_build_object('paciente_id', new.paciente_id), auth.uid());
  end if;
  return new;
end $$;
drop trigger if exists crm_contatos_historico on public.crm_contatos;
create trigger crm_contatos_historico after insert or update on public.crm_contatos
  for each row execute function public.crm_contato_historico();

-- ======================================================================= tarefas
create table if not exists public.crm_tarefas (
  id uuid primary key default gen_random_uuid(),
  titulo text not null check (length(trim(titulo)) between 1 and 200),
  descricao text,
  contato_id uuid references public.crm_contatos(id) on delete cascade,
  responsavel_id uuid references auth.users(id) on delete set null default auth.uid(),
  prazo timestamptz,
  concluida_em timestamptz,
  criado_por uuid references auth.users(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists crm_tarefas_abertas on public.crm_tarefas (responsavel_id, prazo) where concluida_em is null;
create index if not exists crm_tarefas_contato on public.crm_tarefas (contato_id);
drop trigger if exists crm_tarefas_updated_at on public.crm_tarefas;
create trigger crm_tarefas_updated_at before update on public.crm_tarefas
  for each row execute function public.update_updated_at_column();

-- ======================================================================= RLS
alter table public.crm_funis enable row level security;
alter table public.crm_etapas enable row level security;
alter table public.crm_origens enable row level security;
alter table public.crm_contatos enable row level security;
alter table public.crm_eventos enable row level security;
alter table public.crm_tarefas enable row level security;

-- configuração: todo mundo do CRM lê; só admin muda
drop policy if exists crm_funis_ler on public.crm_funis;
create policy crm_funis_ler on public.crm_funis for select to authenticated using (public.crm_pode(auth.uid()));
drop policy if exists crm_funis_admin on public.crm_funis;
create policy crm_funis_admin on public.crm_funis for all to authenticated
  using (public.np_e_admin(auth.uid())) with check (public.np_e_admin(auth.uid()));

drop policy if exists crm_etapas_ler on public.crm_etapas;
create policy crm_etapas_ler on public.crm_etapas for select to authenticated using (public.crm_pode(auth.uid()));
drop policy if exists crm_etapas_admin on public.crm_etapas;
create policy crm_etapas_admin on public.crm_etapas for all to authenticated
  using (public.np_e_admin(auth.uid())) with check (public.np_e_admin(auth.uid()));

drop policy if exists crm_origens_ler on public.crm_origens;
create policy crm_origens_ler on public.crm_origens for select to authenticated using (public.crm_pode(auth.uid()));
drop policy if exists crm_origens_admin on public.crm_origens;
create policy crm_origens_admin on public.crm_origens for all to authenticated
  using (public.np_e_admin(auth.uid())) with check (public.np_e_admin(auth.uid()));

-- contatos e tarefas: a clínica é uma equipe só, quem atende vê e edita tudo; apagar contato só admin
drop policy if exists crm_contatos_ler on public.crm_contatos;
create policy crm_contatos_ler on public.crm_contatos for select to authenticated using (public.crm_pode(auth.uid()));
drop policy if exists crm_contatos_criar on public.crm_contatos;
create policy crm_contatos_criar on public.crm_contatos for insert to authenticated with check (public.crm_pode(auth.uid()));
drop policy if exists crm_contatos_editar on public.crm_contatos;
create policy crm_contatos_editar on public.crm_contatos for update to authenticated
  using (public.crm_pode(auth.uid())) with check (public.crm_pode(auth.uid()));
drop policy if exists crm_contatos_apagar on public.crm_contatos;
create policy crm_contatos_apagar on public.crm_contatos for delete to authenticated using (public.np_e_admin(auth.uid()));

drop policy if exists crm_eventos_ler on public.crm_eventos;
create policy crm_eventos_ler on public.crm_eventos for select to authenticated using (public.crm_pode(auth.uid()));
drop policy if exists crm_eventos_criar on public.crm_eventos;
create policy crm_eventos_criar on public.crm_eventos for insert to authenticated
  with check (public.crm_pode(auth.uid()) and autor_id = auth.uid() and tipo in ('nota', 'ligacao', 'whatsapp', 'email', 'consulta'));
drop policy if exists crm_eventos_apagar on public.crm_eventos;
create policy crm_eventos_apagar on public.crm_eventos for delete to authenticated
  using (public.crm_pode(auth.uid()) and (autor_id = auth.uid() or public.np_e_admin(auth.uid()))
         and tipo in ('nota', 'ligacao', 'whatsapp', 'email', 'consulta'));

drop policy if exists crm_tarefas_ler on public.crm_tarefas;
create policy crm_tarefas_ler on public.crm_tarefas for select to authenticated using (public.crm_pode(auth.uid()));
drop policy if exists crm_tarefas_criar on public.crm_tarefas;
create policy crm_tarefas_criar on public.crm_tarefas for insert to authenticated with check (public.crm_pode(auth.uid()));
drop policy if exists crm_tarefas_editar on public.crm_tarefas;
create policy crm_tarefas_editar on public.crm_tarefas for update to authenticated
  using (public.crm_pode(auth.uid())) with check (public.crm_pode(auth.uid()));
drop policy if exists crm_tarefas_apagar on public.crm_tarefas;
create policy crm_tarefas_apagar on public.crm_tarefas for delete to authenticated
  using (public.crm_pode(auth.uid()) and (criado_por = auth.uid() or public.np_e_admin(auth.uid())));

-- ======================================================================= "virar paciente"
-- Cria a criança no NeuroPaladar a partir do contato e liga os dois (atômico, uma chamada só).
create or replace function public.crm_virar_paciente(_contato uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare _c public.crm_contatos; _pac uuid; _prof uuid;
begin
  if not public.crm_pode(auth.uid()) then raise exception 'Sem acesso ao CRM.'; end if;
  select * into _c from public.crm_contatos where id = _contato for update;
  if not found then raise exception 'Contato não encontrado.'; end if;
  if _c.paciente_id is not null then return _c.paciente_id; end if;
  if coalesce(trim(_c.crianca_nome), '') = '' then raise exception 'Preencha o nome da criança antes.'; end if;
  -- a criança fica com o responsável do contato, se ele atende; senão com quem clicou
  _prof := case when public.np_e_profissional(_c.responsavel_id) then _c.responsavel_id else auth.uid() end;
  insert into public.np_pacientes (profissional_id, nome, nascimento, observacoes)
  values (_prof, trim(_c.crianca_nome), _c.crianca_nascimento, nullif(trim(coalesce(_c.queixa, '')), ''))
  returning id into _pac;
  update public.crm_contatos set paciente_id = _pac where id = _contato;
  return _pac;
end $$;
revoke all on function public.crm_virar_paciente(uuid) from public;
grant execute on function public.crm_virar_paciente(uuid) to authenticated;

-- ======================================================================= dados iniciais
insert into public.crm_origens (nome, ordem) values
  ('Instagram', 1), ('Indicação', 2), ('WhatsApp', 3), ('Google', 4), ('Site', 5), ('Anúncio (Meta)', 6), ('Outro', 9)
on conflict (nome) do nothing;

do $$
declare _f uuid;
begin
  if not exists (select 1 from public.crm_funis) then
    insert into public.crm_funis (nome, ordem, padrao) values ('Primeira consulta', 1, true) returning id into _f;
    insert into public.crm_etapas (funil_id, nome, cor, ordem, tipo) values
      (_f, 'Novo contato',        'areia',    1, 'aberta'),
      (_f, 'Em conversa',         'salvia',   2, 'aberta'),
      (_f, 'Consulta agendada',   'ceu',      3, 'aberta'),
      (_f, 'Consulta realizada',  'caramelo', 4, 'aberta'),
      (_f, 'Fechou acompanhamento', 'oliva',  5, 'ganho'),
      (_f, 'Não seguiu',          'damasco',  6, 'perdido');
  end if;
end $$;
