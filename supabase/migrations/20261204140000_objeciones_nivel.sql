-- Objeciones al nivel de otro jugador.
-- Local y CI aplican este archivo con `supabase db reset`.
-- QA lo aplica el workflow `qa-migrations.yml` en cada push a develop.
-- Producción lo aplica el workflow `release.yml`.
-- No enlaza ni empuja a un proyecto remoto.

-- jugadores.id es integer en el esquema de estas migraciones y bigint en
-- QA/producción. La FK copia el tipo real para que el archivo aplique en los dos.
DO $$
DECLARE
  tipo text;
BEGIN
  SELECT pg_catalog.format_type(a.atttypid, a.atttypmod)
    INTO tipo
  FROM pg_catalog.pg_attribute a
  WHERE a.attrelid = 'public.jugadores'::regclass
    AND a.attname = 'id'
    AND NOT a.attisdropped;

  IF tipo IS NULL THEN
    RAISE EXCEPTION 'jugadores.id no existe';
  END IF;

  EXECUTE format($ddl$
    CREATE TABLE public.objeciones_nivel (
      id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
      jugador_objetado_id %1$s NOT NULL,
      jugador_objetor_id %1$s NOT NULL,
      nivel_actual text NOT NULL,
      nivel_sugerido text NOT NULL,
      motivo text,
      estado text NOT NULL DEFAULT 'pendiente',
      created_at timestamptz NOT NULL DEFAULT now(),
      resolved_at timestamptz,
      resolved_by uuid,
      omite_cooldown boolean NOT NULL DEFAULT false,
      CONSTRAINT objeciones_nivel_jugador_objetado_id_fkey
        FOREIGN KEY (jugador_objetado_id) REFERENCES public.jugadores(id) ON DELETE CASCADE,
      CONSTRAINT objeciones_nivel_jugador_objetor_id_fkey
        FOREIGN KEY (jugador_objetor_id) REFERENCES public.jugadores(id) ON DELETE CASCADE,
      CONSTRAINT objeciones_nivel_resolved_by_fkey
        FOREIGN KEY (resolved_by) REFERENCES auth.users(id) ON DELETE SET NULL,
      CONSTRAINT objeciones_nivel_distintos_check
        CHECK (jugador_objetado_id <> jugador_objetor_id),
      CONSTRAINT objeciones_nivel_nivel_actual_check
        CHECK (nivel_actual IN ('paquete', 'federado', 'leyenda')),
      CONSTRAINT objeciones_nivel_nivel_sugerido_check
        CHECK (nivel_sugerido IN ('paquete', 'federado', 'leyenda')),
      CONSTRAINT objeciones_nivel_niveles_distintos_check
        CHECK (nivel_sugerido <> nivel_actual),
      CONSTRAINT objeciones_nivel_motivo_check
        CHECK (motivo IS NULL OR char_length(motivo) <= 200),
      CONSTRAINT objeciones_nivel_estado_check
        CHECK (estado IN ('pendiente', 'aceptada', 'rechazada'))
    )
  $ddl$, tipo);
END $$;

COMMENT ON COLUMN public.objeciones_nivel.omite_cooldown IS
  'true si se cerró porque cambió jugadores.nivel. Esas filas no abren el cooldown de 30 días.';

-- Una pendiente por par. Las resueltas no entran: el mismo par puede repetir
-- después del cooldown o de un cambio de nivel.
CREATE UNIQUE INDEX objeciones_nivel_pendiente_par_idx
  ON public.objeciones_nivel (jugador_objetor_id, jugador_objetado_id)
  WHERE estado = 'pendiente';

CREATE INDEX objeciones_nivel_objetado_id_idx
  ON public.objeciones_nivel (jugador_objetado_id);

CREATE INDEX objeciones_nivel_objetor_id_idx
  ON public.objeciones_nivel (jugador_objetor_id);

CREATE INDEX objeciones_nivel_pendientes_fecha_idx
  ON public.objeciones_nivel (created_at)
  WHERE estado = 'pendiente';

CREATE INDEX objeciones_nivel_cooldown_idx
  ON public.objeciones_nivel (jugador_objetor_id, jugador_objetado_id, resolved_at DESC)
  WHERE estado = 'rechazada' AND omite_cooldown = false;

ALTER TABLE public.objeciones_nivel ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.objeciones_nivel FROM PUBLIC;
REVOKE ALL ON TABLE public.objeciones_nivel FROM anon;
REVOKE ALL ON TABLE public.objeciones_nivel FROM authenticated;

-- Sin INSERT: el alta pasa por crear_objecion_nivel. Un JWT no puede
-- colar estado, nivel_actual ni saltarse el cooldown por PostgREST.
GRANT SELECT, UPDATE, DELETE ON TABLE public.objeciones_nivel TO authenticated;
GRANT ALL ON TABLE public.objeciones_nivel TO service_role;
GRANT USAGE, SELECT ON SEQUENCE public.objeciones_nivel_id_seq TO authenticated, service_role;

-- El objetado y el resto no leen filas ajenas. El autor solo ve las suyas
-- (pendiente o cooldown). El admin ve todas.
CREATE POLICY "Objetor lee sus objeciones" ON public.objeciones_nivel
  FOR SELECT TO authenticated
  USING (
    jugador_objetor_id = (
      SELECT j.id FROM public.jugadores j
      WHERE j.user_id = (SELECT auth.uid())
    )
  );

CREATE POLICY "Admin lee objeciones" ON public.objeciones_nivel
  FOR SELECT TO authenticated
  USING ((SELECT public.is_admin()));

CREATE POLICY "Admin resuelve objeciones" ON public.objeciones_nivel
  FOR UPDATE TO authenticated
  USING ((SELECT public.is_admin()))
  WITH CHECK ((SELECT public.is_admin()));

-- El borrado en cascada de un jugador de prueba (dorsal >= 10000) pasa por
-- esta política: sin DELETE, la cascada no elimina la objeción.
CREATE POLICY "Admin borra objeciones" ON public.objeciones_nivel
  FOR DELETE TO authenticated
  USING ((SELECT public.is_admin()));

-- Cualquier cambio de jugadores.nivel cierra las pendientes de ese jugador.
-- Aceptada si el nuevo nivel es el sugerido; si no, rechazada. omite_cooldown
-- evita los 30 días: el objetor puede volver a objetar el nivel nuevo.
CREATE OR REPLACE FUNCTION public.resolver_objeciones_tras_cambio_nivel()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF NEW.nivel IS NOT DISTINCT FROM OLD.nivel THEN
    RETURN NEW;
  END IF;

  UPDATE public.objeciones_nivel
  SET
    estado = CASE
      WHEN NEW.nivel IS NOT NULL AND nivel_sugerido = NEW.nivel THEN 'aceptada'
      ELSE 'rechazada'
    END,
    resolved_at = now(),
    resolved_by = auth.uid(),
    omite_cooldown = true
  WHERE jugador_objetado_id = NEW.id
    AND estado = 'pendiente';

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS resolver_objeciones_tras_cambio_nivel ON public.jugadores;
CREATE TRIGGER resolver_objeciones_tras_cambio_nivel
  AFTER UPDATE OF nivel ON public.jugadores
  FOR EACH ROW
  EXECUTE FUNCTION public.resolver_objeciones_tras_cambio_nivel();

REVOKE ALL ON FUNCTION public.resolver_objeciones_tras_cambio_nivel() FROM PUBLIC;

-- Versión vigente de 20261201120000, más el bloqueo del nivel ya asignado.
-- El nombre sigue siendo editable. El enlace de invitación usa
-- app.trusted_account_link. La columna telefono ya no existe.
CREATE OR REPLACE FUNCTION public.protect_jugador_sensitive_columns()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  trusted boolean := coalesce(current_setting('app.trusted_account_link', true), '') = 'on';
  actor text := coalesce(auth.jwt() ->> 'role', '');
BEGIN
  IF public.is_admin() OR trusted OR actor NOT IN ('authenticated', 'anon') THEN
    RETURN NEW;
  END IF;

  IF NEW.dorsal IS DISTINCT FROM OLD.dorsal THEN
    RAISE EXCEPTION 'No autorizado a modificar el dorsal'
      USING ERRCODE = '42501';
  END IF;

  IF NEW.user_id IS DISTINCT FROM OLD.user_id THEN
    RAISE EXCEPTION 'No autorizado a modificar la cuenta vinculada'
      USING ERRCODE = '42501';
  END IF;

  IF OLD.nivel IS NOT NULL AND NEW.nivel IS DISTINCT FROM OLD.nivel THEN
    RAISE EXCEPTION 'El nivel lo ajusta el administrador'
      USING ERRCODE = '42501';
  END IF;

  RETURN NEW;
END;
$$;

-- Alta única. El llamador no elige nivel_actual, estado ni el cooldown.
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

REVOKE ALL ON FUNCTION public.crear_objecion_nivel(bigint, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.crear_objecion_nivel(bigint, text, text) TO authenticated;

-- El nivel de la ficha solo sale si hay sesión. anon no tiene la columna.
CREATE OR REPLACE FUNCTION public.nivel_ficha_jugador(p_id bigint)
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT CASE
    WHEN auth.uid() IS NULL THEN NULL
    ELSE (SELECT j.nivel FROM public.jugadores j WHERE j.id = p_id)
  END;
$$;

REVOKE ALL ON FUNCTION public.nivel_ficha_jugador(bigint) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.nivel_ficha_jugador(bigint) TO authenticated;

REVOKE SELECT (nivel) ON TABLE public.jugadores FROM PUBLIC;
REVOKE SELECT (nivel) ON TABLE public.jugadores FROM anon;

NOTIFY pgrst, 'reload schema';
