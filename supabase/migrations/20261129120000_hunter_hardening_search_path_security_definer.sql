-- Migração idempotente: Padroniza SET search_path = public, auth, extensions, pg_temp
-- em todas as funções SECURITY DEFINER do schema public que ainda não o definiam.

DO $$
DECLARE
  v_sigs text[] := ARRAY[
    'public.admin_atualizar_usuario(uuid,text,hunter_role,boolean,plano_cliente,text[],numeric,text,text,text)',
    'public.admin_bloquear_desbloquear_veiculo(uuid,boolean)',
    'public.bloquear_mutacao_superadmin()',
    'public.expurgar_telemetria_antiga()',
    'public.fn_atualizar_timestamp_bloqueio_cliente()',
    'public.fn_blindar_privacidade_superadm()',
    'public.fn_herdar_privacidade_cliente_novo_veiculo()',
    'public.fn_sync_areas_seguras_to_postos()',
    'public.fn_sync_privacidade_cliente_veiculos()',
    'public.gerar_analytics_cliente_dia(uuid,integer)',
    'public.gerar_analytics_motorista_dia(uuid,date)',
    'public.gerar_numero_proposta_comercial()',
    'public.impedir_mutacoes_superadmin_auditor()',
    'public.marcar_primeiro_acesso_concluido()'
  ];
  v_sig text;
BEGIN
  FOREACH v_sig IN ARRAY v_sigs LOOP
    IF to_regprocedure(v_sig) IS NOT NULL THEN
      EXECUTE format('ALTER FUNCTION %s SET search_path = public, auth, extensions, pg_temp', v_sig);
    END IF;
  END LOOP;
END $$;

NOTIFY pgrst, 'reload schema';
