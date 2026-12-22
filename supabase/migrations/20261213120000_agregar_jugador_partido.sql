-- Alta de un jugador hecha por el admin.
-- El cupo de 16 y el orden de llegada del suplente tienen que resolverse
-- en la misma transacción que el INSERT: es el mismo bloqueo de la fila
-- de `partidos` y el mismo nextval que `registrar_inscripcion_partido`.
-- Desde el cliente de PostgREST no se puede llamar a nextval ni mantener
-- ese bloqueo entre dos peticiones.
--
-- No rellena `baja_titular_en`. Añadir directamente como baja no libera
-- una plaza de titular y no abre la ventana del push de baja.
-- CUPO_TITULARES = 16 (src/lib/inscripcionPartido.ts).

CREATE OR REPLACE FUNCTION public.agregar_jugador_partido(
  p_partido_id integer,
  p_jugador_id integer,
  p_estado text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_orden bigint;
  v_titulares integer;
  v_id integer;
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_admin() THEN
    RETURN jsonb_build_object('ok', false, 'code', 'sin_permiso');
  END IF;

  IF p_estado IS NULL OR p_estado NOT IN ('titular', 'suplente', 'baja') THEN
    RETURN jsonb_build_object('ok', false, 'code', 'estado_invalido');
  END IF;

  IF p_partido_id IS NULL OR p_jugador_id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 'datos_invalidos');
  END IF;

  -- Misma fila que la inscripción del jugador, para que las dos altas
  -- no se salten el cupo de 16.
  PERFORM 1
  FROM public.partidos
  WHERE id = p_partido_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'code', 'partido_no_encontrado');
  END IF;

  PERFORM 1
  FROM public.jugadores
  WHERE id = p_jugador_id;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'code', 'jugador_no_encontrado');
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.alineaciones
    WHERE partido_id = p_partido_id
      AND jugador_id = p_jugador_id
  ) THEN
    RETURN jsonb_build_object('ok', false, 'code', '23505');
  END IF;

  IF p_estado = 'titular' THEN
    SELECT count(*)::integer INTO v_titulares
    FROM public.alineaciones
    WHERE partido_id = p_partido_id
      AND estado = 'titular';

    IF v_titulares >= 16 THEN
      RETURN jsonb_build_object('ok', false, 'code', 'cupo_titulares');
    END IF;
  END IF;

  IF p_estado = 'suplente' THEN
    v_orden := nextval('public.alineaciones_orden_llegada_seq');
  ELSE
    v_orden := NULL;
  END IF;

  INSERT INTO public.alineaciones (
    partido_id,
    jugador_id,
    estado,
    orden_llegada,
    baja_titular_en
  )
  VALUES (
    p_partido_id,
    p_jugador_id,
    p_estado,
    v_orden,
    NULL
  )
  RETURNING id INTO v_id;

  RETURN jsonb_build_object(
    'ok', true,
    'id', v_id,
    'estado', p_estado,
    'orden_llegada', v_orden,
    'jugador_id', p_jugador_id,
    'partido_id', p_partido_id
  );
EXCEPTION
  WHEN unique_violation THEN
    RETURN jsonb_build_object('ok', false, 'code', '23505');
END;
$$;

REVOKE ALL ON FUNCTION public.agregar_jugador_partido(integer, integer, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.agregar_jugador_partido(integer, integer, text) TO authenticated, service_role;

GRANT USAGE, SELECT ON SEQUENCE public.alineaciones_orden_llegada_seq TO authenticated, service_role;

NOTIFY pgrst, 'reload schema';
