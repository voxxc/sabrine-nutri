-- NeuroPaladar (neuropaladar.vouti.com.br) — terapia alimentar infantil (Nutri Sabrine).
-- Papéis: admin (dona da plataforma: cria contas e mexe em tudo), equipe (edita a biblioteca),
-- profissional (nutricionista: pacientes e planos), familia (responsáveis, entram por convite).
-- Pronto para várias profissionais desde já; lança só com a Sabrine.
-- As regras de acesso usam funções SECURITY DEFINER para não haver recursão de RLS entre tabelas.

-- ======================================================================= perfis
create table if not exists public.np_perfis (
  user_id uuid primary key references auth.users(id) on delete cascade,
  papel text not null check (papel in ('admin', 'equipe', 'profissional', 'familia')),
  nome text not null check (length(nome) between 2 and 120),
  email text,
  telefone text,
  registro_profissional text,            -- CRN da nutricionista
  status text not null default 'ativo' check (status in ('ativo', 'bloqueado')),
  aceite_termo_em timestamptz,
  criado_por uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create or replace function public.np_papel(_uid uuid) returns text
language sql stable security definer set search_path = public as $$
  select papel from public.np_perfis where user_id = _uid and status = 'ativo'
$$;
create or replace function public.np_e_ativo(_uid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.np_papel(_uid) is not null
$$;
create or replace function public.np_e_admin(_uid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(public.np_papel(_uid) = 'admin', false)
$$;
create or replace function public.np_e_equipe(_uid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(public.np_papel(_uid) in ('admin', 'equipe'), false)
$$;
-- a admin também atende (a Sabrine pode ser admin e nutricionista ao mesmo tempo)
create or replace function public.np_e_profissional(_uid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(public.np_papel(_uid) in ('admin', 'profissional'), false)
$$;

-- ======================================================================= taxonomias
create table if not exists public.np_objetivos (
  id uuid primary key default gen_random_uuid(),
  nome text not null unique,
  descricao text,
  ordem int not null default 0
);

create table if not exists public.np_categorias (
  id uuid primary key default gen_random_uuid(),
  tipo text not null check (tipo in ('estrategia', 'receita', 'video', 'mesa', 'atividade')),
  nome text not null,
  ordem int not null default 0,
  unique (tipo, nome)
);

-- Escada de aproximação. profissional_id nulo = escada padrão; cada nutri pode ter a sua.
create table if not exists public.np_degraus (
  id uuid primary key default gen_random_uuid(),
  profissional_id uuid references auth.users(id) on delete cascade,
  ordem int not null check (ordem between 1 and 12),
  nome text not null,
  descricao text
);
create unique index if not exists np_degraus_padrao_uidx on public.np_degraus (ordem) where profissional_id is null;
create unique index if not exists np_degraus_prof_uidx on public.np_degraus (profissional_id, ordem) where profissional_id is not null;

-- ======================================================================= biblioteca
create table if not exists public.np_conteudos (
  id uuid primary key default gen_random_uuid(),
  tipo text not null check (tipo in ('estrategia', 'receita', 'video', 'mesa', 'atividade')),
  titulo text not null check (length(titulo) between 2 and 200),
  resumo text,
  corpo text,                              -- texto da orientação (markdown simples)
  capa_path text,                          -- caminho no bucket np-midia
  video_path text,                         -- MP4 no bucket (ou referência externa no futuro)
  video_duracao_seg int,
  imagens text[] not null default '{}',
  categoria_id uuid references public.np_categorias(id) on delete set null,
  faixa_min_meses int check (faixa_min_meses >= 0),
  faixa_max_meses int check (faixa_max_meses >= 0),
  texturas text[] not null default '{}'
    check (texturas <@ array['crocante', 'macio', 'umido', 'seco', 'pastoso', 'liquido']::text[]),
  publicado boolean not null default false,
  restrito boolean not null default false, -- true = só para pacientes liberados
  criado_por uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists np_conteudos_tipo_idx on public.np_conteudos (tipo, publicado);

create table if not exists public.np_conteudo_objetivos (
  conteudo_id uuid not null references public.np_conteudos(id) on delete cascade,
  objetivo_id uuid not null references public.np_objetivos(id) on delete cascade,
  primary key (conteudo_id, objetivo_id)
);

create table if not exists public.np_receitas (
  conteudo_id uuid primary key references public.np_conteudos(id) on delete cascade,
  ingredientes jsonb not null default '[]'::jsonb,   -- [{item, quantidade, unidade}]
  preparo jsonb not null default '[]'::jsonb,        -- ["passo", ...]
  rendimento text,
  porcao text,
  nutricional jsonb,                                 -- {kcal, proteina_g, ...} quando houver
  substituicoes text,
  como_apresentar text,
  adaptacoes_textura text,
  alergenos text[] not null default '{}'
    check (alergenos <@ array['leite', 'ovo', 'trigo', 'gluten', 'soja', 'amendoim', 'castanhas', 'peixe', 'crustaceos', 'gergelim']::text[]),
  idade_minima_meses int check (idade_minima_meses >= 0),
  cuidados text
);

-- ======================================================================= pacientes e famílias
create table if not exists public.np_pacientes (
  id uuid primary key default gen_random_uuid(),
  profissional_id uuid not null references auth.users(id) on delete restrict,
  nome text not null check (length(nome) between 1 and 120),
  nascimento date,
  alergias text[] not null default '{}',
  texturas_aceitas text[] not null default '{}',
  texturas_recusadas text[] not null default '{}',
  observacoes text,
  ativo boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists np_pacientes_prof_idx on public.np_pacientes (profissional_id);

create table if not exists public.np_vinculos (
  paciente_id uuid not null references public.np_pacientes(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  parentesco text,
  created_at timestamptz not null default now(),
  primary key (paciente_id, user_id)
);
create index if not exists np_vinculos_user_idx on public.np_vinculos (user_id);

-- Convite por link. Guardamos só o hash (sha256) do token; o link completo aparece uma vez.
create table if not exists public.np_convites (
  token_hash text primary key,
  paciente_id uuid not null references public.np_pacientes(id) on delete cascade,
  criado_por uuid not null references auth.users(id) on delete cascade,
  nome_sugerido text,
  expira_em timestamptz not null default (now() + interval '14 days'),
  usado_em timestamptz,
  usado_por uuid references auth.users(id) on delete set null,
  revogado_em timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists np_convites_paciente_idx on public.np_convites (paciente_id);

create table if not exists public.np_conteudo_liberacoes (
  conteudo_id uuid not null references public.np_conteudos(id) on delete cascade,
  paciente_id uuid not null references public.np_pacientes(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (conteudo_id, paciente_id)
);

-- ======================================================================= planos e registros
create table if not exists public.np_planos (
  id uuid primary key default gen_random_uuid(),
  paciente_id uuid not null references public.np_pacientes(id) on delete cascade,
  profissional_id uuid not null references auth.users(id) on delete restrict,
  titulo text not null check (length(titulo) between 2 and 160),
  objetivo text,
  inicio date,
  fim date,
  status text not null default 'rascunho' check (status in ('rascunho', 'enviado', 'arquivado')),
  enviado_em timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists np_planos_paciente_idx on public.np_planos (paciente_id, status);

create table if not exists public.np_plano_itens (
  id uuid primary key default gen_random_uuid(),
  plano_id uuid not null references public.np_planos(id) on delete cascade,
  conteudo_id uuid not null references public.np_conteudos(id) on delete restrict,
  ordem int not null default 0,
  nota text,
  frequencia text,
  created_at timestamptz not null default now()
);
create index if not exists np_plano_itens_plano_idx on public.np_plano_itens (plano_id, ordem);

create table if not exists public.np_registros (
  id uuid primary key default gen_random_uuid(),
  plano_item_id uuid not null references public.np_plano_itens(id) on delete cascade,
  paciente_id uuid not null references public.np_pacientes(id) on delete cascade,
  autor_id uuid not null references auth.users(id) on delete cascade,
  tipo text not null default 'registro' check (tipo in ('registro', 'visto')),
  data date not null default current_date,
  feito boolean not null default true,
  degrau int check (degrau between 1 and 12),
  alimento text check (length(alimento) <= 120),
  comentario text check (length(comentario) <= 2000),
  foto_path text,
  created_at timestamptz not null default now()
);
create index if not exists np_registros_paciente_idx on public.np_registros (paciente_id, data desc);

-- ======================================================================= updated_at
drop trigger if exists np_perfis_updated_at on public.np_perfis;
create trigger np_perfis_updated_at before update on public.np_perfis for each row execute function public.update_updated_at_column();
drop trigger if exists np_conteudos_updated_at on public.np_conteudos;
create trigger np_conteudos_updated_at before update on public.np_conteudos for each row execute function public.update_updated_at_column();
drop trigger if exists np_pacientes_updated_at on public.np_pacientes;
create trigger np_pacientes_updated_at before update on public.np_pacientes for each row execute function public.update_updated_at_column();
drop trigger if exists np_planos_updated_at on public.np_planos;
create trigger np_planos_updated_at before update on public.np_planos for each row execute function public.update_updated_at_column();

-- ======================================================================= funções de acesso
create or replace function public.np_profissional_do_paciente(_paciente uuid, _uid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.np_pacientes where id = _paciente and profissional_id = _uid)
$$;
create or replace function public.np_familia_do_paciente(_paciente uuid, _uid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.np_vinculos where paciente_id = _paciente and user_id = _uid)
$$;
create or replace function public.np_pode_ver_paciente(_paciente uuid, _uid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.np_e_ativo(_uid) and (
    public.np_e_admin(_uid)
    or public.np_profissional_do_paciente(_paciente, _uid)
    or public.np_familia_do_paciente(_paciente, _uid))
$$;
-- quem pode editar o paciente/plano: a nutricionista dona ou a admin
create or replace function public.np_cuida_do_paciente(_paciente uuid, _uid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.np_e_admin(_uid)
    or (public.np_e_profissional(_uid) and public.np_profissional_do_paciente(_paciente, _uid))
$$;
create or replace function public.np_pode_ver_plano(_plano uuid, _uid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.np_planos p
    where p.id = _plano and (
      public.np_cuida_do_paciente(p.paciente_id, _uid)
      or (p.status = 'enviado' and public.np_e_ativo(_uid) and public.np_familia_do_paciente(p.paciente_id, _uid))))
$$;
create or replace function public.np_cuida_do_plano(_plano uuid, _uid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.np_planos p where p.id = _plano and public.np_cuida_do_paciente(p.paciente_id, _uid))
$$;
-- a família vê só o conteúdo que está num plano enviado do seu filho, ou liberado para ele
create or replace function public.np_pode_ver_conteudo(_conteudo uuid, _uid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.np_e_equipe(_uid)
    or (public.np_e_profissional(_uid) and exists (select 1 from public.np_conteudos c where c.id = _conteudo and c.publicado))
    or (public.np_e_ativo(_uid) and exists (
          select 1 from public.np_plano_itens i
          join public.np_planos p on p.id = i.plano_id and p.status = 'enviado'
          join public.np_vinculos v on v.paciente_id = p.paciente_id and v.user_id = _uid
          where i.conteudo_id = _conteudo))
    or (public.np_e_ativo(_uid) and exists (
          select 1 from public.np_conteudo_liberacoes l
          join public.np_vinculos v on v.paciente_id = l.paciente_id and v.user_id = _uid
          where l.conteudo_id = _conteudo))
$$;
-- a nutricionista enxerga o perfil das famílias dos próprios pacientes
create or replace function public.np_profissional_ve_familia(_familia uuid, _uid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.np_vinculos v join public.np_pacientes p on p.id = v.paciente_id
    where v.user_id = _familia and p.profissional_id = _uid)
$$;
-- caminho do bucket "registros/<paciente_id>/arquivo" -> paciente_id (ou nulo se mal formado)
create or replace function public.np_paciente_do_caminho(_nome text) returns uuid
language sql immutable as $$
  select case when split_part(_nome, '/', 1) = 'registros'
               and split_part(_nome, '/', 2) ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
              then split_part(_nome, '/', 2)::uuid end
$$;

-- ======================================================================= RLS
alter table public.np_perfis enable row level security;
alter table public.np_objetivos enable row level security;
alter table public.np_categorias enable row level security;
alter table public.np_degraus enable row level security;
alter table public.np_conteudos enable row level security;
alter table public.np_conteudo_objetivos enable row level security;
alter table public.np_receitas enable row level security;
alter table public.np_pacientes enable row level security;
alter table public.np_vinculos enable row level security;
alter table public.np_convites enable row level security;
alter table public.np_conteudo_liberacoes enable row level security;
alter table public.np_planos enable row level security;
alter table public.np_plano_itens enable row level security;
alter table public.np_registros enable row level security;

-- perfis: cada um vê o seu; a admin vê todos; a nutri vê as famílias dos pacientes dela.
-- Criar conta e mudar papel/status só pela função np-contas (service role) ou pela admin.
drop policy if exists np_perfis_select on public.np_perfis;
create policy np_perfis_select on public.np_perfis for select to authenticated
  using (user_id = auth.uid() or public.np_e_admin(auth.uid()) or public.np_profissional_ve_familia(user_id, auth.uid()));
drop policy if exists np_perfis_update on public.np_perfis;
create policy np_perfis_update on public.np_perfis for update to authenticated
  using (public.np_e_admin(auth.uid())) with check (public.np_e_admin(auth.uid()));

-- taxonomias: todo usuário ativo lê; a equipe edita
drop policy if exists np_objetivos_select on public.np_objetivos;
create policy np_objetivos_select on public.np_objetivos for select to authenticated using (public.np_e_ativo(auth.uid()));
drop policy if exists np_objetivos_write on public.np_objetivos;
create policy np_objetivos_write on public.np_objetivos for all to authenticated
  using (public.np_e_equipe(auth.uid())) with check (public.np_e_equipe(auth.uid()));
drop policy if exists np_categorias_select on public.np_categorias;
create policy np_categorias_select on public.np_categorias for select to authenticated using (public.np_e_ativo(auth.uid()));
drop policy if exists np_categorias_write on public.np_categorias;
create policy np_categorias_write on public.np_categorias for all to authenticated
  using (public.np_e_equipe(auth.uid())) with check (public.np_e_equipe(auth.uid()));
drop policy if exists np_degraus_select on public.np_degraus;
create policy np_degraus_select on public.np_degraus for select to authenticated using (public.np_e_ativo(auth.uid()));
drop policy if exists np_degraus_write on public.np_degraus;
create policy np_degraus_write on public.np_degraus for all to authenticated
  using ((profissional_id is null and public.np_e_equipe(auth.uid())) or (profissional_id = auth.uid() and public.np_e_profissional(auth.uid())))
  with check ((profissional_id is null and public.np_e_equipe(auth.uid())) or (profissional_id = auth.uid() and public.np_e_profissional(auth.uid())));

-- biblioteca
drop policy if exists np_conteudos_select on public.np_conteudos;
create policy np_conteudos_select on public.np_conteudos for select to authenticated using (public.np_pode_ver_conteudo(id, auth.uid()));
drop policy if exists np_conteudos_write on public.np_conteudos;
create policy np_conteudos_write on public.np_conteudos for all to authenticated
  using (public.np_e_equipe(auth.uid())) with check (public.np_e_equipe(auth.uid()));
drop policy if exists np_receitas_select on public.np_receitas;
create policy np_receitas_select on public.np_receitas for select to authenticated using (public.np_pode_ver_conteudo(conteudo_id, auth.uid()));
drop policy if exists np_receitas_write on public.np_receitas;
create policy np_receitas_write on public.np_receitas for all to authenticated
  using (public.np_e_equipe(auth.uid())) with check (public.np_e_equipe(auth.uid()));
drop policy if exists np_conteudo_objetivos_select on public.np_conteudo_objetivos;
create policy np_conteudo_objetivos_select on public.np_conteudo_objetivos for select to authenticated using (public.np_e_ativo(auth.uid()));
drop policy if exists np_conteudo_objetivos_write on public.np_conteudo_objetivos;
create policy np_conteudo_objetivos_write on public.np_conteudo_objetivos for all to authenticated
  using (public.np_e_equipe(auth.uid())) with check (public.np_e_equipe(auth.uid()));
drop policy if exists np_liberacoes_select on public.np_conteudo_liberacoes;
create policy np_liberacoes_select on public.np_conteudo_liberacoes for select to authenticated
  using (public.np_e_equipe(auth.uid()) or public.np_pode_ver_paciente(paciente_id, auth.uid()));
drop policy if exists np_liberacoes_write on public.np_conteudo_liberacoes;
create policy np_liberacoes_write on public.np_conteudo_liberacoes for all to authenticated
  using (public.np_e_equipe(auth.uid()) or public.np_cuida_do_paciente(paciente_id, auth.uid()))
  with check (public.np_e_equipe(auth.uid()) or public.np_cuida_do_paciente(paciente_id, auth.uid()));

-- pacientes
drop policy if exists np_pacientes_select on public.np_pacientes;
create policy np_pacientes_select on public.np_pacientes for select to authenticated using (public.np_pode_ver_paciente(id, auth.uid()));
drop policy if exists np_pacientes_insert on public.np_pacientes;
create policy np_pacientes_insert on public.np_pacientes for insert to authenticated
  with check ((profissional_id = auth.uid() and public.np_e_profissional(auth.uid())) or public.np_e_admin(auth.uid()));
drop policy if exists np_pacientes_update on public.np_pacientes;
create policy np_pacientes_update on public.np_pacientes for update to authenticated
  using (public.np_cuida_do_paciente(id, auth.uid())) with check (public.np_cuida_do_paciente(id, auth.uid()));
drop policy if exists np_pacientes_delete on public.np_pacientes;
create policy np_pacientes_delete on public.np_pacientes for delete to authenticated using (public.np_cuida_do_paciente(id, auth.uid()));

-- vínculos e convites: criados só pela função np-contas; a nutri vê e revoga
drop policy if exists np_vinculos_select on public.np_vinculos;
create policy np_vinculos_select on public.np_vinculos for select to authenticated
  using (user_id = auth.uid() or public.np_cuida_do_paciente(paciente_id, auth.uid()));
drop policy if exists np_vinculos_delete on public.np_vinculos;
create policy np_vinculos_delete on public.np_vinculos for delete to authenticated using (public.np_cuida_do_paciente(paciente_id, auth.uid()));
drop policy if exists np_convites_select on public.np_convites;
create policy np_convites_select on public.np_convites for select to authenticated using (public.np_cuida_do_paciente(paciente_id, auth.uid()));
drop policy if exists np_convites_update on public.np_convites;
create policy np_convites_update on public.np_convites for update to authenticated
  using (public.np_cuida_do_paciente(paciente_id, auth.uid())) with check (public.np_cuida_do_paciente(paciente_id, auth.uid()));

-- planos
drop policy if exists np_planos_select on public.np_planos;
create policy np_planos_select on public.np_planos for select to authenticated using (public.np_pode_ver_plano(id, auth.uid()));
drop policy if exists np_planos_write on public.np_planos;
create policy np_planos_write on public.np_planos for all to authenticated
  using (public.np_cuida_do_paciente(paciente_id, auth.uid())) with check (public.np_cuida_do_paciente(paciente_id, auth.uid()));
drop policy if exists np_plano_itens_select on public.np_plano_itens;
create policy np_plano_itens_select on public.np_plano_itens for select to authenticated using (public.np_pode_ver_plano(plano_id, auth.uid()));
drop policy if exists np_plano_itens_write on public.np_plano_itens;
create policy np_plano_itens_write on public.np_plano_itens for all to authenticated
  using (public.np_cuida_do_plano(plano_id, auth.uid())) with check (public.np_cuida_do_plano(plano_id, auth.uid()));

-- registros: quem vê a criança lê; quem registra é a família (ou a nutri, na consulta)
drop policy if exists np_registros_select on public.np_registros;
create policy np_registros_select on public.np_registros for select to authenticated using (public.np_pode_ver_paciente(paciente_id, auth.uid()));
drop policy if exists np_registros_insert on public.np_registros;
create policy np_registros_insert on public.np_registros for insert to authenticated
  with check (
    autor_id = auth.uid()
    and public.np_pode_ver_paciente(paciente_id, auth.uid())
    and exists (select 1 from public.np_plano_itens i join public.np_planos p on p.id = i.plano_id
                where i.id = plano_item_id and p.paciente_id = np_registros.paciente_id
                  and public.np_pode_ver_plano(p.id, auth.uid())));
drop policy if exists np_registros_update on public.np_registros;
create policy np_registros_update on public.np_registros for update to authenticated
  using (autor_id = auth.uid()) with check (autor_id = auth.uid());
drop policy if exists np_registros_delete on public.np_registros;
create policy np_registros_delete on public.np_registros for delete to authenticated using (autor_id = auth.uid());

grant select, insert, update, delete on
  public.np_perfis, public.np_objetivos, public.np_categorias, public.np_degraus, public.np_conteudos,
  public.np_conteudo_objetivos, public.np_receitas, public.np_pacientes, public.np_vinculos, public.np_convites,
  public.np_conteudo_liberacoes, public.np_planos, public.np_plano_itens, public.np_registros
  to authenticated;
grant execute on function
  public.np_papel(uuid), public.np_e_ativo(uuid), public.np_e_admin(uuid), public.np_e_equipe(uuid),
  public.np_e_profissional(uuid), public.np_profissional_do_paciente(uuid, uuid), public.np_familia_do_paciente(uuid, uuid),
  public.np_pode_ver_paciente(uuid, uuid), public.np_cuida_do_paciente(uuid, uuid), public.np_pode_ver_plano(uuid, uuid),
  public.np_cuida_do_plano(uuid, uuid), public.np_pode_ver_conteudo(uuid, uuid), public.np_profissional_ve_familia(uuid, uuid),
  public.np_paciente_do_caminho(text)
  to authenticated;

-- ======================================================================= arquivos (bucket privado)
-- biblioteca/<conteudo>/arquivo  -> qualquer usuário ativo lê; a equipe envia
-- registros/<paciente>/arquivo   -> quem vê a criança lê e envia; apaga quem enviou ou a nutri
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('np-midia', 'np-midia', false, 52428800, array['image/jpeg', 'image/png', 'image/webp', 'video/mp4'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists np_midia_select on storage.objects;
create policy np_midia_select on storage.objects for select to authenticated using (
  bucket_id = 'np-midia' and (
    (split_part(name, '/', 1) = 'biblioteca' and public.np_e_ativo(auth.uid()))
    or (public.np_paciente_do_caminho(name) is not null and public.np_pode_ver_paciente(public.np_paciente_do_caminho(name), auth.uid()))));
drop policy if exists np_midia_insert on storage.objects;
create policy np_midia_insert on storage.objects for insert to authenticated with check (
  bucket_id = 'np-midia' and (
    (split_part(name, '/', 1) = 'biblioteca' and public.np_e_equipe(auth.uid()))
    or (public.np_paciente_do_caminho(name) is not null and public.np_pode_ver_paciente(public.np_paciente_do_caminho(name), auth.uid()))));
drop policy if exists np_midia_update on storage.objects;
create policy np_midia_update on storage.objects for update to authenticated using (
  bucket_id = 'np-midia' and split_part(name, '/', 1) = 'biblioteca' and public.np_e_equipe(auth.uid()));
drop policy if exists np_midia_delete on storage.objects;
create policy np_midia_delete on storage.objects for delete to authenticated using (
  bucket_id = 'np-midia' and (
    (split_part(name, '/', 1) = 'biblioteca' and public.np_e_equipe(auth.uid()))
    or (public.np_paciente_do_caminho(name) is not null
        and (owner = auth.uid() or public.np_cuida_do_paciente(public.np_paciente_do_caminho(name), auth.uid())))));

-- ======================================================================= dados iniciais
insert into public.np_objetivos (nome, descricao, ordem) values
  ('Apresentar alimentos novos', 'Como oferecer um alimento que a criança ainda não conhece.', 1),
  ('Aproximação gradual', 'Avançar um degrau de cada vez, do olhar ao comer.', 2),
  ('Alimento ponte', 'Usar o que já é aceito como caminho para o novo.', 3),
  ('Tolerância a texturas', 'Crocante, macio, úmido, seco, pastoso.', 4),
  ('Exploração sensorial', 'Explorar o alimento com os olhos, as mãos e o olfato.', 5),
  ('Ampliar o repertório', 'Aumentar a variedade de alimentos aceitos.', 6),
  ('Brincadeiras e culinária', 'Participar do preparo e brincar com o alimento.', 7),
  ('Rotina alimentar', 'Horários, ambiente e previsibilidade das refeições.', 8),
  ('Refeição sem pressão', 'O que dizer e o que evitar durante as refeições.', 9),
  ('Fortificação alimentar', 'Mais nutrientes sem aumentar muito o volume.', 10),
  ('Organização à mesa', 'Postura, cadeira, prato e apresentação.', 11)
on conflict (nome) do nothing;

insert into public.np_categorias (tipo, nome, ordem) values
  ('receita', 'Café da manhã', 1), ('receita', 'Lanches', 2), ('receita', 'Almoço', 3), ('receita', 'Jantar', 4),
  ('receita', 'Sobremesas', 5), ('receita', 'Bolos e muffins', 6), ('receita', 'Panquecas', 7),
  ('receita', 'Preparações proteicas', 8), ('receita', 'Preparações com vegetais', 9),
  ('receita', 'Enriquecidas nutricionalmente', 10), ('receita', 'Por faixa etária', 11),
  ('receita', 'Alergias e intolerâncias', 12),
  ('video', 'Fortificação alimentar', 1), ('video', 'Estratégias de apresentação', 2),
  ('video', 'Interação com o alimento', 3), ('video', 'Rotina das refeições', 4),
  ('mesa', 'Posicionamento da criança', 1), ('mesa', 'Cadeira e apoio dos pés', 2), ('mesa', 'Pratos e talheres', 3),
  ('mesa', 'Apresentação e quantidade', 4), ('mesa', 'Ambiente e distrações', 5), ('mesa', 'Rotina e previsibilidade', 6)
on conflict (tipo, nome) do nothing;

insert into public.np_degraus (profissional_id, ordem, nome, descricao)
select null, v.ordem, v.nome, v.descricao from (values
  (1, 'Olhar', 'Aceitou o alimento no mesmo ambiente, sem pedir para tirar.'),
  (2, 'Tocar', 'Pegou, apertou ou empurrou o alimento com a mão ou o talher.'),
  (3, 'Cheirar', 'Levou perto do nariz e sentiu o cheiro.'),
  (4, 'Lamber', 'Encostou nos lábios ou deu uma lambida.'),
  (5, 'Provar', 'Colocou na boca, mesmo que tenha tirado em seguida.'),
  (6, 'Mastigar', 'Mordeu e mastigou um pedaço.'),
  (7, 'Comer', 'Comeu a porção oferecida.')
) as v(ordem, nome, descricao)
where not exists (select 1 from public.np_degraus where profissional_id is null);

-- admin inicial (conta da Vouti); a Sabrine e as demais contas são criadas pela tela "Profissionais"
insert into public.np_perfis (user_id, papel, nome, email)
select id, 'admin', 'Equipe Vouti', email from auth.users where email = 'contato@vouti.com.br'
on conflict (user_id) do update set papel = 'admin', status = 'ativo';
