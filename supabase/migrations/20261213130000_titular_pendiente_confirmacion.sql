-- Un suplente puede pasar a titular «a confirmar». Ocupa plaza del cupo de
-- 16 hasta que confirma o deja de ser titular. La marca solo puede estar
-- encendida en un titular.
--
-- promover_suplente_a_titular bloquea la fila de partidos, igual que el alta
-- del admin y la inscripción del jugador, para no saltarse el cupo.
-- registrar_inscripcion_partido apaga la marca al confirmar titularidad
-- (aunque el estado ya sea titular) y al pasar a suplente o a baja.

ALTER TABLE public.alineaciones
  ADD COLUMN IF NOT EXISTS pendiente_confirmacion boolean NOT NULL DEFAULT false;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'alineaciones_pendiente_solo_titular'
  ) THEN
    ALTER TABLE public.alineaciones
      ADD CONSTRAINT alineaciones_pendiente_solo_titular
      CHECK (NOT pendiente_confirmacion OR estado = 'titular');
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.promover_suplente_a_titular(
  p_partido_id integer,
  p_jugador_id integer
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_id integer;
  v_estado text;
  v_titulares integer;
  v_user uuid;
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_admin() THEN
    RETURN jsonb_build_object('ok', false, 'code', 'sin_permiso');
  END IF;

  IF p_partido_id IS NULL OR p_jugador_id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 'datos_invalidos');
  END IF;

  -- Misma fila que el alta y la inscripción: el cupo de 16 se serializa.
  PERFORM 1
  FROM public.partidos
  WHERE id = p_partido_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'code', 'partido_no_encontrado');
  END IF;

  SELECT a.id, a.estado
  INTO v_id, v_estado
  FROM public.alineaciones a
  WHERE a.partido_id = p_partido_id
    AND a.jugador_id = p_jugador_id
  FOR UPDATE;

  IF NOT FOUND OR v_estado IS DISTINCT FROM 'suplente' THEN
    RETURN jsonb_build_object('ok', false, 'code', 'no_es_suplente');
  END IF;

  SELECT count(*)::integer INTO v_titulares
  FROM public.alineaciones
  WHERE partido_id = p_partido_id
    AND estado = 'titular';

  IF v_titulares >= 16 THEN
    RETURN jsonb_build_object('ok', false, 'code', 'cupo_titulares');
  END IF;

  UPDATE public.alineaciones
  SET estado = 'titular',
      pendiente_confirmacion = true,
      orden_llegada = NULL,
      baja_titular_en = NULL
  WHERE id = v_id;

  SELECT j.user_id INTO v_user
  FROM public.jugadores j
  WHERE j.id = p_jugador_id;

  RETURN jsonb_build_object(
    'ok', true,
    'id', v_id,
    'estado', 'titular',
    'pendiente_confirmacion', true,
    'orden_llegada', NULL,
    'jugador_id', p_jugador_id,
    'user_id', v_user
  );
END;
$$;

REVOKE ALL ON FUNCTION public.promover_suplente_a_titular(integer, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.promover_suplente_a_titular(integer, integer) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.registrar_inscripcion_partido(
  p_partido_id integer,
  p_estado text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_jugador integer;
  v_fecha timestamptz;
  v_id integer;
  v_anterior text;
  v_orden bigint;
  v_titulares integer;
  v_pendiente boolean;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 'sin_sesion');
  END IF;

  IF p_estado IS NULL OR p_estado NOT IN ('titular', 'suplente', 'baja') THEN
    RETURN jsonb_build_object('ok', false, 'code', 'estado_invalido');
  END IF;

  IF p_partido_id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 'partido_no_encontrado');
  END IF;

  SELECT j.id INTO v_jugador
  FROM public.jugadores j
  WHERE j.user_id = v_uid;

  IF v_jugador IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 'sin_ficha');
  END IF;

  -- Serializa el cupo de 16 titulares entre jugadores. El admin no pasa por aquí.
  SELECT p.fecha INTO v_fecha
  FROM public.partidos p
  WHERE p.id = p_partido_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'code', 'partido_no_encontrado');
  END IF;

  IF NOT public.inscripcion_partido_abierta(v_fecha) THEN
    RETURN jsonb_build_object('ok', false, 'code', 'inscripcion_cerrada');
  END IF;

  SELECT a.id, a.estado, a.orden_llegada, a.pendiente_confirmacion
  INTO v_id, v_anterior, v_orden, v_pendiente
  FROM public.alineaciones a
  WHERE a.partido_id = p_partido_id
    AND a.jugador_id = v_jugador
  FOR UPDATE;

  -- Confirmar titularidad no cambia el estado: solo apaga la marca.
  -- Suplente o baja también la apagan, en el UPDATE de más abajo.
  IF v_id IS NOT NULL AND v_anterior = p_estado THEN
    IF v_pendiente THEN
      UPDATE public.alineaciones
      SET pendiente_confirmacion = false
      WHERE id = v_id;
      v_pendiente := false;
    END IF;

    RETURN jsonb_build_object(
      'ok', true,
      'id', v_id,
      'estado', p_estado,
      'estado_anterior', v_anterior,
      'orden_llegada', v_orden,
      'pendiente_confirmacion', false,
      'jugador_id', v_jugador
    );
  END IF;

  IF p_estado = 'titular' AND v_anterior IS DISTINCT FROM 'titular' THEN
    SELECT count(*)::integer INTO v_titulares
    FROM public.alineaciones a
    WHERE a.partido_id = p_partido_id
      AND a.estado = 'titular'
      AND a.jugador_id IS DISTINCT FROM v_jugador;

    IF v_titulares >= 16 THEN
      RETURN jsonb_build_object('ok', false, 'code', 'cupo_titulares');
    END IF;
  END IF;

  IF p_estado = 'suplente' AND v_anterior IS DISTINCT FROM 'suplente' THEN
    v_orden := nextval('public.alineaciones_orden_llegada_seq');
  ELSIF p_estado IS DISTINCT FROM 'suplente' THEN
    v_orden := NULL;
  END IF;

  IF v_id IS NULL THEN
    INSERT INTO public.alineaciones (
      partido_id,
      jugador_id,
      estado,
      orden_llegada,
      baja_titular_en,
      pendiente_confirmacion
    )
    VALUES (
      p_partido_id,
      v_jugador,
      p_estado,
      v_orden,
      NULL,
      false
    )
    RETURNING id INTO v_id;
  ELSE
    UPDATE public.alineaciones
    SET estado = p_estado,
        orden_llegada = v_orden,
        pendiente_confirmacion = false,
        baja_titular_en = CASE
          WHEN p_estado = 'baja' AND v_anterior = 'titular' THEN now()
          ELSE NULL
        END
    WHERE id = v_id;
  END IF;

  RETURN jsonb_build_object(
    'ok', true,
    'id', v_id,
    'estado', p_estado,
    'estado_anterior', v_anterior,
    'orden_llegada', v_orden,
    'pendiente_confirmacion', false,
    'jugador_id', v_jugador
  );
END;
$$;

NOTIFY pgrst, 'reload schema';
