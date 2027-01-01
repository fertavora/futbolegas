-- Cierra el aviso de comentarios: la RPC solo responde a quien acaba de
-- comentar ese partido, no reclama la ventana si el destinatario no tiene
-- suscripción, y un miembro no puede borrar suscripciones ajenas.
-- Timestamp posterior a 20270101225000.

CREATE OR REPLACE FUNCTION public.comentarios_partido_antes_escritura()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_grupo bigint;
  v_ficha bigint;
  v_recientes integer;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF NEW.partido_id IS DISTINCT FROM OLD.partido_id
       OR NEW.jugador_id IS DISTINCT FROM OLD.jugador_id
       OR NEW.user_id IS DISTINCT FROM OLD.user_id
       OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
      RAISE EXCEPTION 'No se puede cambiar el autor ni el partido'
        USING ERRCODE = '42501';
    END IF;
    NEW.texto := btrim(NEW.texto);
    NEW.updated_at := now();
    RETURN NEW;
  END IF;

  IF auth.uid() IS NULL OR NEW.user_id IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'No autorizado' USING ERRCODE = '42501';
  END IF;

  SELECT p.grupo_id INTO v_grupo
  FROM public.partidos p
  WHERE p.id = NEW.partido_id;
  IF v_grupo IS NULL OR NOT public.es_miembro_grupo(v_grupo) THEN
    RAISE EXCEPTION 'No autorizado' USING ERRCODE = '42501';
  END IF;

  IF NOT public.partido_esta_jugado(NEW.partido_id) THEN
    RAISE EXCEPTION 'El partido aún no se ha jugado' USING ERRCODE = 'P0001';
  END IF;

  v_ficha := public.jugador_id_sesion();
  IF v_ficha IS NULL OR NEW.jugador_id IS DISTINCT FROM v_ficha THEN
    RAISE EXCEPTION 'Hace falta una ficha para comentar' USING ERRCODE = '42501';
  END IF;

  NEW.texto := btrim(NEW.texto);
  NEW.created_at := now();
  NEW.updated_at := now();

  SELECT count(*)::integer INTO v_recientes
  FROM public.comentarios_partido c
  WHERE c.user_id = NEW.user_id
    AND c.created_at > now() - interval '1 minute';
  IF v_recientes >= 5 THEN
    RAISE EXCEPTION 'Demasiados comentarios seguidos' USING ERRCODE = 'P0001';
  END IF;

  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.reacciones_partido_antes_insert()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_grupo bigint;
  v_ficha bigint;
BEGIN
  IF auth.uid() IS NULL OR NEW.user_id IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'No autorizado' USING ERRCODE = '42501';
  END IF;

  SELECT p.grupo_id INTO v_grupo
  FROM public.partidos p
  WHERE p.id = NEW.partido_id;
  IF v_grupo IS NULL OR NOT public.es_miembro_grupo(v_grupo) THEN
    RAISE EXCEPTION 'No autorizado' USING ERRCODE = '42501';
  END IF;

  IF NOT public.partido_esta_jugado(NEW.partido_id) THEN
    RAISE EXCEPTION 'El partido aún no se ha jugado' USING ERRCODE = 'P0001';
  END IF;

  v_ficha := public.jugador_id_sesion();
  IF v_ficha IS NULL OR NEW.jugador_id IS DISTINCT FROM v_ficha THEN
    RAISE EXCEPTION 'Hace falta una ficha para reaccionar' USING ERRCODE = '42501';
  END IF;

  NEW.created_at := now();
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.tomar_avisos_comentarios_partido(p_partido_id bigint)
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
  v_uid uuid := auth.uid();
  v_grupo bigint;
  v_fecha text;
  v_dest uuid;
  v_prev timestamptz;
  v_cantidad integer;
  v_claimed uuid;
BEGIN
  IF v_uid IS NULL OR p_partido_id IS NULL THEN
    RETURN;
  END IF;

  SELECT p.grupo_id, p.fecha::text
    INTO v_grupo, v_fecha
  FROM public.partidos p
  WHERE p.id = p_partido_id;

  IF v_grupo IS NULL OR NOT public.es_miembro_grupo(v_grupo) THEN
    RETURN;
  END IF;

  IF NOT public.partido_esta_jugado(p_partido_id) THEN
    RETURN;
  END IF;

  -- Misma idea que la baja: solo quien acaba de provocar el aviso puede
  -- leer las suscripciones necesarias para enviarlo.
  IF NOT EXISTS (
    SELECT 1
    FROM public.comentarios_partido c
    WHERE c.partido_id = p_partido_id
      AND c.user_id = v_uid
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
      AND j.user_id IS DISTINCT FROM v_uid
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

-- Un jugador no borra suscripciones ajenas. Las caducadas las limpia el
-- siguiente envío de admin, igual que el resto de avisos de partido.
REVOKE ALL ON FUNCTION public.borrar_push_endpoints_comentarios(bigint, text[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.borrar_push_endpoints_comentarios(bigint, text[]) TO service_role;

REVOKE ALL ON FUNCTION public.tomar_avisos_comentarios_partido(bigint) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.tomar_avisos_comentarios_partido(bigint) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.comentarios_partido_antes_escritura() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.reacciones_partido_antes_insert() FROM PUBLIC, anon, authenticated;
