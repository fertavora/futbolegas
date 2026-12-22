-- Inscripción del jugador en un partido: titular (máximo 16), suplente o baja.
-- La RLS de alineaciones sigue cerrada a escritura de admin. El jugador
-- vinculado solo cambia su propia fila a través de la RPC.
--
-- Local y CI aplican este archivo con `supabase db reset`.
-- Producción no lo aplica sola: hay que ejecutarlo a mano.
-- En QA lo aplica el deploy de develop si esta versión no está en schema_migrations.

ALTER TABLE public.alineaciones
  ADD COLUMN IF NOT EXISTS estado text,
  ADD COLUMN IF NOT EXISTS orden_llegada bigint,
  ADD COLUMN IF NOT EXISTS baja_titular_en timestamptz;

UPDATE public.alineaciones
SET estado = 'titular'
WHERE estado IS NULL;

ALTER TABLE public.alineaciones
  ALTER COLUMN estado SET DEFAULT 'titular';

ALTER TABLE public.alineaciones
  ALTER COLUMN estado SET NOT NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'alineaciones_estado_valido'
  ) THEN
    ALTER TABLE public.alineaciones
      ADD CONSTRAINT alineaciones_estado_valido
      CHECK (estado IN ('titular', 'suplente', 'baja'));
  END IF;
END $$;

CREATE SEQUENCE IF NOT EXISTS public.alineaciones_orden_llegada_seq;

CREATE INDEX IF NOT EXISTS idx_alineaciones_partido_estado
  ON public.alineaciones (partido_id, estado);

-- `partidos.fecha` guarda la hora de pared como instante UTC (sin offset).
-- El día del partido es esa fecha, y «hoy» es el día en Europe/Madrid.
-- Abierto solo si el día de Madrid es anterior al día del partido.
CREATE OR REPLACE FUNCTION public.inscripcion_partido_abierta(p_fecha timestamptz)
RETURNS boolean
LANGUAGE sql
STABLE
AS $$
  SELECT p_fecha IS NOT NULL
    AND (now() AT TIME ZONE 'Europe/Madrid')::date < (p_fecha AT TIME ZONE 'UTC')::date;
$$;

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

  SELECT a.id, a.estado, a.orden_llegada
  INTO v_id, v_anterior, v_orden
  FROM public.alineaciones a
  WHERE a.partido_id = p_partido_id
    AND a.jugador_id = v_jugador
  FOR UPDATE;

  IF v_id IS NOT NULL AND v_anterior = p_estado THEN
    RETURN jsonb_build_object(
      'ok', true,
      'id', v_id,
      'estado', p_estado,
      'estado_anterior', v_anterior,
      'orden_llegada', v_orden,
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
      baja_titular_en
    )
    VALUES (
      p_partido_id,
      v_jugador,
      p_estado,
      v_orden,
      NULL
    )
    RETURNING id INTO v_id;
  ELSE
    UPDATE public.alineaciones
    SET estado = p_estado,
        orden_llegada = v_orden,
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
    'jugador_id', v_jugador
  );
END;
$$;

-- Solo en la ventana que sigue a una baja de titular hecha por el propio
-- jugador. Devuelve las suscripciones activas de jugadores con ficha y de
-- admins, sin la cuenta que se da de baja. No exige JWT de admin ni service_role.
CREATE OR REPLACE FUNCTION public.listar_push_suscripciones_baja(p_partido_id integer)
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
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_jugador integer;
BEGIN
  IF v_uid IS NULL OR p_partido_id IS NULL THEN
    RETURN;
  END IF;

  SELECT j.id INTO v_jugador
  FROM public.jugadores j
  WHERE j.user_id = v_uid;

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
    WHERE s.user_id IS DISTINCT FROM v_uid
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

REVOKE ALL ON FUNCTION public.inscripcion_partido_abierta(timestamptz) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.inscripcion_partido_abierta(timestamptz) TO anon, authenticated, service_role;

REVOKE ALL ON FUNCTION public.registrar_inscripcion_partido(integer, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.registrar_inscripcion_partido(integer, text) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.listar_push_suscripciones_baja(integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.listar_push_suscripciones_baja(integer) TO authenticated, service_role;

NOTIFY pgrst, 'reload schema';
