-- Base que o NeuroPaladar usava "emprestada" do banco do Vouti.
-- Num Supabase novo e só do NeuroPaladar, esta migration roda primeiro.
CREATE OR REPLACE FUNCTION public.update_updated_at_column()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
BEGIN NEW.updated_at = now(); RETURN NEW; END;
$function$;
