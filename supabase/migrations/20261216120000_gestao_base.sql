-- Gestão da clínica (/gestao) + triagem da IA no CRM · Fase 1 (14/12/2026)
-- 1) a primeira coluna do funil passa a se chamar "Entrada" (todo contato novo cai nela)
-- 2) ficha de triagem no contato (o que a IA de atendimento descobre na conversa)
-- 3) tipos de consulta com duração e valor, horários de atendimento e bloqueios da agenda
-- 4) a consulta guarda o valor do dia em que foi marcada (base do financeiro)

update public.crm_etapas set nome = 'Entrada' where nome = 'Novo contato' and ordem = 1;

alter table public.crm_contatos
  add column if not exists parentesco text,                       -- quem fala: mãe, pai, avó…
  add column if not exists objetivo text check (objetivo in ('introducao', 'seletividade', 'saudavel', 'encaminhamento', 'outro')),
  add column if not exists objetivo_detalhe text,                 -- "outro": nas palavras da família
  add column if not exists encaminhado_por text,                  -- profissional que encaminhou (endócrino, pediatra…)
  add column if not exists modalidade text check (modalidade in ('presencial', 'online')),
  add column if not exists triagem_resumo text,                   -- resumo da conversa (IA ou equipe)
  add column if not exists triagem_por text check (triagem_por in ('ia', 'equipe')),
  add column if not exists triagem_em timestamptz;

-- tipos de consulta: o código é o mesmo de crm_consultas.tipo
create table if not exists public.ges_tipos_consulta (
  codigo text primary key check (codigo in ('primeira', 'retorno', 'avaliacao', 'outra')),
  nome text not null check (length(trim(nome)) between 1 and 60),
  duracao_min int not null default 60 check (duracao_min between 10 and 480),
  valor numeric(12, 2) check (valor >= 0),
  ativo boolean not null default true,
  ordem int not null default 0,
  updated_at timestamptz not null default now()
);
insert into public.ges_tipos_consulta (codigo, nome, duracao_min, valor, ativo, ordem) values
  ('primeira', 'Primeira consulta', 90, 590, true, 1),
  ('retorno', 'Retorno', 60, 450, true, 2),
  ('avaliacao', 'Avaliação', 60, null, false, 3),
  ('outra', 'Outra', 60, null, false, 4)
on conflict (codigo) do nothing;

-- horários de atendimento da semana (0 = domingo … 6 = sábado); a IA só oferece horários dentro deles
create table if not exists public.ges_horarios (
  id uuid primary key default gen_random_uuid(),
  dia_semana int not null check (dia_semana between 0 and 6),
  inicio time not null,
  fim time not null,
  created_at timestamptz not null default now(),
  check (fim > inicio)
);

-- bloqueios (férias, congresso, compromisso)
create table if not exists public.ges_bloqueios (
  id uuid primary key default gen_random_uuid(),
  inicio timestamptz not null,
  fim timestamptz not null,
  motivo text,
  criado_por uuid references auth.users(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  check (fim > inicio)
);
create index if not exists ges_bloqueios_inicio on public.ges_bloqueios (inicio);

alter table public.ges_tipos_consulta enable row level security;
alter table public.ges_horarios enable row level security;
alter table public.ges_bloqueios enable row level security;
drop policy if exists ges_tipos_ler on public.ges_tipos_consulta;
create policy ges_tipos_ler on public.ges_tipos_consulta for select to authenticated using (public.crm_pode(auth.uid()));
drop policy if exists ges_tipos_admin on public.ges_tipos_consulta;
create policy ges_tipos_admin on public.ges_tipos_consulta for all to authenticated using (public.np_e_admin(auth.uid())) with check (public.np_e_admin(auth.uid()));
drop policy if exists ges_horarios_ler on public.ges_horarios;
create policy ges_horarios_ler on public.ges_horarios for select to authenticated using (public.crm_pode(auth.uid()));
drop policy if exists ges_horarios_admin on public.ges_horarios;
create policy ges_horarios_admin on public.ges_horarios for all to authenticated using (public.np_e_admin(auth.uid())) with check (public.np_e_admin(auth.uid()));
drop policy if exists ges_bloqueios_ler on public.ges_bloqueios;
create policy ges_bloqueios_ler on public.ges_bloqueios for select to authenticated using (public.crm_pode(auth.uid()));
drop policy if exists ges_bloqueios_escrever on public.ges_bloqueios;
create policy ges_bloqueios_escrever on public.ges_bloqueios for all to authenticated using (public.crm_pode(auth.uid())) with check (public.crm_pode(auth.uid()));

-- valor da consulta: se não vier, pega o do tipo
alter table public.crm_consultas add column if not exists valor numeric(12, 2) check (valor >= 0);
create or replace function public.crm_consulta_valor_padrao() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.valor is null then
    select t.valor into new.valor from public.ges_tipos_consulta t where t.codigo = new.tipo;
  end if;
  return new;
end $$;
drop trigger if exists crm_consultas_valor on public.crm_consultas;
create trigger crm_consultas_valor before insert on public.crm_consultas
  for each row execute function public.crm_consulta_valor_padrao();
