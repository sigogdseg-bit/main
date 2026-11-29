-- Migração idempotente: Remove CRON_SECRET hardcoded do cron_disparar_relatorio_gerencial
-- Passa a ler dinamicamente de vault.decrypted_secrets ('gd_cron_secret') em modo fail-closed.

CREATE EXTENSION IF NOT EXISTS supabase_vault;

CREATE OR REPLACE FUNCTION public.cron_disparar_relatorio_gerencial()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions', 'vault', 'pg_temp'
AS $function$
DECLARE
  v_cron_secret text;
BEGIN
  SELECT decrypted_secret INTO v_cron_secret
  FROM vault.decrypted_secrets
  WHERE name = 'gd_cron_secret'
  LIMIT 1;

  IF v_cron_secret IS NULL OR length(trim(v_cron_secret)) < 16 THEN
    RAISE WARNING '[CRON-RELATORIO] Secret gd_cron_secret ausente no Vault. Disparo abortado (fail-closed).';
    RETURN;
  END IF;

  PERFORM extensions.http_post(
    url := 'https://gd.oficial.tec.br/api/relatorios/metricas-diarias/enviar',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || trim(v_cron_secret)
    ),
    body := '{"origem": "pg_cron_supabase"}'::jsonb,
    timeout_milliseconds := 20000
  );
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING '[CRON-RELATORIO] Falha ao disparar relatório via pg_net: %', SQLERRM;
END;
$function$;

NOTIFY pgrst, 'reload schema';
