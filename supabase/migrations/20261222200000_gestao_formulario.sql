-- Gestão · formulário que a família responde por link antes da consulta (22/12/2026).
-- O link leva um token calculado pela função gestao-formulario; aqui só fica o hash. Tudo o que é público passa pela função.
-- O que a família escreveu fica guardado aqui para sempre; na ficha só entra onde estava em branco.

create table if not exists public.ges_formularios (
  id uuid primary key default gen_random_uuid(),
  paciente_id uuid not null references public.ges_pacientes(id) on delete restrict,
  token_hash text unique,
  dados jsonb not null default '{}',               -- respondente, parentesco, nascimento, telefone, email, cidade, nome completo
  respostas jsonb not null default '{}',
  aceite_em timestamptz,
  termo_versao text,
  expira_em timestamptz not null default now() + interval '30 days',
  aberto_em timestamptz,
  salvo_em timestamptz,
  enviado_em timestamptz,
  conferido_em timestamptz,
  cancelado_em timestamptz,
  anexos_pedidos int not null default 0,
  criado_por uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create unique index if not exists ges_formularios_um_aberto on public.ges_formularios (paciente_id) where enviado_em is null and cancelado_em is null;
create index if not exists ges_formularios_paciente on public.ges_formularios (paciente_id, created_at desc);
alter table public.ges_formularios enable row level security;
revoke all on public.ges_formularios from anon, authenticated;
grant select (id, paciente_id, dados, respostas, aceite_em, expira_em, aberto_em, salvo_em, enviado_em, conferido_em, cancelado_em, criado_por, created_at) on public.ges_formularios to authenticated;
grant update (conferido_em, cancelado_em) on public.ges_formularios to authenticated;
grant all on public.ges_formularios to service_role;
drop policy if exists ges_formularios_ler on public.ges_formularios;
create policy ges_formularios_ler on public.ges_formularios for select to authenticated using (public.ges_pode(auth.uid()));
drop policy if exists ges_formularios_mudar on public.ges_formularios;
create policy ges_formularios_mudar on public.ges_formularios for update to authenticated using (public.ges_pode(auth.uid())) with check (public.ges_pode(auth.uid()));

alter table public.ges_documentos add column if not exists formulario_id uuid references public.ges_formularios(id) on delete set null;

-- a anamnese salva só o que mudou: quem está com a ficha aberta não passa por cima do que a família mandou
create or replace function public.ges_anamnese_salvar(_paciente uuid, _respostas jsonb, _conclusao jsonb) returns void
  language sql security invoker set search_path = public as $$
  insert into ges_anamneses as a (paciente_id, respostas, conclusao) values (_paciente, coalesce(_respostas, '{}'), coalesce(_conclusao, '{}'))
  on conflict (paciente_id) do update set respostas = a.respostas || excluded.respostas, conclusao = a.conclusao || excluded.conclusao;
$$;
revoke all on function public.ges_anamnese_salvar(uuid, jsonb, jsonb) from public, anon;
grant execute on function public.ges_anamnese_salvar(uuid, jsonb, jsonb) to authenticated;

-- a família enviou: marca como enviado e preenche, na anamnese e no cadastro, só o que estava vazio
create or replace function public.ges_formulario_receber(_id uuid) returns boolean
  language plpgsql security definer set search_path = public as $$
declare f public.ges_formularios; atual jsonb; novas jsonb;
begin
  select * into f from ges_formularios where id = _id for update;
  if f.id is null or f.enviado_em is not null or f.cancelado_em is not null or f.expira_em < now() or f.aceite_em is null then return false; end if;
  update ges_formularios set enviado_em = now(), salvo_em = now() where id = f.id;
  insert into ges_anamneses (paciente_id, preenchido_por) values (f.paciente_id, null) on conflict (paciente_id) do nothing;
  select respostas into atual from ges_anamneses where paciente_id = f.paciente_id for update;
  select coalesce(jsonb_object_agg(k, v), '{}') into novas from jsonb_each(f.respostas) as t(k, v)
    where v not in ('""'::jsonb, '[]'::jsonb) and coalesce(atual -> k, '""'::jsonb) in ('""'::jsonb, '[]'::jsonb, 'null'::jsonb);
  update ges_anamneses set respostas = respostas || novas where paciente_id = f.paciente_id;
  update ges_pacientes p set
    nascimento = coalesce(p.nascimento, nullif(f.dados ->> 'nascimento', '')::date),
    responsavel = coalesce(nullif(trim(p.responsavel), ''), case when f.dados ->> 'parentesco' <> 'Sou o paciente' then left(nullif(f.dados ->> 'respondente', ''), 120) end),
    telefone = coalesce(nullif(trim(p.telefone), ''), nullif(f.dados ->> 'telefone', '')),
    email = coalesce(nullif(trim(p.email), ''), nullif(f.dados ->> 'email', '')),
    cidade = coalesce(nullif(trim(p.cidade), ''), nullif(f.dados ->> 'cidade', '')),
    motivo = coalesce(nullif(trim(p.motivo), ''), nullif(f.respostas ->> 'motivo', '')),
    diagnosticos = coalesce(nullif(trim(p.diagnosticos), ''), nullif(f.respostas ->> 'diagnostico', '')),
    alergias = coalesce(nullif(trim(p.alergias), ''), nullif(f.respostas ->> 'alergia', '')),
    medicamentos = coalesce(nullif(trim(p.medicamentos), ''), nullif(f.respostas ->> 'medicamentos', '')),
    suplementos = coalesce(nullif(trim(p.suplementos), ''), nullif(f.respostas ->> 'suplementos', ''))
  where p.id = f.paciente_id;
  return true;
end $$;
revoke all on function public.ges_formulario_receber(uuid) from public, anon, authenticated;
grant execute on function public.ges_formulario_receber(uuid) to service_role;

-- lista: mesma de antes + formulario ('novo' = respondido e ainda não conferido; 'aberto' = esperando a família)
create or replace view public.ges_pacientes_lista with (security_invoker = true) as
select p.id, p.nome, p.nascimento, p.responsavel, p.telefone, p.telefone_digitos, p.email, p.cidade, p.situacao, p.nao_contatar, p.modalidade,
  p.diagnosticos, p.revisar, p.origem, p.contato_id, p.app_paciente_id, p.arquivado_em, p.created_at,
  h.primeira, h.ultima, h.ultimo_procedimento, coalesce(h.n, 0)::int as registros,
  coalesce(h.so_primeira, false) as so_primeira, k.proxima,
  (select count(*) from public.ges_documentos d where d.paciente_id = p.id)::int as documentos, fo.formulario
from public.ges_pacientes p
left join lateral (
  select min(x.data) primeira, max(x.data) ultima, count(*) n, (array_agg(x.procedimento order by x.data desc))[1] ultimo_procedimento,
    bool_and(x.procedimento ilike '1%consulta%' or x.procedimento = 'Primeira consulta') so_primeira
  from (
    select a.data, a.procedimento from public.ges_atendimentos a where a.paciente_id = p.id
    union all
    select (c.inicio at time zone 'America/Sao_Paulo')::date, case c.tipo when 'primeira' then 'Primeira consulta' when 'retorno' then 'Retorno' when 'avaliacao' then 'Avaliação' else 'Consulta' end
    from public.crm_consultas c where c.contato_id = p.contato_id and c.status = 'realizada'
      and not exists (select 1 from public.ges_atendimentos a where a.consulta_id = c.id)
  ) x
) h on true
left join lateral (select min(c.inicio) proxima from public.crm_consultas c where c.contato_id = p.contato_id and c.status = 'agendada' and c.inicio >= now()) k on true
left join lateral (
  select case when x.enviado_em is not null then 'novo' else 'aberto' end formulario from public.ges_formularios x
  where x.paciente_id = p.id and x.cancelado_em is null and x.conferido_em is null and (x.enviado_em is not null or x.expira_em > now())
  order by (x.enviado_em is not null) desc, x.created_at desc limit 1
) fo on true;
revoke all on public.ges_pacientes_lista from anon;
grant select on public.ges_pacientes_lista to authenticated;
