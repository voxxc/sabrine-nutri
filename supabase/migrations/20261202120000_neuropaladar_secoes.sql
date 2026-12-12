-- NeuroPaladar · tela inicial em botões (02/12): nomes das categorias de vídeo como o Daniel pediu.
update public.np_categorias set nome = 'Estratégias de interação' where tipo = 'video' and nome = 'Interação com o alimento';
update public.np_categorias set nome = 'Rotinas' where tipo = 'video' and nome = 'Rotina das refeições';
