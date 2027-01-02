-- 02/01/2027: foto de perfil do contato nas conversas (WhatsApp por QR code / Evolution).
-- A foto fica no bucket privado wa-midia (<canal>/fotos/<conversa>.jpg); a tela usa link assinado.
-- foto_em = quando foi buscada (a função só busca de novo depois de 3 dias).
alter table public.wa_conversas add column if not exists foto_path text;
alter table public.wa_conversas add column if not exists foto_em timestamptz;
