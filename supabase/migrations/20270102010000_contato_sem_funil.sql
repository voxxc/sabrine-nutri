-- 01/01/2027 (pedido do Daniel): conversa não é pipeline. O contato pode existir sem funil ("Nenhum").
-- Entra no funil só: lead da Meta, quem a equipe colocar (conversa/ficha) ou contato criado na própria pipeline.
alter table public.crm_contatos alter column funil_id drop not null;
alter table public.crm_contatos alter column etapa_id drop not null;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'crm_contatos_funil_e_etapa') then
    alter table public.crm_contatos add constraint crm_contatos_funil_e_etapa check ((funil_id is null) = (etapa_id is null));
  end if;
end $$;

create or replace function public.crm_contato_confere()
returns trigger language plpgsql set search_path to 'public' as $function$
declare _funil uuid; _tipo text;
begin
  if new.etapa_id is null then
    if new.funil_id is not null then raise exception 'Escolha a etapa do funil.'; end if;
    if tg_op = 'INSERT' or old.etapa_id is not null then
      new.etapa_desde := now(); new.fechado_em := null;
    end if;
    return new;
  end if;
  select funil_id, tipo into _funil, _tipo from public.crm_etapas where id = new.etapa_id;
  if _funil is null or _funil is distinct from new.funil_id then
    raise exception 'A etapa escolhida não pertence a este funil.';
  end if;
  if tg_op = 'INSERT' or new.etapa_id is distinct from old.etapa_id then
    new.etapa_desde := now();
    if _tipo = 'ganho' and new.fechado_em is null then new.fechado_em := now(); end if;
    if _tipo = 'aberta' then new.fechado_em := null; end if;
  end if;
  return new;
end $function$;

create or replace function public.crm_contato_historico()
returns trigger language plpgsql security definer set search_path to 'public' as $function$
declare _de text; _para text;
begin
  if tg_op = 'INSERT' then
    select nome into _para from public.crm_etapas where id = new.etapa_id;
    insert into public.crm_eventos (contato_id, tipo, texto, dados, autor_id)
    values (new.id, 'criado', 'Contato criado' || coalesce(' em ' || _para, ''), jsonb_build_object('etapa_id', new.etapa_id), auth.uid());
    return new;
  end if;
  if new.etapa_id is distinct from old.etapa_id then
    select nome into _de from public.crm_etapas where id = old.etapa_id;
    select nome into _para from public.crm_etapas where id = new.etapa_id;
    insert into public.crm_eventos (contato_id, tipo, texto, dados, autor_id)
    values (new.id, 'etapa', coalesce(_de, 'Nenhum funil') || ' → ' || coalesce(_para, 'Nenhum funil'),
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
end $function$;

-- paciente da Gestão que ganha contato no CRM também fica fora do funil
create or replace function public.ges_ligar_ao_crm(_paciente uuid)
returns uuid language plpgsql security definer set search_path to 'public' as $function$
declare p public.ges_pacientes; ct uuid; dig text;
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
    insert into crm_contatos (nome, crianca_nome, crianca_nascimento, telefone, email, cidade)
    values (left(coalesce(nullif(trim(p.responsavel), ''), p.nome), 120), case when nullif(trim(p.responsavel), '') is not null then left(p.nome, 120) end, p.nascimento, p.telefone, p.email, p.cidade)
    returning id into ct;
  end if;
  update ges_pacientes set contato_id = ct where id = p.id;
  return ct;
end $function$;
