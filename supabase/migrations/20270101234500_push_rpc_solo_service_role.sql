-- Las RPC que devuelven endpoint, p256dh y auth de otros usuarios, o que
-- reclaman la ventana de avisos, solo las ejecuta service_role.
-- El servidor valida antes el JWT (admin, o el jugador de la baja / del comentario).
-- Timestamp posterior a 20270101233000.

CREATE OR REPLACE FUNCTION public.listar_push_suscripciones()
RETURNS TABLE (
  id integer,
  endpoint text,
  p256dh text,
  auth text,
  jugador_id integer,
  user_id uuid,
  es_admin boolean
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    RETURN;
  END IF;

  RETURN QUERY
    SELECT s.id, s.endpoint, s.p256dh, s.auth, s.jugador_id, s.user_id, s.es_admin
    FROM public.push_subscriptions AS s;
END;
$$;

DROP FUNCTION IF EXISTS public.listar_push_suscripciones_baja(integer);

CREATE OR REPLACE FUNCTION public.listar_push_suscripciones_baja(
  p_partido_id integer,
  p_user_id uuid
)
RETURNS TABLE (
  id integer,
  endpoint text,
  p256dh text,
  auth text,
  jugador_id integer,
  user_id uuid,
  es_admin boolean
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_jugador integer;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    RETURN;
  END IF;
  IF p_partido_id IS NULL OR p_user_id IS NULL THEN
    RETURN;
  END IF;

  SELECT j.id INTO v_jugador
  FROM public.jugadores j
  WHERE j.user_id = p_user_id;

  IF v_jugador IS NULL THEN
    RETURN;
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.alineaciones a
    WHERE a.partido_id = p_partido_id
      AND a.jugador_id = v_jugador
      AND a.estado = 'baja'
      AND a.baja_titular_en IS NOT NULL
      AND a.baja_titular_en > now() - interval '10 minutes'
  ) THEN
    RETURN;
  END IF;

  RETURN QUERY
    SELECT s.id, s.endpoint, s.p256dh, s.auth, s.jugador_id, s.user_id, s.es_admin
    FROM public.push_subscriptions AS s
    WHERE s.user_id IS DISTINCT FROM p_user_id
      AND (s.jugador_id IS NULL OR s.jugador_id IS DISTINCT FROM v_jugador)
      AND (
        s.es_admin
        OR (
          s.jugador_id IS NOT NULL
          AND EXISTS (
            SELECT 1
            FROM public.jugadores j2
            WHERE j2.id = s.jugador_id
              AND j2.user_id IS NOT NULL
          )
        )
      );
END;
$$;

CREATE OR REPLACE FUNCTION public.borrar_push_endpoints(p_endpoints text[])
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;
  IF p_endpoints IS NULL OR cardinality(p_endpoints) = 0 OR cardinality(p_endpoints) > 500 THEN
    RETURN;
  END IF;
  DELETE FROM public.push_subscriptions WHERE endpoint = ANY(p_endpoints);
END;
$$;

DROP FUNCTION IF EXISTS public.tomar_avisos_comentarios_partido(bigint);

CREATE OR REPLACE FUNCTION public.tomar_avisos_comentarios_partido(
  p_partido_id bigint,
  p_autor_id uuid
)
RETURNS TABLE (
  endpoint text,
  p256dh text,
  auth text,
  jugador_id integer,
  user_id uuid,
  es_admin boolean,
  cantidad integer,
  fecha text
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_grupo bigint;
  v_fecha text;
  v_dest uuid;
  v_prev timestamptz;
  v_cantidad integer;
  v_claimed uuid;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    RETURN;
  END IF;
  IF p_partido_id IS NULL OR p_autor_id IS NULL THEN
    RETURN;
  END IF;

  SELECT p.grupo_id, p.fecha::text
    INTO v_grupo, v_fecha
  FROM public.partidos p
  WHERE p.id = p_partido_id;

  IF v_grupo IS NULL THEN
    RETURN;
  END IF;

  IF NOT public.partido_esta_jugado(p_partido_id) THEN
    RETURN;
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.comentarios_partido c
    WHERE c.partido_id = p_partido_id
      AND c.user_id = p_autor_id
      AND c.created_at > now() - interval '2 minutes'
  ) THEN
    RETURN;
  END IF;

  FOR v_dest IN
    SELECT DISTINCT j.user_id
    FROM public.alineaciones a
    JOIN public.jugadores j ON j.id = a.jugador_id
    WHERE a.partido_id = p_partido_id
      AND j.user_id IS NOT NULL
      AND j.user_id IS DISTINCT FROM p_autor_id
      AND COALESCE(
        (SELECT pref.aviso_comentarios FROM public.preferencias_aviso pref WHERE pref.user_id = j.user_id),
        true
      )
  LOOP
    IF NOT EXISTS (
      SELECT 1 FROM public.push_subscriptions s WHERE s.user_id = v_dest
    ) THEN
      CONTINUE;
    END IF;

    SELECT a.avisado_at INTO v_prev
    FROM public.comentarios_partido_avisos a
    WHERE a.partido_id = p_partido_id
      AND a.user_id = v_dest;

    IF v_prev IS NOT NULL AND v_prev > now() - interval '30 minutes' THEN
      CONTINUE;
    END IF;

    SELECT count(*)::integer INTO v_cantidad
    FROM public.comentarios_partido c
    WHERE c.partido_id = p_partido_id
      AND c.user_id IS DISTINCT FROM v_dest
      AND (v_prev IS NULL OR c.created_at > v_prev);

    IF v_cantidad IS NULL OR v_cantidad < 1 THEN
      CONTINUE;
    END IF;

    INSERT INTO public.comentarios_partido_avisos (partido_id, user_id, avisado_at)
    VALUES (p_partido_id, v_dest, now())
    ON CONFLICT (partido_id, user_id) DO UPDATE
      SET avisado_at = now()
      WHERE public.comentarios_partido_avisos.avisado_at <= now() - interval '30 minutes'
    RETURNING public.comentarios_partido_avisos.user_id INTO v_claimed;

    IF v_claimed IS NULL THEN
      CONTINUE;
    END IF;

    RETURN QUERY
      SELECT s.endpoint, s.p256dh, s.auth, s.jugador_id, s.user_id, s.es_admin, v_cantidad, v_fecha
      FROM public.push_subscriptions s
      WHERE s.user_id = v_dest;
  END LOOP;
END;
$$;

REVOKE ALL ON FUNCTION public.listar_push_suscripciones() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.listar_push_suscripciones() TO service_role;

REVOKE ALL ON FUNCTION public.listar_push_suscripciones_baja(integer, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.listar_push_suscripciones_baja(integer, uuid) TO service_role;

REVOKE ALL ON FUNCTION public.borrar_push_endpoints(text[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.borrar_push_endpoints(text[]) TO service_role;

REVOKE ALL ON FUNCTION public.tomar_avisos_comentarios_partido(bigint, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.tomar_avisos_comentarios_partido(bigint, uuid) TO service_role;
