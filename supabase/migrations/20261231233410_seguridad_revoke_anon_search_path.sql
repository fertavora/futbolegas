-- Security Advisor: funciones SECURITY DEFINER ejecutables por anon y
-- search_path mutable. Local y CI aplican este archivo con `supabase db reset`
-- o `supabase migration up`. QA lo aplica `qa-migrations.yml` en develop.
-- Producción lo aplica el workflow de release. No enlaza ni empuja a remoto.
--
-- En este proyecto los default privileges de postgres/supabase_admin en
-- public conceden EXECUTE a anon, authenticated y service_role al crear
-- cada función. REVOKE FROM PUBLIC no quita el GRANT explícito de anon.
-- No se tocan esos default privileges: cada REVOKE de abajo nombra a anon.

-- ---------------------------------------------------------------------------
-- Quien llama: nivel y objeción solo si hay sesión y grupo compartido.
-- Las llamadas legítimas de la ficha y de la objeción no cambian.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.nivel_ficha_jugador(p_id bigint)
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT CASE
    WHEN auth.uid() IS NULL THEN NULL
    WHEN NOT public.comparte_grupo_con(p_id) THEN NULL
    ELSE (SELECT j.nivel FROM public.jugadores j WHERE j.id = p_id)
  END;
$$;

CREATE OR REPLACE FUNCTION public.crear_objecion_nivel(
  p_jugador_objetado_id bigint,
  p_nivel_sugerido text,
  p_motivo text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_objetor_id bigint;
  v_nivel text;
  v_motivo text;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 'unauthorized');
  END IF;

  IF public.is_admin() THEN
    RETURN jsonb_build_object('ok', false, 'code', 'admin');
  END IF;

  SELECT id INTO v_objetor_id
  FROM public.jugadores
  WHERE user_id = v_uid
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'code', 'sin_ficha');
  END IF;

  IF v_objetor_id = p_jugador_objetado_id THEN
    RETURN jsonb_build_object('ok', false, 'code', 'propio');
  END IF;

  IF NOT public.comparte_grupo_con(p_jugador_objetado_id) THEN
    RETURN jsonb_build_object('ok', false, 'code', 'no_encontrado');
  END IF;

  SELECT nivel INTO v_nivel
  FROM public.jugadores
  WHERE id = p_jugador_objetado_id;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'code', 'no_encontrado');
  END IF;

  IF v_nivel IS NULL OR v_nivel NOT IN ('paquete', 'federado', 'leyenda') THEN
    RETURN jsonb_build_object('ok', false, 'code', 'sin_nivel');
  END IF;

  IF p_nivel_sugerido IS NULL
     OR p_nivel_sugerido NOT IN ('paquete', 'federado', 'leyenda')
     OR p_nivel_sugerido = v_nivel THEN
    RETURN jsonb_build_object('ok', false, 'code', 'nivel_sugerido');
  END IF;

  v_motivo := NULL;
  IF p_motivo IS NOT NULL AND btrim(p_motivo) <> '' THEN
    v_motivo := btrim(p_motivo);
    IF char_length(v_motivo) > 200 THEN
      RETURN jsonb_build_object('ok', false, 'code', 'motivo');
    END IF;
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.objeciones_nivel
    WHERE jugador_objetor_id = v_objetor_id
      AND jugador_objetado_id = p_jugador_objetado_id
      AND estado = 'pendiente'
  ) THEN
    RETURN jsonb_build_object('ok', false, 'code', 'duplicada');
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.objeciones_nivel
    WHERE jugador_objetor_id = v_objetor_id
      AND jugador_objetado_id = p_jugador_objetado_id
      AND estado = 'rechazada'
      AND omite_cooldown = false
      AND nivel_actual = v_nivel
      AND resolved_at > now() - interval '30 days'
  ) THEN
    RETURN jsonb_build_object('ok', false, 'code', 'cooldown');
  END IF;

  BEGIN
    INSERT INTO public.objeciones_nivel (
      jugador_objetado_id,
      jugador_objetor_id,
      nivel_actual,
      nivel_sugerido,
      motivo,
      estado,
      resolved_at,
      resolved_by,
      omite_cooldown
    ) VALUES (
      p_jugador_objetado_id,
      v_objetor_id,
      v_nivel,
      p_nivel_sugerido,
      v_motivo,
      'pendiente',
      NULL,
      NULL,
      false
    );
  EXCEPTION
    WHEN unique_violation THEN
      RETURN jsonb_build_object('ok', false, 'code', 'duplicada');
  END;

  RETURN jsonb_build_object('ok', true);
END;
$$;

-- ---------------------------------------------------------------------------
-- anon: solo lo que la web llama sin sesión.
-- vista_unirme: /unirme/[token] y GET /api/unirme/[token] antes del login.
-- enviar_encuesta_respuesta y encuesta_limite_alcanzado: la web comercial
-- usa la anon key y el token propio de la encuesta.
-- estado_invitacion ya no se llama: /invitacion/[token] redirige a /unirme.
-- Las policies RLS que usan is_admin / es_* son TO authenticated; la única
-- policy TO public (lectura de avatares) no llama a estas funciones.
-- ---------------------------------------------------------------------------

REVOKE ALL ON FUNCTION public.vista_unirme(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.vista_unirme(text) TO anon, authenticated, service_role;

REVOKE ALL ON FUNCTION public.enviar_encuesta_respuesta(
  text, text, text, text[], text, text[], text, text, text, text, text, text, text, text, text, boolean, text, text
) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.enviar_encuesta_respuesta(
  text, text, text, text[], text, text[], text, text, text, text, text, text, text, text, text, boolean, text, text
) TO anon;

REVOKE ALL ON FUNCTION public.encuesta_limite_alcanzado(text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.encuesta_limite_alcanzado(text, text) TO anon;

REVOKE ALL ON FUNCTION public.estado_invitacion(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.estado_invitacion(text) TO authenticated, service_role;

-- Helpers de permiso: authenticated los necesita en RLS y en la app.
REVOKE ALL ON FUNCTION public.es_superadmin() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.es_superadmin() TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.es_miembro_grupo(bigint) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.es_miembro_grupo(bigint) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.es_admin_grupo(bigint) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.es_admin_grupo(bigint) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.is_admin() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_admin() TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.jugador_id_sesion() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.jugador_id_sesion() TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.comparte_grupo_con(bigint) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.comparte_grupo_con(bigint) TO authenticated, service_role;

-- RPC de sesión. El servidor las llama con el JWT del usuario.
REVOKE ALL ON FUNCTION public.aceptar_invitacion_unirme(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.aceptar_invitacion_unirme(text) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.unirse_con_enlace(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.unirse_con_enlace(text) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.asegurar_ficha_propia(text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.asegurar_ficha_propia(text, text) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.crear_grupo_completo(
  text, text, text, text, time, integer, text, text, text, text, text, text
) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.crear_grupo_completo(
  text, text, text, text, time, integer, text, text, text, text, text, text
) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.crear_objecion_nivel(bigint, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.crear_objecion_nivel(bigint, text, text) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.nivel_ficha_jugador(bigint) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.nivel_ficha_jugador(bigint) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.registrar_inscripcion_partido(integer, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.registrar_inscripcion_partido(integer, text) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.admin_set_jugador_admin(integer, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_set_jugador_admin(integer, boolean) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.guardar_sistema_puntos(bigint, integer, integer, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.guardar_sistema_puntos(bigint, integer, integer, integer) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.recalcular_puntos_temporada_activa(bigint) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.recalcular_puntos_temporada_activa(bigint) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.listar_push_suscripciones() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.listar_push_suscripciones() TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.listar_push_suscripciones_baja(integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.listar_push_suscripciones_baja(integer) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.borrar_push_endpoints(text[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.borrar_push_endpoints(text[]) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.superadmin_metricas() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.superadmin_metricas() TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.superadmin_listar_grupos() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.superadmin_listar_grupos() TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.superadmin_listar_usuarios(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.superadmin_listar_usuarios(text) TO authenticated, service_role;

-- Triggers: el disparo no exige EXECUTE al rol de la sentencia.
REVOKE ALL ON FUNCTION public.quitar_admin_si_borra_usuario() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.asignar_grupo_invitacion() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.asignar_grupo_objecion() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.campo_pertenece_al_grupo() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.impedir_grupo_sin_admin() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.impedir_menos_de_dos_camisetas() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.protect_jugador_sensitive_columns() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.resolver_objeciones_tras_cambio_nivel() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.update_updated_at_column() FROM PUBLIC, anon, authenticated;

-- ---------------------------------------------------------------------------
-- search_path fijo. El cuerpo de jugadores_lista no cualifica tablas:
-- public, pg_temp. Las otras dos solo usan NEW y now().
-- ---------------------------------------------------------------------------
ALTER FUNCTION public.inscripcion_partido_abierta(timestamptz) SET search_path = public, pg_temp;
ALTER FUNCTION public.update_updated_at_column() SET search_path = public, pg_temp;
ALTER FUNCTION public.jugadores_lista() SET search_path = public, pg_temp;

NOTIFY pgrst, 'reload schema';
