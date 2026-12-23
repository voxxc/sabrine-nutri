-- Gestão da clínica · Pacientes (22/12/2026): cadastro próprio, histórico, anamnese, alimentos, medidas e documentos.
-- O paciente da Gestão é separado do contato do CRM (o CRM é venda; aqui é prontuário). Eles se ligam por contato_id.
-- Dado de saúde: só administração e profissionais ativos. A atendente (recepção) não lê nada daqui.
-- Os dados importados NÃO ficam no repositório (têm nome e telefone de paciente).

create or replace function public.ges_pode(_uid uuid) returns boolean
  language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.np_perfis where user_id = _uid and status = 'ativo' and papel in ('admin', 'profissional'));
$$;
revoke all on function public.ges_pode(uuid) from public;
grant execute on function public.ges_pode(uuid) to authenticated, service_role;

create or replace function public.ges_norm(_t text) returns text language sql immutable as $$
  select trim(regexp_replace(translate(lower(coalesce(_t, '')), 'áàâãäéèêëíìîïóòôõöúùûüçñ', 'aaaaaeeeeiiiiooooouuuucn'), '[^a-z0-9]+', ' ', 'g'));
$$;

create table if not exists public.ges_pacientes (
  id uuid primary key default gen_random_uuid(),
  nome text not null check (length(trim(nome)) between 1 and 160),
  nome_original text,                              -- exatamente como veio do sistema antigo
  nascimento date,
  responsavel text,
  telefone text,
  telefone_digitos text generated always as (regexp_replace(coalesce(telefone, ''), '\D', '', 'g')) stored,
  email text,
  cidade text,
  indicado_por text,
  modalidade text check (modalidade in ('presencial', 'online')),
  situacao text not null default 'ativo' check (situacao in ('ativo', 'inativo', 'falecido')),
  nao_contatar boolean not null default false,
  motivo text,                                     -- motivo da procura
  diagnosticos text,
  alergias text,
  medicamentos text,
  suplementos text,
  observacoes text,
  revisar text[] not null default '{}',            -- o que a Sabrine precisa conferir
  origem text not null default 'manual' check (origem in ('manual', 'lista', 'documento', 'crm')),
  contato_id uuid unique references public.crm_contatos(id) on delete set null,
  app_paciente_id uuid references public.np_pacientes(id) on delete set null,
  arquivado_em timestamptz,
  criado_por uuid references auth.users(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists ges_pacientes_nome on public.ges_pacientes (public.ges_norm(nome));
create index if not exists ges_pacientes_tel on public.ges_pacientes (right(telefone_digitos, 8));

create table if not exists public.ges_atendimentos (
  id uuid primary key default gen_random_uuid(),
  paciente_id uuid not null references public.ges_pacientes(id) on delete restrict,
  data date not null,
  procedimento text not null default 'Consulta',
  evolucao text,
  conduta text,
  profissional_id uuid references auth.users(id) on delete set null,
  profissional_nome text,
  consulta_id uuid references public.crm_consultas(id) on delete set null,
  fonte jsonb,                                     -- importado: [{arquivo, pagina, linha, nome, telefone, email, data, procedimento}]
  criado_por uuid references auth.users(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists ges_atendimentos_paciente on public.ges_atendimentos (paciente_id, data desc);

create table if not exists public.ges_anamneses (
  paciente_id uuid primary key references public.ges_pacientes(id) on delete restrict,
  respostas jsonb not null default '{}',
  conclusao jsonb not null default '{}',           -- grau, perfil, risco, origem da recusa, prioridade
  preenchido_por uuid references auth.users(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- os 5 grupos do método da Sabrine
create table if not exists public.ges_alimentos (
  id uuid primary key default gen_random_uuid(),
  paciente_id uuid not null references public.ges_pacientes(id) on delete cascade,
  nome text not null check (length(trim(nome)) between 1 and 120),
  grupo text not null default 'seguro' check (grupo in ('seguro', 'aprendizagem', 'aproximacao', 'recusado', 'perdido')),
  nota text,
  fonte text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists ges_alimentos_paciente on public.ges_alimentos (paciente_id, grupo);

create table if not exists public.ges_medidas (
  id uuid primary key default gen_random_uuid(),
  paciente_id uuid not null references public.ges_pacientes(id) on delete cascade,
  data date not null default current_date,
  peso_kg numeric(5, 2) check (peso_kg between 0.3 and 400),
  altura_cm numeric(5, 1) check (altura_cm between 20 and 250),
  cintura_cm numeric(5, 1) check (cintura_cm between 10 and 250),
  braco_cm numeric(4, 1) check (braco_cm between 3 and 80),
  observacao text,
  criado_por uuid references auth.users(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now()
);
create index if not exists ges_medidas_paciente on public.ges_medidas (paciente_id, data desc);

create table if not exists public.ges_documentos (
  id uuid primary key default gen_random_uuid(),
  paciente_id uuid not null references public.ges_pacientes(id) on delete restrict,
  tipo text not null default 'outro' check (tipo in ('prescricao', 'pedido_exames', 'exame', 'plano', 'carta', 'relatorio', 'outro')),
  titulo text not null,
  arquivo_nome text,
  caminho text unique,                             -- bucket ges-documentos (privado)
  data date,
  data_precisao text not null default 'dia' check (data_precisao in ('dia', 'mes')),
  conteudo text,                                   -- texto do documento, para ler e buscar sem abrir o arquivo
  tamanho bigint,
  importado boolean not null default false,
  criado_por uuid references auth.users(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now()
);
create index if not exists ges_documentos_paciente on public.ges_documentos (paciente_id, data desc);

do $$ declare t text; begin
  foreach t in array array['ges_pacientes', 'ges_atendimentos', 'ges_anamneses', 'ges_alimentos'] loop
    execute format('drop trigger if exists %I on public.%I', t || '_updated_at', t);
    execute format('create trigger %I before update on public.%I for each row execute function public.update_updated_at_column()', t || '_updated_at', t);
  end loop;
  foreach t in array array['ges_pacientes', 'ges_atendimentos', 'ges_anamneses', 'ges_alimentos', 'ges_medidas', 'ges_documentos'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select, insert, update on public.%I to authenticated', t);
    execute format('drop policy if exists %I on public.%I', t || '_ler', t);
    execute format('create policy %I on public.%I for select to authenticated using (public.ges_pode(auth.uid()))', t || '_ler', t);
    execute format('drop policy if exists %I on public.%I', t || '_criar', t);
    execute format('create policy %I on public.%I for insert to authenticated with check (public.ges_pode(auth.uid()))', t || '_criar', t);
    execute format('drop policy if exists %I on public.%I', t || '_mudar', t);
    execute format('create policy %I on public.%I for update to authenticated using (public.ges_pode(auth.uid())) with check (public.ges_pode(auth.uid()))', t || '_mudar', t);
  end loop;
end $$;
-- a origem importada nunca é reescrita pela tela
revoke update on public.ges_atendimentos from authenticated;
grant update (data, procedimento, evolucao, conduta) on public.ges_atendimentos to authenticated;
revoke update on public.ges_documentos from authenticated;
grant update (tipo, titulo, data, data_precisao) on public.ges_documentos to authenticated;
-- apagar: paciente nunca (só arquivar); registro importado nunca; o resto, quem criou ou a administração
grant delete on public.ges_atendimentos, public.ges_alimentos, public.ges_medidas, public.ges_documentos to authenticated;
drop policy if exists ges_atendimentos_apagar on public.ges_atendimentos;
create policy ges_atendimentos_apagar on public.ges_atendimentos for delete to authenticated
  using (fonte is null and public.ges_pode(auth.uid()) and (criado_por = auth.uid() or public.np_e_admin(auth.uid())));
drop policy if exists ges_documentos_apagar on public.ges_documentos;
create policy ges_documentos_apagar on public.ges_documentos for delete to authenticated
  using (not importado and public.ges_pode(auth.uid()) and (criado_por = auth.uid() or public.np_e_admin(auth.uid())));
drop policy if exists ges_alimentos_apagar on public.ges_alimentos;
create policy ges_alimentos_apagar on public.ges_alimentos for delete to authenticated using (public.ges_pode(auth.uid()));
drop policy if exists ges_medidas_apagar on public.ges_medidas;
create policy ges_medidas_apagar on public.ges_medidas for delete to authenticated using (public.ges_pode(auth.uid()));

-- lista com o resumo do histórico (respeita o RLS de quem consulta)
create or replace view public.ges_pacientes_lista with (security_invoker = true) as
select p.id, p.nome, p.nascimento, p.responsavel, p.telefone, p.telefone_digitos, p.email, p.cidade, p.situacao, p.nao_contatar, p.modalidade,
  p.diagnosticos, p.revisar, p.origem, p.contato_id, p.app_paciente_id, p.arquivado_em, p.created_at,
  h.primeira, h.ultima, h.ultimo_procedimento, coalesce(h.n, 0)::int as registros,
  coalesce(h.so_primeira, false) as so_primeira, k.proxima,
  (select count(*) from public.ges_documentos d where d.paciente_id = p.id)::int as documentos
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
left join lateral (select min(c.inicio) proxima from public.crm_consultas c where c.contato_id = p.contato_id and c.status = 'agendada' and c.inicio >= now()) k on true;
revoke all on public.ges_pacientes_lista from anon;
grant select on public.ges_pacientes_lista to authenticated;

-- consulta marcada (agenda, CRM ou IA) para quem ainda não é paciente: cria o cadastro, ou liga ao que já existe
-- (mesmo nome E mesmo telefone; na dúvida cria outro e avisa, nunca mistura duas pessoas)
create or replace function public.ges_paciente_da_consulta() returns trigger
  language plpgsql security definer set search_path = public as $$
declare c public.crm_contatos; achado uuid; quem text; dig text;
begin
  if exists (select 1 from ges_pacientes where contato_id = new.contato_id) then return new; end if;
  select * into c from crm_contatos where id = new.contato_id;
  if c.id is null then return new; end if;
  quem := coalesce(nullif(trim(c.crianca_nome), ''), c.nome);
  dig := right(regexp_replace(coalesce(c.telefone, ''), '\D', '', 'g'), 8);
  if length(dig) = 8 then
    select id into achado from ges_pacientes where contato_id is null and arquivado_em is null and ges_norm(nome) = ges_norm(quem) and right(telefone_digitos, 8) = dig limit 1;
  end if;
  if achado is not null then
    update ges_pacientes set contato_id = c.id where id = achado;
  else
    insert into ges_pacientes (nome, nascimento, responsavel, telefone, email, cidade, modalidade, motivo, origem, contato_id, criado_por, revisar)
    values (left(quem, 160), c.crianca_nascimento, case when nullif(trim(c.crianca_nome), '') is not null then c.nome end, c.telefone, c.email, c.cidade, c.modalidade, coalesce(c.queixa, c.triagem_resumo), 'crm', c.id, null,
      case when length(dig) = 8 and exists (select 1 from ges_pacientes where right(telefone_digitos, 8) = dig)
        then array['Já existe paciente com este telefone: confira se é a mesma pessoa ou um irmão.'] else '{}'::text[] end);
  end if;
  return new;
end $$;
drop trigger if exists ges_paciente_da_consulta on public.crm_consultas;
create trigger ges_paciente_da_consulta after insert on public.crm_consultas for each row execute function public.ges_paciente_da_consulta();

-- liga o paciente a um contato do CRM (para marcar consulta): usa o contato que já existe ou cria um na primeira etapa
create or replace function public.ges_ligar_ao_crm(_paciente uuid) returns uuid
  language plpgsql security definer set search_path = public as $$
declare p public.ges_pacientes; ct uuid; f uuid; e uuid; dig text; pos double precision;
begin
  if not public.ges_pode(auth.uid()) then raise exception 'sem permissão'; end if;
  select * into p from ges_pacientes where id = _paciente for update;
  if p.id is null then raise exception 'paciente não encontrado'; end if;
  if p.contato_id is not null then return p.contato_id; end if;
  dig := right(p.telefone_digitos, 8);
  if length(dig) = 8 then
    select c.id into ct from crm_contatos c
    where right(regexp_replace(coalesce(c.telefone, ''), '\D', '', 'g'), 8) = dig and ges_norm(coalesce(nullif(trim(c.crianca_nome), ''), c.nome)) = ges_norm(p.nome)
      and not exists (select 1 from ges_pacientes x where x.contato_id = c.id) limit 1;
  end if;
  if ct is null then
    select id into f from crm_funis where not arquivado order by padrao desc, ordem limit 1;
    select id into e from crm_etapas where funil_id = f order by ordem limit 1;
    select coalesce(max(posicao), 0) + 1000 into pos from crm_contatos where etapa_id = e;
    insert into crm_contatos (nome, crianca_nome, crianca_nascimento, telefone, email, cidade, funil_id, etapa_id, posicao)
    values (left(coalesce(nullif(trim(p.responsavel), ''), p.nome), 120), case when nullif(trim(p.responsavel), '') is not null then left(p.nome, 120) end, p.nascimento, p.telefone, p.email, p.cidade, f, e, pos)
    returning id into ct;
  end if;
  update ges_pacientes set contato_id = ct where id = p.id;
  return ct;
end $$;
revoke all on function public.ges_ligar_ao_crm(uuid) from public, anon;
grant execute on function public.ges_ligar_ao_crm(uuid) to authenticated;

insert into storage.buckets (id, name, public, file_size_limit) values ('ges-documentos', 'ges-documentos', false, 52428800) on conflict (id) do nothing;
drop policy if exists ges_doc_arq_ler on storage.objects;
create policy ges_doc_arq_ler on storage.objects for select to authenticated using (bucket_id = 'ges-documentos' and public.ges_pode(auth.uid()));
drop policy if exists ges_doc_arq_incluir on storage.objects;
create policy ges_doc_arq_incluir on storage.objects for insert to authenticated with check (bucket_id = 'ges-documentos' and public.ges_pode(auth.uid()));
drop policy if exists ges_doc_arq_apagar on storage.objects;
create policy ges_doc_arq_apagar on storage.objects for delete to authenticated
  using (bucket_id = 'ges-documentos' and public.ges_pode(auth.uid()) and (owner = auth.uid() or public.np_e_admin(auth.uid()))
    and not exists (select 1 from public.ges_documentos d where d.caminho = storage.objects.name and d.importado)
    and split_part(name, '/', 1) <> '_origem');
