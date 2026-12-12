-- NeuroPaladar · Fase 2 — primeira volta completa.
-- A nutricionista cadastra os alimentos da criança (seguro / em aquecimento / recusa), monta a
-- missão da semana (np_planos ganha alimento, degrau-meta e orientações), a família registra até
-- onde a criança chegou (com o humor) e o alimento sobe de degrau sozinho. A biblioteca ganha
-- passos do adulto e da criança, o que dizer, o que evitar, e 8 conteúdos de exemplo em RASCUNHO
-- para a Sabrine revisar (exemplo = true).

-- ======================================================================= alimentos da criança
create table if not exists public.np_alimentos (
  id uuid primary key default gen_random_uuid(),
  paciente_id uuid not null references public.np_pacientes(id) on delete cascade,
  nome text not null check (length(btrim(nome)) between 1 and 80),
  situacao text not null default 'aquecimento' check (situacao in ('seguro', 'aquecimento', 'recusa')),
  degrau int not null default 0 check (degrau between 0 and 12),   -- maior degrau já alcançado
  vezes_comeu int not null default 0 check (vezes_comeu >= 0),     -- registros no último degrau
  observacao text check (length(observacao) <= 500),
  seguro_em timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists np_alimentos_nome_uidx on public.np_alimentos (paciente_id, lower(btrim(nome)));
drop trigger if exists np_alimentos_updated_at on public.np_alimentos;
create trigger np_alimentos_updated_at before update on public.np_alimentos for each row execute function public.update_updated_at_column();

alter table public.np_alimentos enable row level security;
drop policy if exists np_alimentos_select on public.np_alimentos;
create policy np_alimentos_select on public.np_alimentos for select to authenticated
  using (public.np_pode_ver_paciente(paciente_id, auth.uid()));
drop policy if exists np_alimentos_write on public.np_alimentos;
create policy np_alimentos_write on public.np_alimentos for all to authenticated
  using (public.np_cuida_do_paciente(paciente_id, auth.uid()))
  with check (public.np_cuida_do_paciente(paciente_id, auth.uid()));
grant select, insert, update, delete on public.np_alimentos to authenticated;

-- ======================================================================= missão da semana
alter table public.np_planos
  add column if not exists alimento_id uuid references public.np_alimentos(id) on delete set null,
  add column if not exists degrau_meta int check (degrau_meta between 1 and 12),
  add column if not exists orientacao text check (length(orientacao) <= 4000),
  add column if not exists o_que_dizer text check (length(o_que_dizer) <= 1500);

-- ======================================================================= registros por missão
alter table public.np_registros alter column plano_item_id drop not null;
alter table public.np_registros
  add column if not exists plano_id uuid references public.np_planos(id) on delete cascade,
  add column if not exists humor text check (humor in ('tranquilo', 'curioso', 'agitado', 'recusou'));
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'np_registros_alvo_chk') then
    alter table public.np_registros add constraint np_registros_alvo_chk check (plano_id is not null or plano_item_id is not null);
  end if;
end $$;
create index if not exists np_registros_plano_idx on public.np_registros (plano_id, data desc);

drop policy if exists np_registros_insert on public.np_registros;
create policy np_registros_insert on public.np_registros for insert to authenticated
  with check (
    autor_id = auth.uid()
    and public.np_pode_ver_paciente(paciente_id, auth.uid())
    and (
      (np_registros.plano_id is not null and exists (
         select 1 from public.np_planos p
         where p.id = np_registros.plano_id and p.paciente_id = np_registros.paciente_id
           and public.np_pode_ver_plano(p.id, auth.uid())))
      or (np_registros.plano_item_id is not null and exists (
         select 1 from public.np_plano_itens i join public.np_planos p on p.id = i.plano_id
         where i.id = np_registros.plano_item_id and p.paciente_id = np_registros.paciente_id
           and public.np_pode_ver_plano(p.id, auth.uid())))));

-- O registro faz o alimento da missão subir de degrau. Ao chegar ao último degrau (Comer)
-- 3 vezes, o alimento vira "seguro". A família não edita np_alimentos; por isso SECURITY DEFINER.
create or replace function public.np_registro_avanca() returns trigger
language plpgsql security definer set search_path = public as $$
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
end $$;
drop trigger if exists np_registros_avanca on public.np_registros;
create trigger np_registros_avanca after insert on public.np_registros for each row execute function public.np_registro_avanca();

-- A família não lê o perfil da nutricionista (RLS); este nome é o que a tela "Hoje" mostra.
create or replace function public.np_nome_profissional(_paciente uuid) returns text
language sql stable security definer set search_path = public as $$
  select pf.nome from public.np_pacientes p join public.np_perfis pf on pf.user_id = p.profissional_id
  where p.id = _paciente and public.np_pode_ver_paciente(_paciente, auth.uid())
$$;
grant execute on function public.np_nome_profissional(uuid) to authenticated;

-- ======================================================================= biblioteca: passos
alter table public.np_conteudos
  add column if not exists degrau_sugerido int check (degrau_sugerido between 1 and 12),
  add column if not exists passos_adulto text check (length(passos_adulto) <= 3000),
  add column if not exists passos_crianca text check (length(passos_crianca) <= 3000),
  add column if not exists o_que_dizer text check (length(o_que_dizer) <= 1500),
  add column if not exists evitar text check (length(evitar) <= 1500),
  add column if not exists exemplo boolean not null default false;  -- escrito pela Vouti, a Sabrine revisa

-- ======================================================================= 8 conteúdos de exemplo (rascunho)
insert into public.np_conteudos (id, tipo, titulo, resumo, corpo, capa_path, categoria_id, faixa_min_meses, faixa_max_meses,
                                 texturas, degrau_sugerido, passos_adulto, passos_crianca, o_que_dizer, evitar, publicado, exemplo)
values
('a7c00000-0000-4000-8000-000000000001', 'estrategia', 'Palito que faz crec',
 'Como colocar a cenoura em palito na mesa sem pedir que a criança coma.',
 'O primeiro passo é o alimento novo estar por perto, sem cobrança. Ver a cenoura várias vezes, em dias diferentes, já ensina que ela é segura.',
 'biblioteca/a7c00000-0000-4000-8000-000000000001/capa.jpg', null, 24, 120, '{crocante}', 1,
 E'Corte 2 ou 3 palitos finos de cenoura, do tamanho de um dedo.\nColoque num cantinho do prato ou num pratinho ao lado, longe dos alimentos preferidos.\nComa um palito na frente da criança, com naturalidade, sem comentar.\nSe a criança pedir para tirar, afaste um pouco em vez de retirar da mesa.',
 E'Pode só olhar.\nPode empurrar o pratinho para longe, mas ele fica na mesa.\nSe quiser, pode pegar e colocar de volta.',
 E'"Hoje tem cenoura em palito. Ela faz crec quando morde."\n"Você não precisa comer. Ela vai ficar aqui no cantinho."',
 E'Elogiar ou premiar por comer.\nComparar com irmãos ou colegas.\nEsconder a cenoura dentro de outro alimento.',
 false, true),

('a7c00000-0000-4000-8000-000000000002', 'atividade', 'A fruta que faz cócegas',
 'Brincadeira de tocar o morango fora da hora da refeição.',
 'Tocar fora da refeição tira a pressão de comer. A criança conhece a textura, a temperatura e o cheiro brincando.',
 'biblioteca/a7c00000-0000-4000-8000-000000000002/capa.jpg', null, 24, 96, '{macio,umido}', 2,
 E'Escolha um momento calmo, longe do almoço ou do jantar.\nColoque 3 morangos numa tábua e toque primeiro, contando as sementinhas em voz alta.\nDeixe um pano úmido por perto: mão suja faz parte da brincadeira.',
 E'Contar as pintinhas com o dedo.\nApertar de leve e sentir se é duro ou mole.\nPode parar quando quiser.',
 E'"Quantas pintinhas tem esse aqui?"\n"Ele está gelado ou quentinho?"',
 E'Pedir para provar no fim da brincadeira.\nLimpar as mãos da criança a todo momento.',
 false, true),

('a7c00000-0000-4000-8000-000000000003', 'atividade', 'Ajudante de cozinha',
 'Lavar e separar os alimentos antes da refeição, junto com um adulto.',
 'Participar do preparo aproxima a criança do alimento sem que ela precise comer. Quem ajudou a lavar costuma ficar mais à vontade quando o alimento chega à mesa.',
 'biblioteca/a7c00000-0000-4000-8000-000000000003/capa.jpg', null, 36, 144, '{}', 1,
 E'Antes da refeição, chame a criança para lavar os alimentos na pia ou numa bacia.\nDê uma tarefa simples: lavar, secar, separar por cor ou colocar na travessa.\nAgradeça pela ajuda, não pelo que ela comer depois.',
 E'Lavar com as mãos ou com uma escovinha.\nSecar com o pano.\nLevar a travessa até a mesa.',
 E'"Preciso de ajuda para lavar as cenouras. Você me ajuda?"\n"Que bom ter sua ajuda, a mesa ficou pronta mais rápido."',
 E'Usar a ajuda como troca: "se ajudou, agora tem que comer".',
 false, true),

('a7c00000-0000-4000-8000-000000000004', 'mesa', 'Um cantinho novo no prato',
 'Como montar o prato para o alimento novo não assustar.',
 'Prato muito cheio, ou com o alimento novo misturado aos preferidos, pode fazer a criança recusar a refeição inteira. O novo entra pequeno, separado e ao lado do que ela já aceita.',
 'biblioteca/a7c00000-0000-4000-8000-000000000004/capa.jpg',
 (select id from public.np_categorias where tipo = 'mesa' and nome = 'Apresentação e quantidade'), 24, 144, '{}', 1,
 E'Sirva 2 alimentos que a criança já aceita e uma porção bem pequena do novo (uma colher de chá ou um pedaço).\nUse um prato com divisórias ou um pratinho separado para o novo.\nDeixe a criança pedir mais, em vez de encher o prato.',
 E'Escolher em que lado do prato o novo fica.\nPedir mais do que gosta.\nTirar o novo do prato principal e colocar no pratinho.',
 E'"Esse cantinho é do alimento novo. Ele só vai ficar ali."',
 E'Misturar o novo no alimento preferido.\nServir porção grande do novo.',
 false, true),

('a7c00000-0000-4000-8000-000000000005', 'estrategia', 'Frases que ajudam à mesa',
 'O que dizer e o que evitar durante as refeições.',
 'O jeito como os adultos falam à mesa muda o clima da refeição. Frases que descrevem o alimento ajudam mais do que pedidos, elogios ou ameaças.',
 null, null, 12, 144, '{}', null,
 E'Descreva o alimento pela cor, pelo som e pela temperatura, sem dizer se é gostoso.\nConverse sobre outros assuntos durante a refeição.\nQuando a refeição acabar, retire o prato sem comentar o que sobrou.',
 E'Pode dizer "não quero", e o adulto respeita.\nPode tirar o alimento da boca num guardanapo.',
 E'"Esse é crocante, esse é macio."\n"Você pode só olhar hoje."\n"Se não quiser, pode deixar no cantinho."\n"Tem guardanapo aqui se precisar tirar da boca."',
 E'"Só mais uma colherada."\n"Se comer, ganha sobremesa."\n"Olha como seu irmão come tudo."\n"Não sai da mesa enquanto não comer."',
 false, true),

('a7c00000-0000-4000-8000-000000000006', 'estrategia', 'O alimento ponte',
 'Partir de um alimento que a criança aceita e mudar uma coisa só por vez.',
 'Quando a criança aceita bem um alimento, dá para chegar a outros parecidos mudando um detalhe de cada vez: a forma, a cor, a temperatura, o tempero ou a marca. A nutricionista escolhe a sequência; em casa, a família segue o próximo passo. Exemplo: batata frita, depois batata em palito assada, depois cenoura em palito assada.',
 null, null, 36, 144, '{}', 5,
 E'Confira com a nutricionista qual é o próximo passo da sequência.\nOfereça o alimento seguro de sempre e, ao lado, a versão com uma única mudança.\nRepita a mesma versão por vários dias antes de mudar de novo.',
 E'Comparar os dois: o que mudou?\nProvar o novo, se quiser, e voltar ao de sempre.',
 E'"Esse é parecido com a batata que você gosta, só que assado."\n"O que ficou diferente?"',
 E'Mudar duas coisas ao mesmo tempo.\nTrocar o alimento seguro sem avisar.',
 false, true),

('a7c00000-0000-4000-8000-000000000007', 'receita', 'Banana em dois níveis',
 'Nível 1: rodelas de banana. Nível 2: panquequinha de banana e ovo.',
 'A mesma fruta em duas versões. Comece pelo nível 1 e passe para o nível 2 quando a nutricionista indicar.',
 'biblioteca/a7c00000-0000-4000-8000-000000000007/capa.jpg',
 (select id from public.np_categorias where tipo = 'receita' and nome = 'Lanches'), 12, 144, '{macio,pastoso}', 4,
 E'Nível 1: corte a banana em rodelas e sirva ao lado do alimento seguro.\nNível 2: prepare as panquequinhas e sirva mornas, uma ou duas no prato.',
 E'Amassar a banana com o garfo (nível 1).\nMisturar a massa e escolher o tamanho (nível 2).',
 E'"Essa banana é a mesma da panquequinha, só que de outro jeito."',
 E'Servir as duas versões no mesmo dia logo no começo.',
 false, true),

('a7c00000-0000-4000-8000-000000000008', 'estrategia', 'Maçã em lâminas finas',
 'Fatias bem finas deixam a maçã mais fácil de morder e mastigar.',
 'Uma maçã inteira pede mordida forte e muita mastigação. Em lâminas finas, a criança experimenta a mesma fruta com menos esforço e mais controle.',
 'biblioteca/a7c00000-0000-4000-8000-000000000008/capa.jpg', null, 24, 144, '{crocante}', 6,
 E'Lave a maçã e descasque, se a criança preferir sem casca.\nCorte em lâminas bem finas, quase transparentes (um descascador de legumes ajuda).\nSirva 3 ou 4 lâminas ao lado de um alimento seguro.',
 E'Quebrar a lâmina com os dedos.\nOuvir o barulho da mordida.\nMorder um pedaço pequeno e mastigar com calma.',
 E'"Ela é tão fininha que dá para ver a luz através."\n"Escuta o barulhinho quando quebra."',
 E'Oferecer a maçã inteira logo de início.\nApressar a mastigação.',
 false, true)
on conflict (id) do nothing;

insert into public.np_receitas (conteudo_id, ingredientes, preparo, rendimento, porcao, alergenos, idade_minima_meses,
                                como_apresentar, adaptacoes_textura, cuidados)
values ('a7c00000-0000-4000-8000-000000000007',
  '[{"item":"banana madura","quantidade":"1","unidade":"unidade"},{"item":"ovo","quantidade":"1","unidade":"unidade"},{"item":"aveia em flocos finos (opcional)","quantidade":"2","unidade":"colheres de sopa"}]'::jsonb,
  '["Amasse a banana com um garfo até virar um purê.","Misture o ovo (e a aveia, se usar).","Aqueça uma frigideira antiaderente untada e coloque colheradas pequenas da massa.","Doure de 1 a 2 minutos de cada lado. Sirva morna."]'::jsonb,
  '6 panquequinhas', '2 ou 3 unidades', '{ovo}', 12,
  'Uma ou duas panquequinhas no cantinho do prato, ao lado do alimento seguro.',
  'Para quem prefere crocante, deixe dourar mais. Para quem prefere macio, sirva logo depois de pronta.',
  'A aveia pode ter traços de glúten.')
on conflict (conteudo_id) do nothing;

insert into public.np_conteudo_objetivos (conteudo_id, objetivo_id)
select v.c::uuid, o.id from (values
  ('a7c00000-0000-4000-8000-000000000001', 'Apresentar alimentos novos'),
  ('a7c00000-0000-4000-8000-000000000001', 'Aproximação gradual'),
  ('a7c00000-0000-4000-8000-000000000002', 'Exploração sensorial'),
  ('a7c00000-0000-4000-8000-000000000002', 'Aproximação gradual'),
  ('a7c00000-0000-4000-8000-000000000003', 'Brincadeiras e culinária'),
  ('a7c00000-0000-4000-8000-000000000003', 'Exploração sensorial'),
  ('a7c00000-0000-4000-8000-000000000004', 'Organização à mesa'),
  ('a7c00000-0000-4000-8000-000000000004', 'Refeição sem pressão'),
  ('a7c00000-0000-4000-8000-000000000005', 'Refeição sem pressão'),
  ('a7c00000-0000-4000-8000-000000000005', 'Rotina alimentar'),
  ('a7c00000-0000-4000-8000-000000000006', 'Alimento ponte'),
  ('a7c00000-0000-4000-8000-000000000006', 'Ampliar o repertório'),
  ('a7c00000-0000-4000-8000-000000000007', 'Tolerância a texturas'),
  ('a7c00000-0000-4000-8000-000000000007', 'Ampliar o repertório'),
  ('a7c00000-0000-4000-8000-000000000008', 'Tolerância a texturas')
) as v(c, nome)
join public.np_objetivos o on o.nome = v.nome
on conflict do nothing;
