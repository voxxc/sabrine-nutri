-- Fotografia do esquema do NeuroPaladar como está em produção (banco do Vouti), tirada em 12/12/2026.
-- Só para CONFERÊNCIA depois da migração (comparar com o banco novo). Não rodar: quem cria o banco são as migrations.

-- ===== Funções np_* =====
CREATE OR REPLACE FUNCTION public.np_cuida_do_paciente(_paciente uuid, _uid uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select public.np_e_admin(_uid)
    or (public.np_e_profissional(_uid) and public.np_profissional_do_paciente(_paciente, _uid))
$function$
;

CREATE OR REPLACE FUNCTION public.np_cuida_do_plano(_plano uuid, _uid uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select exists (select 1 from public.np_planos p where p.id = _plano and public.np_cuida_do_paciente(p.paciente_id, _uid))
$function$
;

CREATE OR REPLACE FUNCTION public.np_e_admin(_uid uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select coalesce(public.np_papel(_uid) = 'admin', false)
$function$
;

CREATE OR REPLACE FUNCTION public.np_e_ativo(_uid uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select public.np_papel(_uid) is not null
$function$
;

CREATE OR REPLACE FUNCTION public.np_e_equipe(_uid uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select coalesce(public.np_papel(_uid) in ('admin', 'equipe'), false)
$function$
;

CREATE OR REPLACE FUNCTION public.np_e_profissional(_uid uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select coalesce(public.np_papel(_uid) in ('admin', 'profissional'), false)
$function$
;

CREATE OR REPLACE FUNCTION public.np_familia_do_paciente(_paciente uuid, _uid uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select exists (select 1 from public.np_vinculos where paciente_id = _paciente and user_id = _uid)
$function$
;

CREATE OR REPLACE FUNCTION public.np_nome_profissional(_paciente uuid)
 RETURNS text
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select pf.nome from public.np_pacientes p join public.np_perfis pf on pf.user_id = p.profissional_id
  where p.id = _paciente and public.np_pode_ver_paciente(_paciente, auth.uid())
$function$
;

CREATE OR REPLACE FUNCTION public.np_paciente_do_caminho(_nome text)
 RETURNS uuid
 LANGUAGE sql
 IMMUTABLE
AS $function$
  select case when split_part(_nome, '/', 1) = 'registros'
               and split_part(_nome, '/', 2) ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
              then split_part(_nome, '/', 2)::uuid end
$function$
;

CREATE OR REPLACE FUNCTION public.np_papel(_uid uuid)
 RETURNS text
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select papel from public.np_perfis where user_id = _uid and status = 'ativo'
$function$
;

CREATE OR REPLACE FUNCTION public.np_pode_ver_conteudo(_conteudo uuid, _uid uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
$function$
;

CREATE OR REPLACE FUNCTION public.np_pode_ver_paciente(_paciente uuid, _uid uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select public.np_e_ativo(_uid) and (
    public.np_e_admin(_uid)
    or public.np_profissional_do_paciente(_paciente, _uid)
    or public.np_familia_do_paciente(_paciente, _uid))
$function$
;

CREATE OR REPLACE FUNCTION public.np_pode_ver_plano(_plano uuid, _uid uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select exists (
    select 1 from public.np_planos p
    where p.id = _plano and (
      public.np_cuida_do_paciente(p.paciente_id, _uid)
      or (p.status = 'enviado' and public.np_e_ativo(_uid) and public.np_familia_do_paciente(p.paciente_id, _uid))))
$function$
;

CREATE OR REPLACE FUNCTION public.np_pontos(_paciente uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  with c as (
    select
      (select count(*) from np_registros where paciente_id = _paciente) as registros,
      (select count(*) from np_registros where paciente_id = _paciente and (foto_path is not null or video_path is not null)) as com_midia,
      (select count(*) from np_realizacoes where paciente_id = _paciente) as atividades,
      (select count(*) from np_alimentos where paciente_id = _paciente and situacao = 'seguro' and vezes_comeu >= 3) as seguros,
      (select count(*) from np_planos p join np_alimentos a on a.id = p.alimento_id
         where p.paciente_id = _paciente and p.degrau_meta is not null and a.degrau >= p.degrau_meta) as metas,
      (select count(*) from np_registros where paciente_id = _paciente and data >= current_date - 6) as reg_semana,
      (select count(*) from np_registros where paciente_id = _paciente and data >= current_date - 6 and (foto_path is not null or video_path is not null)) as midia_semana,
      (select count(*) from np_realizacoes where paciente_id = _paciente and data >= current_date - 6) as ativ_semana
  )
  select case when not public.np_pode_ver_paciente(_paciente, auth.uid()) then null else jsonb_build_object(
    'registros', registros, 'com_midia', com_midia, 'atividades', atividades, 'seguros', seguros, 'metas', metas,
    'total', registros * 10 + com_midia * 5 + atividades * 5 + metas * 30 + seguros * 50,
    'semana', reg_semana * 10 + midia_semana * 5 + ativ_semana * 5
  ) end from c
$function$
;

CREATE OR REPLACE FUNCTION public.np_profissional_do_paciente(_paciente uuid, _uid uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select exists (select 1 from public.np_pacientes where id = _paciente and profissional_id = _uid)
$function$
;

CREATE OR REPLACE FUNCTION public.np_profissional_ve_familia(_familia uuid, _uid uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select exists (
    select 1 from public.np_vinculos v join public.np_pacientes p on p.id = v.paciente_id
    where v.user_id = _familia and p.profissional_id = _uid)
$function$
;

CREATE OR REPLACE FUNCTION public.np_registro_avanca()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  _alim uuid;
  _topo int;
begin
  if new.degrau is null or new.plano_id is null then return new; end if;
  select alimento_id into _alim from public.np_planos where id = new.plano_id and paciente_id = new.paciente_id;
  if _alim is null then return new; end if;
  select coalesce(max(ordem), 7) into _topo from public.np_degraus where profissional_id is null;
  update public.np_alimentos a set
    degrau = greatest(a.degrau, new.degrau),
    vezes_comeu = a.vezes_comeu + case when new.degrau >= _topo then 1 else 0 end,
    situacao = case
      when a.situacao <> 'seguro' and new.degrau >= _topo and a.vezes_comeu + 1 >= 3 then 'seguro'
      when a.situacao = 'recusa' then 'aquecimento'
      else a.situacao end,
    seguro_em = case
      when a.situacao <> 'seguro' and new.degrau >= _topo and a.vezes_comeu + 1 >= 3 then now()
      else a.seguro_em end
  where a.id = _alim;
  return new;
end $function$
;

-- ===== Tabelas, índices, triggers e policies (pg_dump --schema-only -t public.np_*) =====
--
-- PostgreSQL database dump
--


-- Dumped from database version 17.6
-- Dumped by pg_dump version 17.6




--
-- Name: np_alimentos; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.np_alimentos (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    paciente_id uuid NOT NULL,
    nome text NOT NULL,
    situacao text DEFAULT 'aquecimento'::text NOT NULL,
    degrau integer DEFAULT 0 NOT NULL,
    vezes_comeu integer DEFAULT 0 NOT NULL,
    observacao text,
    seguro_em timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT np_alimentos_degrau_check CHECK (((degrau >= 0) AND (degrau <= 12))),
    CONSTRAINT np_alimentos_nome_check CHECK (((length(btrim(nome)) >= 1) AND (length(btrim(nome)) <= 80))),
    CONSTRAINT np_alimentos_observacao_check CHECK ((length(observacao) <= 500)),
    CONSTRAINT np_alimentos_situacao_check CHECK ((situacao = ANY (ARRAY['seguro'::text, 'aquecimento'::text, 'recusa'::text]))),
    CONSTRAINT np_alimentos_vezes_comeu_check CHECK ((vezes_comeu >= 0))
);


--
-- Name: np_categorias; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.np_categorias (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    tipo text NOT NULL,
    nome text NOT NULL,
    ordem integer DEFAULT 0 NOT NULL,
    CONSTRAINT np_categorias_tipo_check CHECK ((tipo = ANY (ARRAY['estrategia'::text, 'receita'::text, 'video'::text, 'mesa'::text, 'atividade'::text])))
);


--
-- Name: np_conteudo_liberacoes; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.np_conteudo_liberacoes (
    conteudo_id uuid NOT NULL,
    paciente_id uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: np_conteudo_objetivos; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.np_conteudo_objetivos (
    conteudo_id uuid NOT NULL,
    objetivo_id uuid NOT NULL
);


--
-- Name: np_conteudos; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.np_conteudos (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    tipo text NOT NULL,
    titulo text NOT NULL,
    resumo text,
    corpo text,
    capa_path text,
    video_path text,
    video_duracao_seg integer,
    imagens text[] DEFAULT '{}'::text[] NOT NULL,
    categoria_id uuid,
    faixa_min_meses integer,
    faixa_max_meses integer,
    texturas text[] DEFAULT '{}'::text[] NOT NULL,
    publicado boolean DEFAULT false NOT NULL,
    restrito boolean DEFAULT false NOT NULL,
    criado_por uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    degrau_sugerido integer,
    passos_adulto text,
    passos_crianca text,
    o_que_dizer text,
    evitar text,
    exemplo boolean DEFAULT false NOT NULL,
    CONSTRAINT np_conteudos_degrau_sugerido_check CHECK (((degrau_sugerido >= 1) AND (degrau_sugerido <= 12))),
    CONSTRAINT np_conteudos_evitar_check CHECK ((length(evitar) <= 1500)),
    CONSTRAINT np_conteudos_faixa_max_meses_check CHECK ((faixa_max_meses >= 0)),
    CONSTRAINT np_conteudos_faixa_min_meses_check CHECK ((faixa_min_meses >= 0)),
    CONSTRAINT np_conteudos_o_que_dizer_check CHECK ((length(o_que_dizer) <= 1500)),
    CONSTRAINT np_conteudos_passos_adulto_check CHECK ((length(passos_adulto) <= 3000)),
    CONSTRAINT np_conteudos_passos_crianca_check CHECK ((length(passos_crianca) <= 3000)),
    CONSTRAINT np_conteudos_texturas_check CHECK ((texturas <@ ARRAY['crocante'::text, 'macio'::text, 'umido'::text, 'seco'::text, 'pastoso'::text, 'liquido'::text])),
    CONSTRAINT np_conteudos_tipo_check CHECK ((tipo = ANY (ARRAY['estrategia'::text, 'receita'::text, 'video'::text, 'mesa'::text, 'atividade'::text]))),
    CONSTRAINT np_conteudos_titulo_check CHECK (((length(titulo) >= 2) AND (length(titulo) <= 200)))
);


--
-- Name: np_convites; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.np_convites (
    token_hash text NOT NULL,
    paciente_id uuid NOT NULL,
    criado_por uuid NOT NULL,
    nome_sugerido text,
    expira_em timestamp with time zone DEFAULT (now() + '14 days'::interval) NOT NULL,
    usado_em timestamp with time zone,
    usado_por uuid,
    revogado_em timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: np_degraus; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.np_degraus (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    profissional_id uuid,
    ordem integer NOT NULL,
    nome text NOT NULL,
    descricao text,
    CONSTRAINT np_degraus_ordem_check CHECK (((ordem >= 1) AND (ordem <= 12)))
);


--
-- Name: np_objetivos; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.np_objetivos (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    nome text NOT NULL,
    descricao text,
    ordem integer DEFAULT 0 NOT NULL
);


--
-- Name: np_pacientes; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.np_pacientes (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    profissional_id uuid NOT NULL,
    nome text NOT NULL,
    nascimento date,
    alergias text[] DEFAULT '{}'::text[] NOT NULL,
    texturas_aceitas text[] DEFAULT '{}'::text[] NOT NULL,
    texturas_recusadas text[] DEFAULT '{}'::text[] NOT NULL,
    observacoes text,
    ativo boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT np_pacientes_nome_check CHECK (((length(nome) >= 1) AND (length(nome) <= 120)))
);


--
-- Name: np_perfis; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.np_perfis (
    user_id uuid NOT NULL,
    papel text NOT NULL,
    nome text NOT NULL,
    email text,
    telefone text,
    registro_profissional text,
    status text DEFAULT 'ativo'::text NOT NULL,
    aceite_termo_em timestamp with time zone,
    criado_por uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT np_perfis_nome_check CHECK (((length(nome) >= 2) AND (length(nome) <= 120))),
    CONSTRAINT np_perfis_papel_check CHECK ((papel = ANY (ARRAY['admin'::text, 'equipe'::text, 'profissional'::text, 'familia'::text]))),
    CONSTRAINT np_perfis_status_check CHECK ((status = ANY (ARRAY['ativo'::text, 'bloqueado'::text])))
);


--
-- Name: np_plano_itens; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.np_plano_itens (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    plano_id uuid NOT NULL,
    conteudo_id uuid NOT NULL,
    ordem integer DEFAULT 0 NOT NULL,
    nota text,
    frequencia text,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: np_planos; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.np_planos (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    paciente_id uuid NOT NULL,
    profissional_id uuid NOT NULL,
    titulo text NOT NULL,
    objetivo text,
    inicio date,
    fim date,
    status text DEFAULT 'rascunho'::text NOT NULL,
    enviado_em timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    alimento_id uuid,
    degrau_meta integer,
    orientacao text,
    o_que_dizer text,
    CONSTRAINT np_planos_degrau_meta_check CHECK (((degrau_meta >= 1) AND (degrau_meta <= 12))),
    CONSTRAINT np_planos_o_que_dizer_check CHECK ((length(o_que_dizer) <= 1500)),
    CONSTRAINT np_planos_orientacao_check CHECK ((length(orientacao) <= 4000)),
    CONSTRAINT np_planos_status_check CHECK ((status = ANY (ARRAY['rascunho'::text, 'enviado'::text, 'arquivado'::text]))),
    CONSTRAINT np_planos_titulo_check CHECK (((length(titulo) >= 2) AND (length(titulo) <= 160)))
);


--
-- Name: np_realizacoes; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.np_realizacoes (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    paciente_id uuid NOT NULL,
    conteudo_id uuid NOT NULL,
    autor_id uuid DEFAULT auth.uid() NOT NULL,
    data date DEFAULT CURRENT_DATE NOT NULL,
    comentario text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT np_realizacoes_comentario_check CHECK ((length(comentario) <= 1000))
);


--
-- Name: np_receitas; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.np_receitas (
    conteudo_id uuid NOT NULL,
    ingredientes jsonb DEFAULT '[]'::jsonb NOT NULL,
    preparo jsonb DEFAULT '[]'::jsonb NOT NULL,
    rendimento text,
    porcao text,
    nutricional jsonb,
    substituicoes text,
    como_apresentar text,
    adaptacoes_textura text,
    alergenos text[] DEFAULT '{}'::text[] NOT NULL,
    idade_minima_meses integer,
    cuidados text,
    CONSTRAINT np_receitas_alergenos_check CHECK ((alergenos <@ ARRAY['leite'::text, 'ovo'::text, 'trigo'::text, 'gluten'::text, 'soja'::text, 'amendoim'::text, 'castanhas'::text, 'peixe'::text, 'crustaceos'::text, 'gergelim'::text])),
    CONSTRAINT np_receitas_idade_minima_meses_check CHECK ((idade_minima_meses >= 0))
);


--
-- Name: np_registros; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.np_registros (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    plano_item_id uuid,
    paciente_id uuid NOT NULL,
    autor_id uuid NOT NULL,
    tipo text DEFAULT 'registro'::text NOT NULL,
    data date DEFAULT CURRENT_DATE NOT NULL,
    feito boolean DEFAULT true NOT NULL,
    degrau integer,
    alimento text,
    comentario text,
    foto_path text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    plano_id uuid,
    humor text,
    video_path text,
    CONSTRAINT np_registros_alimento_check CHECK ((length(alimento) <= 120)),
    CONSTRAINT np_registros_alvo_chk CHECK (((plano_id IS NOT NULL) OR (plano_item_id IS NOT NULL))),
    CONSTRAINT np_registros_comentario_check CHECK ((length(comentario) <= 2000)),
    CONSTRAINT np_registros_degrau_check CHECK (((degrau >= 1) AND (degrau <= 12))),
    CONSTRAINT np_registros_humor_check CHECK ((humor = ANY (ARRAY['tranquilo'::text, 'curioso'::text, 'agitado'::text, 'recusou'::text]))),
    CONSTRAINT np_registros_tipo_check CHECK ((tipo = ANY (ARRAY['registro'::text, 'visto'::text])))
);


--
-- Name: np_vinculos; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.np_vinculos (
    paciente_id uuid NOT NULL,
    user_id uuid NOT NULL,
    parentesco text,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: np_alimentos np_alimentos_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.np_alimentos
    ADD CONSTRAINT np_alimentos_pkey PRIMARY KEY (id);


--
-- Name: np_categorias np_categorias_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.np_categorias
    ADD CONSTRAINT np_categorias_pkey PRIMARY KEY (id);


--
-- Name: np_categorias np_categorias_tipo_nome_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.np_categorias
    ADD CONSTRAINT np_categorias_tipo_nome_key UNIQUE (tipo, nome);


--
-- Name: np_conteudo_liberacoes np_conteudo_liberacoes_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.np_conteudo_liberacoes
    ADD CONSTRAINT np_conteudo_liberacoes_pkey PRIMARY KEY (conteudo_id, paciente_id);


--
-- Name: np_conteudo_objetivos np_conteudo_objetivos_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.np_conteudo_objetivos
    ADD CONSTRAINT np_conteudo_objetivos_pkey PRIMARY KEY (conteudo_id, objetivo_id);


--
-- Name: np_conteudos np_conteudos_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.np_conteudos
    ADD CONSTRAINT np_conteudos_pkey PRIMARY KEY (id);


--
-- Name: np_convites np_convites_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.np_convites
    ADD CONSTRAINT np_convites_pkey PRIMARY KEY (token_hash);


--
-- Name: np_degraus np_degraus_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.np_degraus
    ADD CONSTRAINT np_degraus_pkey PRIMARY KEY (id);


--
-- Name: np_objetivos np_objetivos_nome_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.np_objetivos
    ADD CONSTRAINT np_objetivos_nome_key UNIQUE (nome);


--
-- Name: np_objetivos np_objetivos_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.np_objetivos
    ADD CONSTRAINT np_objetivos_pkey PRIMARY KEY (id);


--
-- Name: np_pacientes np_pacientes_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.np_pacientes
    ADD CONSTRAINT np_pacientes_pkey PRIMARY KEY (id);


--
-- Name: np_perfis np_perfis_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.np_perfis
    ADD CONSTRAINT np_perfis_pkey PRIMARY KEY (user_id);


--
-- Name: np_plano_itens np_plano_itens_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.np_plano_itens
    ADD CONSTRAINT np_plano_itens_pkey PRIMARY KEY (id);


--
-- Name: np_planos np_planos_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.np_planos
    ADD CONSTRAINT np_planos_pkey PRIMARY KEY (id);


--
-- Name: np_realizacoes np_realizacoes_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.np_realizacoes
    ADD CONSTRAINT np_realizacoes_pkey PRIMARY KEY (id);


--
-- Name: np_receitas np_receitas_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.np_receitas
    ADD CONSTRAINT np_receitas_pkey PRIMARY KEY (conteudo_id);


--
-- Name: np_registros np_registros_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.np_registros
    ADD CONSTRAINT np_registros_pkey PRIMARY KEY (id);


--
-- Name: np_vinculos np_vinculos_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.np_vinculos
    ADD CONSTRAINT np_vinculos_pkey PRIMARY KEY (paciente_id, user_id);


--
-- Name: np_alimentos_nome_uidx; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX np_alimentos_nome_uidx ON public.np_alimentos USING btree (paciente_id, lower(btrim(nome)));


--
-- Name: np_conteudos_tipo_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX np_conteudos_tipo_idx ON public.np_conteudos USING btree (tipo, publicado);


--
-- Name: np_convites_paciente_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX np_convites_paciente_idx ON public.np_convites USING btree (paciente_id);


--
-- Name: np_degraus_padrao_uidx; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX np_degraus_padrao_uidx ON public.np_degraus USING btree (ordem) WHERE (profissional_id IS NULL);


--
-- Name: np_degraus_prof_uidx; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX np_degraus_prof_uidx ON public.np_degraus USING btree (profissional_id, ordem) WHERE (profissional_id IS NOT NULL);


--
-- Name: np_pacientes_prof_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX np_pacientes_prof_idx ON public.np_pacientes USING btree (profissional_id);


--
-- Name: np_plano_itens_plano_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX np_plano_itens_plano_idx ON public.np_plano_itens USING btree (plano_id, ordem);


--
-- Name: np_planos_paciente_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX np_planos_paciente_idx ON public.np_planos USING btree (paciente_id, status);


--
-- Name: np_realizacoes_pac_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX np_realizacoes_pac_idx ON public.np_realizacoes USING btree (paciente_id, data DESC);


--
-- Name: np_registros_paciente_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX np_registros_paciente_idx ON public.np_registros USING btree (paciente_id, data DESC);


--
-- Name: np_registros_plano_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX np_registros_plano_idx ON public.np_registros USING btree (plano_id, data DESC);


--
-- Name: np_vinculos_user_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX np_vinculos_user_idx ON public.np_vinculos USING btree (user_id);


--
-- Name: np_alimentos np_alimentos_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER np_alimentos_updated_at BEFORE UPDATE ON public.np_alimentos FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();


--
-- Name: np_conteudos np_conteudos_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER np_conteudos_updated_at BEFORE UPDATE ON public.np_conteudos FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();


--
-- Name: np_pacientes np_pacientes_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER np_pacientes_updated_at BEFORE UPDATE ON public.np_pacientes FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();


--
-- Name: np_perfis np_perfis_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER np_perfis_updated_at BEFORE UPDATE ON public.np_perfis FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();


--
-- Name: np_planos np_planos_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER np_planos_updated_at BEFORE UPDATE ON public.np_planos FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();


--
-- Name: np_registros np_registros_avanca; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER np_registros_avanca AFTER INSERT ON public.np_registros FOR EACH ROW EXECUTE FUNCTION public.np_registro_avanca();


--
-- Name: np_alimentos np_alimentos_paciente_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.np_alimentos
    ADD CONSTRAINT np_alimentos_paciente_id_fkey FOREIGN KEY (paciente_id) REFERENCES public.np_pacientes(id) ON DELETE CASCADE;


--
-- Name: np_conteudo_liberacoes np_conteudo_liberacoes_conteudo_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.np_conteudo_liberacoes
    ADD CONSTRAINT np_conteudo_liberacoes_conteudo_id_fkey FOREIGN KEY (conteudo_id) REFERENCES public.np_conteudos(id) ON DELETE CASCADE;


--
-- Name: np_conteudo_liberacoes np_conteudo_liberacoes_paciente_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.np_conteudo_liberacoes
    ADD CONSTRAINT np_conteudo_liberacoes_paciente_id_fkey FOREIGN KEY (paciente_id) REFERENCES public.np_pacientes(id) ON DELETE CASCADE;


--
-- Name: np_conteudo_objetivos np_conteudo_objetivos_conteudo_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.np_conteudo_objetivos
    ADD CONSTRAINT np_conteudo_objetivos_conteudo_id_fkey FOREIGN KEY (conteudo_id) REFERENCES public.np_conteudos(id) ON DELETE CASCADE;


--
-- Name: np_conteudo_objetivos np_conteudo_objetivos_objetivo_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.np_conteudo_objetivos
    ADD CONSTRAINT np_conteudo_objetivos_objetivo_id_fkey FOREIGN KEY (objetivo_id) REFERENCES public.np_objetivos(id) ON DELETE CASCADE;


--
-- Name: np_conteudos np_conteudos_categoria_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.np_conteudos
    ADD CONSTRAINT np_conteudos_categoria_id_fkey FOREIGN KEY (categoria_id) REFERENCES public.np_categorias(id) ON DELETE SET NULL;


--
-- Name: np_conteudos np_conteudos_criado_por_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.np_conteudos
    ADD CONSTRAINT np_conteudos_criado_por_fkey FOREIGN KEY (criado_por) REFERENCES auth.users(id) ON DELETE SET NULL;


--
-- Name: np_convites np_convites_criado_por_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.np_convites
    ADD CONSTRAINT np_convites_criado_por_fkey FOREIGN KEY (criado_por) REFERENCES auth.users(id) ON DELETE CASCADE;


--
-- Name: np_convites np_convites_paciente_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.np_convites
    ADD CONSTRAINT np_convites_paciente_id_fkey FOREIGN KEY (paciente_id) REFERENCES public.np_pacientes(id) ON DELETE CASCADE;


--
-- Name: np_convites np_convites_usado_por_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.np_convites
    ADD CONSTRAINT np_convites_usado_por_fkey FOREIGN KEY (usado_por) REFERENCES auth.users(id) ON DELETE SET NULL;


--
-- Name: np_degraus np_degraus_profissional_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.np_degraus
    ADD CONSTRAINT np_degraus_profissional_id_fkey FOREIGN KEY (profissional_id) REFERENCES auth.users(id) ON DELETE CASCADE;


--
-- Name: np_pacientes np_pacientes_profissional_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.np_pacientes
    ADD CONSTRAINT np_pacientes_profissional_id_fkey FOREIGN KEY (profissional_id) REFERENCES auth.users(id) ON DELETE RESTRICT;


--
-- Name: np_perfis np_perfis_criado_por_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.np_perfis
    ADD CONSTRAINT np_perfis_criado_por_fkey FOREIGN KEY (criado_por) REFERENCES auth.users(id) ON DELETE SET NULL;


--
-- Name: np_perfis np_perfis_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.np_perfis
    ADD CONSTRAINT np_perfis_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;


--
-- Name: np_plano_itens np_plano_itens_conteudo_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.np_plano_itens
    ADD CONSTRAINT np_plano_itens_conteudo_id_fkey FOREIGN KEY (conteudo_id) REFERENCES public.np_conteudos(id) ON DELETE RESTRICT;


--
-- Name: np_plano_itens np_plano_itens_plano_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.np_plano_itens
    ADD CONSTRAINT np_plano_itens_plano_id_fkey FOREIGN KEY (plano_id) REFERENCES public.np_planos(id) ON DELETE CASCADE;


--
-- Name: np_planos np_planos_alimento_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.np_planos
    ADD CONSTRAINT np_planos_alimento_id_fkey FOREIGN KEY (alimento_id) REFERENCES public.np_alimentos(id) ON DELETE SET NULL;


--
-- Name: np_planos np_planos_paciente_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.np_planos
    ADD CONSTRAINT np_planos_paciente_id_fkey FOREIGN KEY (paciente_id) REFERENCES public.np_pacientes(id) ON DELETE CASCADE;


--
-- Name: np_planos np_planos_profissional_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.np_planos
    ADD CONSTRAINT np_planos_profissional_id_fkey FOREIGN KEY (profissional_id) REFERENCES auth.users(id) ON DELETE RESTRICT;


--
-- Name: np_realizacoes np_realizacoes_autor_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.np_realizacoes
    ADD CONSTRAINT np_realizacoes_autor_id_fkey FOREIGN KEY (autor_id) REFERENCES auth.users(id) ON DELETE CASCADE;


--
-- Name: np_realizacoes np_realizacoes_conteudo_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.np_realizacoes
    ADD CONSTRAINT np_realizacoes_conteudo_id_fkey FOREIGN KEY (conteudo_id) REFERENCES public.np_conteudos(id) ON DELETE CASCADE;


--
-- Name: np_realizacoes np_realizacoes_paciente_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.np_realizacoes
    ADD CONSTRAINT np_realizacoes_paciente_id_fkey FOREIGN KEY (paciente_id) REFERENCES public.np_pacientes(id) ON DELETE CASCADE;


--
-- Name: np_receitas np_receitas_conteudo_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.np_receitas
    ADD CONSTRAINT np_receitas_conteudo_id_fkey FOREIGN KEY (conteudo_id) REFERENCES public.np_conteudos(id) ON DELETE CASCADE;


--
-- Name: np_registros np_registros_autor_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.np_registros
    ADD CONSTRAINT np_registros_autor_id_fkey FOREIGN KEY (autor_id) REFERENCES auth.users(id) ON DELETE CASCADE;


--
-- Name: np_registros np_registros_paciente_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.np_registros
    ADD CONSTRAINT np_registros_paciente_id_fkey FOREIGN KEY (paciente_id) REFERENCES public.np_pacientes(id) ON DELETE CASCADE;


--
-- Name: np_registros np_registros_plano_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.np_registros
    ADD CONSTRAINT np_registros_plano_id_fkey FOREIGN KEY (plano_id) REFERENCES public.np_planos(id) ON DELETE CASCADE;


--
-- Name: np_registros np_registros_plano_item_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.np_registros
    ADD CONSTRAINT np_registros_plano_item_id_fkey FOREIGN KEY (plano_item_id) REFERENCES public.np_plano_itens(id) ON DELETE CASCADE;


--
-- Name: np_vinculos np_vinculos_paciente_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.np_vinculos
    ADD CONSTRAINT np_vinculos_paciente_id_fkey FOREIGN KEY (paciente_id) REFERENCES public.np_pacientes(id) ON DELETE CASCADE;


--
-- Name: np_vinculos np_vinculos_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.np_vinculos
    ADD CONSTRAINT np_vinculos_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;


--
-- Name: np_alimentos; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.np_alimentos ENABLE ROW LEVEL SECURITY;

--
-- Name: np_alimentos np_alimentos_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY np_alimentos_select ON public.np_alimentos FOR SELECT TO authenticated USING (public.np_pode_ver_paciente(paciente_id, auth.uid()));


--
-- Name: np_alimentos np_alimentos_write; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY np_alimentos_write ON public.np_alimentos TO authenticated USING (public.np_cuida_do_paciente(paciente_id, auth.uid())) WITH CHECK (public.np_cuida_do_paciente(paciente_id, auth.uid()));


--
-- Name: np_categorias; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.np_categorias ENABLE ROW LEVEL SECURITY;

--
-- Name: np_categorias np_categorias_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY np_categorias_select ON public.np_categorias FOR SELECT TO authenticated USING (public.np_e_ativo(auth.uid()));


--
-- Name: np_categorias np_categorias_write; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY np_categorias_write ON public.np_categorias TO authenticated USING (public.np_e_equipe(auth.uid())) WITH CHECK (public.np_e_equipe(auth.uid()));


--
-- Name: np_conteudo_liberacoes; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.np_conteudo_liberacoes ENABLE ROW LEVEL SECURITY;

--
-- Name: np_conteudo_objetivos; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.np_conteudo_objetivos ENABLE ROW LEVEL SECURITY;

--
-- Name: np_conteudo_objetivos np_conteudo_objetivos_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY np_conteudo_objetivos_select ON public.np_conteudo_objetivos FOR SELECT TO authenticated USING (public.np_e_ativo(auth.uid()));


--
-- Name: np_conteudo_objetivos np_conteudo_objetivos_write; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY np_conteudo_objetivos_write ON public.np_conteudo_objetivos TO authenticated USING (public.np_e_equipe(auth.uid())) WITH CHECK (public.np_e_equipe(auth.uid()));


--
-- Name: np_conteudos; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.np_conteudos ENABLE ROW LEVEL SECURITY;

--
-- Name: np_conteudos np_conteudos_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY np_conteudos_select ON public.np_conteudos FOR SELECT TO authenticated USING (public.np_pode_ver_conteudo(id, auth.uid()));


--
-- Name: np_conteudos np_conteudos_write; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY np_conteudos_write ON public.np_conteudos TO authenticated USING (public.np_e_equipe(auth.uid())) WITH CHECK (public.np_e_equipe(auth.uid()));


--
-- Name: np_convites; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.np_convites ENABLE ROW LEVEL SECURITY;

--
-- Name: np_convites np_convites_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY np_convites_select ON public.np_convites FOR SELECT TO authenticated USING (public.np_cuida_do_paciente(paciente_id, auth.uid()));


--
-- Name: np_convites np_convites_update; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY np_convites_update ON public.np_convites FOR UPDATE TO authenticated USING (public.np_cuida_do_paciente(paciente_id, auth.uid())) WITH CHECK (public.np_cuida_do_paciente(paciente_id, auth.uid()));


--
-- Name: np_degraus; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.np_degraus ENABLE ROW LEVEL SECURITY;

--
-- Name: np_degraus np_degraus_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY np_degraus_select ON public.np_degraus FOR SELECT TO authenticated USING (public.np_e_ativo(auth.uid()));


--
-- Name: np_degraus np_degraus_write; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY np_degraus_write ON public.np_degraus TO authenticated USING ((((profissional_id IS NULL) AND public.np_e_equipe(auth.uid())) OR ((profissional_id = auth.uid()) AND public.np_e_profissional(auth.uid())))) WITH CHECK ((((profissional_id IS NULL) AND public.np_e_equipe(auth.uid())) OR ((profissional_id = auth.uid()) AND public.np_e_profissional(auth.uid()))));


--
-- Name: np_conteudo_liberacoes np_liberacoes_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY np_liberacoes_select ON public.np_conteudo_liberacoes FOR SELECT TO authenticated USING ((public.np_e_equipe(auth.uid()) OR public.np_pode_ver_paciente(paciente_id, auth.uid())));


--
-- Name: np_conteudo_liberacoes np_liberacoes_write; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY np_liberacoes_write ON public.np_conteudo_liberacoes TO authenticated USING ((public.np_e_equipe(auth.uid()) OR public.np_cuida_do_paciente(paciente_id, auth.uid()))) WITH CHECK ((public.np_e_equipe(auth.uid()) OR public.np_cuida_do_paciente(paciente_id, auth.uid())));


--
-- Name: np_objetivos; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.np_objetivos ENABLE ROW LEVEL SECURITY;

--
-- Name: np_objetivos np_objetivos_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY np_objetivos_select ON public.np_objetivos FOR SELECT TO authenticated USING (public.np_e_ativo(auth.uid()));


--
-- Name: np_objetivos np_objetivos_write; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY np_objetivos_write ON public.np_objetivos TO authenticated USING (public.np_e_equipe(auth.uid())) WITH CHECK (public.np_e_equipe(auth.uid()));


--
-- Name: np_pacientes; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.np_pacientes ENABLE ROW LEVEL SECURITY;

--
-- Name: np_pacientes np_pacientes_delete; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY np_pacientes_delete ON public.np_pacientes FOR DELETE TO authenticated USING (public.np_cuida_do_paciente(id, auth.uid()));


--
-- Name: np_pacientes np_pacientes_insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY np_pacientes_insert ON public.np_pacientes FOR INSERT TO authenticated WITH CHECK ((((profissional_id = auth.uid()) AND public.np_e_profissional(auth.uid())) OR public.np_e_admin(auth.uid())));


--
-- Name: np_pacientes np_pacientes_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY np_pacientes_select ON public.np_pacientes FOR SELECT TO authenticated USING (public.np_pode_ver_paciente(id, auth.uid()));


--
-- Name: np_pacientes np_pacientes_update; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY np_pacientes_update ON public.np_pacientes FOR UPDATE TO authenticated USING (public.np_cuida_do_paciente(id, auth.uid())) WITH CHECK (public.np_cuida_do_paciente(id, auth.uid()));


--
-- Name: np_perfis; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.np_perfis ENABLE ROW LEVEL SECURITY;

--
-- Name: np_perfis np_perfis_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY np_perfis_select ON public.np_perfis FOR SELECT TO authenticated USING (((user_id = auth.uid()) OR public.np_e_admin(auth.uid()) OR public.np_profissional_ve_familia(user_id, auth.uid())));


--
-- Name: np_perfis np_perfis_update; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY np_perfis_update ON public.np_perfis FOR UPDATE TO authenticated USING (public.np_e_admin(auth.uid())) WITH CHECK (public.np_e_admin(auth.uid()));


--
-- Name: np_plano_itens; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.np_plano_itens ENABLE ROW LEVEL SECURITY;

--
-- Name: np_plano_itens np_plano_itens_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY np_plano_itens_select ON public.np_plano_itens FOR SELECT TO authenticated USING (public.np_pode_ver_plano(plano_id, auth.uid()));


--
-- Name: np_plano_itens np_plano_itens_write; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY np_plano_itens_write ON public.np_plano_itens TO authenticated USING (public.np_cuida_do_plano(plano_id, auth.uid())) WITH CHECK (public.np_cuida_do_plano(plano_id, auth.uid()));


--
-- Name: np_planos; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.np_planos ENABLE ROW LEVEL SECURITY;

--
-- Name: np_planos np_planos_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY np_planos_select ON public.np_planos FOR SELECT TO authenticated USING (public.np_pode_ver_plano(id, auth.uid()));


--
-- Name: np_planos np_planos_write; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY np_planos_write ON public.np_planos TO authenticated USING (public.np_cuida_do_paciente(paciente_id, auth.uid())) WITH CHECK (public.np_cuida_do_paciente(paciente_id, auth.uid()));


--
-- Name: np_realizacoes; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.np_realizacoes ENABLE ROW LEVEL SECURITY;

--
-- Name: np_realizacoes np_realizacoes_delete; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY np_realizacoes_delete ON public.np_realizacoes FOR DELETE TO authenticated USING (((autor_id = auth.uid()) AND (created_at > (now() - '1 day'::interval))));


--
-- Name: np_realizacoes np_realizacoes_insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY np_realizacoes_insert ON public.np_realizacoes FOR INSERT TO authenticated WITH CHECK (((autor_id = auth.uid()) AND public.np_pode_ver_paciente(paciente_id, auth.uid()) AND public.np_pode_ver_conteudo(conteudo_id, auth.uid())));


--
-- Name: np_realizacoes np_realizacoes_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY np_realizacoes_select ON public.np_realizacoes FOR SELECT TO authenticated USING (public.np_pode_ver_paciente(paciente_id, auth.uid()));


--
-- Name: np_receitas; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.np_receitas ENABLE ROW LEVEL SECURITY;

--
-- Name: np_receitas np_receitas_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY np_receitas_select ON public.np_receitas FOR SELECT TO authenticated USING (public.np_pode_ver_conteudo(conteudo_id, auth.uid()));


--
-- Name: np_receitas np_receitas_write; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY np_receitas_write ON public.np_receitas TO authenticated USING (public.np_e_equipe(auth.uid())) WITH CHECK (public.np_e_equipe(auth.uid()));


--
-- Name: np_registros; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.np_registros ENABLE ROW LEVEL SECURITY;

--
-- Name: np_registros np_registros_delete; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY np_registros_delete ON public.np_registros FOR DELETE TO authenticated USING ((autor_id = auth.uid()));


--
-- Name: np_registros np_registros_insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY np_registros_insert ON public.np_registros FOR INSERT TO authenticated WITH CHECK (((autor_id = auth.uid()) AND public.np_pode_ver_paciente(paciente_id, auth.uid()) AND (((plano_id IS NOT NULL) AND (EXISTS ( SELECT 1
   FROM public.np_planos p
  WHERE ((p.id = np_registros.plano_id) AND (p.paciente_id = np_registros.paciente_id) AND public.np_pode_ver_plano(p.id, auth.uid()))))) OR ((plano_item_id IS NOT NULL) AND (EXISTS ( SELECT 1
   FROM (public.np_plano_itens i
     JOIN public.np_planos p ON ((p.id = i.plano_id)))
  WHERE ((i.id = np_registros.plano_item_id) AND (p.paciente_id = np_registros.paciente_id) AND public.np_pode_ver_plano(p.id, auth.uid()))))))));


--
-- Name: np_registros np_registros_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY np_registros_select ON public.np_registros FOR SELECT TO authenticated USING (public.np_pode_ver_paciente(paciente_id, auth.uid()));


--
-- Name: np_registros np_registros_update; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY np_registros_update ON public.np_registros FOR UPDATE TO authenticated USING ((autor_id = auth.uid())) WITH CHECK ((autor_id = auth.uid()));


--
-- Name: np_vinculos; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.np_vinculos ENABLE ROW LEVEL SECURITY;

--
-- Name: np_vinculos np_vinculos_delete; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY np_vinculos_delete ON public.np_vinculos FOR DELETE TO authenticated USING (public.np_cuida_do_paciente(paciente_id, auth.uid()));


--
-- Name: np_vinculos np_vinculos_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY np_vinculos_select ON public.np_vinculos FOR SELECT TO authenticated USING (((user_id = auth.uid()) OR public.np_cuida_do_paciente(paciente_id, auth.uid())));


--
-- PostgreSQL database dump complete
--



-- Bucket np-midia: privado, 50 MB, jpeg/png/webp/mp4/quicktime/webm/3gpp; policies np_midia_select/insert/update/delete.
