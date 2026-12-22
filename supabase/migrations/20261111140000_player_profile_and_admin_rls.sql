-- Perfil de jugador y separación admin / jugador.
-- Local y CI aplican este archivo con `supabase db reset`.
-- Producción no lo aplica sola: hay que ejecutar el mismo SQL a mano.
-- En QA lo aplica el deploy de develop si esta versión no está en schema_migrations.

ALTER TABLE jugadores
  ADD COLUMN telefono text,
  ADD COLUMN user_id uuid UNIQUE REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN posicion_principal text,
  ADD COLUMN posicion_alternativa text,
  ADD COLUMN nivel text;

ALTER TABLE jugadores
  ADD CONSTRAINT jugadores_telefono_e164_unique UNIQUE (telefono),
  ADD CONSTRAINT jugadores_telefono_e164_check
    CHECK (telefono IS NULL OR telefono ~ '^\+34\d{9}$'),
  ADD CONSTRAINT jugadores_posicion_principal_check
    CHECK (posicion_principal IS NULL OR posicion_principal IN ('defensa', 'mediocampista', 'delantero')),
  ADD CONSTRAINT jugadores_posicion_alternativa_check
    CHECK (posicion_alternativa IS NULL OR posicion_alternativa IN ('defensa', 'mediocampista', 'delantero')),
  ADD CONSTRAINT jugadores_nivel_check
    CHECK (nivel IS NULL OR nivel IN ('paquete', 'federado', 'leyenda')),
  ADD CONSTRAINT jugadores_posiciones_distintas_check
    CHECK (
      posicion_alternativa IS NULL
      OR posicion_principal IS NULL
      OR posicion_alternativa <> posicion_principal
    );

CREATE INDEX idx_jugadores_user_id ON jugadores(user_id);

-- El anon key es público. Sin el GRANT por columnas, un SELECT * de jugadores
-- devuelve el teléfono. created_at y updated_at no van en la lista: solo las
-- crea el esquema local, QA y producción no las tienen, y la ficha no las lee.
-- Nombrarlas aquí hace fallar este GRANT y, en una transacción, el archivo entero.
REVOKE ALL ON TABLE public.jugadores FROM PUBLIC;
REVOKE ALL ON TABLE public.jugadores FROM anon;
GRANT SELECT (
  id,
  nombre,
  dorsal,
  posicion_principal,
  posicion_alternativa,
  nivel
) ON TABLE public.jugadores TO anon;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.jugadores TO authenticated;
GRANT ALL ON TABLE public.jugadores TO service_role;
GRANT USAGE, SELECT ON SEQUENCE public.jugadores_id_seq TO authenticated, service_role;
GRANT USAGE, SELECT ON SEQUENCE public.partidos_id_seq TO authenticated, service_role;
GRANT USAGE, SELECT ON SEQUENCE public.alineaciones_id_seq TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.normalize_e164(p text)
RETURNS text
LANGUAGE plpgsql
IMMUTABLE
AS $$
DECLARE
  digits text;
BEGIN
  IF p IS NULL OR btrim(p) = '' THEN
    RETURN NULL;
  END IF;

  digits := regexp_replace(btrim(p), '\D', '', 'g');

  IF digits LIKE '0034%' THEN
    digits := substring(digits FROM 3);
  END IF;

  IF digits LIKE '34%' AND length(digits) = 11 THEN
    RETURN '+' || digits;
  END IF;

  IF length(digits) = 9 THEN
    RETURN '+34' || digits;
  END IF;

  -- Mismo criterio que la UI: móvil español +34 y 9 cifras. Otro país no entra.
  RETURN NULL;
END;
$$;

-- Lee el rol del JWT. Quitarlo en app_metadata no surte efecto hasta el siguiente
-- refresh del token: el usuario no puede escribir app_metadata por su cuenta.
CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT coalesce(auth.jwt() -> 'app_metadata' ->> 'role', '') = 'admin';
$$;

CREATE OR REPLACE FUNCTION public.telefono_esta_registrado(p_telefono text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.jugadores
    WHERE public.normalize_e164(telefono) = public.normalize_e164(p_telefono)
  );
$$;

CREATE OR REPLACE FUNCTION public.telefono_disponible_para_mi(p_telefono text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT NOT EXISTS (
    SELECT 1
    FROM public.jugadores
    WHERE public.normalize_e164(telefono) = public.normalize_e164(p_telefono)
      AND user_id IS DISTINCT FROM auth.uid()
  );
$$;

-- Solo el teléfono ya verificado en el JWT puede escribirse en la fila del jugador.
CREATE OR REPLACE FUNCTION public.aplicar_telefono_verificado()
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  normalized text;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'unauthorized' USING ERRCODE = '42501';
  END IF;

  normalized := public.normalize_e164(auth.jwt() ->> 'phone');
  IF normalized IS NULL THEN
    RETURN NULL;
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.jugadores
    WHERE public.normalize_e164(telefono) = normalized
      AND user_id IS DISTINCT FROM v_uid
  ) THEN
    RAISE EXCEPTION 'telefono en uso' USING ERRCODE = '23505';
  END IF;

  PERFORM set_config('app.trusted_phone_sync', 'on', true);

  UPDATE public.jugadores
  SET user_id = v_uid
  WHERE user_id IS NULL
    AND public.normalize_e164(telefono) = normalized;

  UPDATE public.jugadores
  SET telefono = normalized
  WHERE user_id = v_uid
    AND public.normalize_e164(telefono) IS DISTINCT FROM normalized;

  RETURN normalized;
END;
$$;

CREATE OR REPLACE FUNCTION public.link_mi_jugador()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  normalized text;
BEGIN
  IF v_uid IS NULL THEN
    RETURN;
  END IF;

  normalized := public.normalize_e164(auth.jwt() ->> 'phone');
  IF normalized IS NULL THEN
    RETURN;
  END IF;

  PERFORM set_config('app.trusted_phone_sync', 'on', true);

  UPDATE public.jugadores
  SET user_id = v_uid
  WHERE user_id IS NULL
    AND public.normalize_e164(telefono) = normalized;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_set_jugador_telefono(p_jugador_id integer, p_telefono text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_user uuid;
  normalized text;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;

  SELECT user_id INTO v_user
  FROM public.jugadores
  WHERE id = p_jugador_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'jugador no encontrado' USING ERRCODE = 'P0002';
  END IF;

  IF p_telefono IS NULL OR btrim(p_telefono) = '' THEN
    PERFORM set_config('app.trusted_phone_sync', 'on', true);
    UPDATE public.jugadores SET telefono = NULL WHERE id = p_jugador_id;
    IF v_user IS NOT NULL THEN
      UPDATE auth.users
      SET
        phone = NULL,
        phone_change = '',
        phone_change_token = ''
      WHERE id = v_user;

      UPDATE auth.identities
      SET identity_data = COALESCE(identity_data, '{}'::jsonb) - 'phone'
      WHERE user_id = v_user
        AND provider = 'phone';
    END IF;
    RETURN;
  END IF;

  normalized := public.normalize_e164(p_telefono);
  IF normalized IS NULL OR normalized !~ '^\+34\d{9}$' THEN
    RAISE EXCEPTION 'telefono invalido' USING ERRCODE = '22023';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.jugadores
    WHERE id <> p_jugador_id
      AND public.normalize_e164(telefono) = normalized
  ) OR (
    v_user IS NOT NULL AND EXISTS (
      SELECT 1
      FROM auth.users
      WHERE id <> v_user
        AND regexp_replace(coalesce(phone, ''), '\D', '', 'g') = regexp_replace(normalized, '\D', '', 'g')
    )
  ) THEN
    RAISE EXCEPTION 'telefono en uso' USING ERRCODE = '23505';
  END IF;

  PERFORM set_config('app.trusted_phone_sync', 'on', true);
  UPDATE public.jugadores
  SET telefono = normalized
  WHERE id = p_jugador_id;

  IF v_user IS NOT NULL THEN
    -- GoTrue guarda el teléfono sin el '+' y busca por ese valor.
    UPDATE auth.users
    SET
      phone = regexp_replace(normalized, '^\+', ''),
      phone_confirmed_at = COALESCE(phone_confirmed_at, now())
    WHERE id = v_user;

    UPDATE auth.identities
    SET identity_data = jsonb_set(
      COALESCE(identity_data, '{}'::jsonb),
      '{phone}',
      to_jsonb(regexp_replace(normalized, '^\+', '')),
      true
    )
    WHERE user_id = v_user
      AND provider = 'phone';
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.protect_jugador_sensitive_columns()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  trusted boolean := coalesce(current_setting('app.trusted_phone_sync', true), '') = 'on';
  actor text := coalesce(auth.jwt() ->> 'role', '');
BEGIN
  -- Seed, service_role y el mantenimiento SQL no traen un JWT de usuario.
  -- El anon key y un jugador autenticado sí, y ahí se cierran las columnas.
  IF public.is_admin() OR trusted OR actor NOT IN ('authenticated', 'anon') THEN
    RETURN NEW;
  END IF;

  IF NEW.nombre IS DISTINCT FROM OLD.nombre OR NEW.dorsal IS DISTINCT FROM OLD.dorsal THEN
    RAISE EXCEPTION 'No autorizado a modificar nombre o dorsal'
      USING ERRCODE = '42501';
  END IF;

  IF NEW.user_id IS DISTINCT FROM OLD.user_id AND NOT trusted AND actor = 'authenticated' THEN
    RAISE EXCEPTION 'No autorizado a modificar la cuenta vinculada'
      USING ERRCODE = '42501';
  END IF;

  IF NEW.telefono IS DISTINCT FROM OLD.telefono AND NOT trusted THEN
    RAISE EXCEPTION 'El teléfono solo cambia con verificación SMS o un administrador'
      USING ERRCODE = '42501';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS protect_jugador_sensitive_columns ON public.jugadores;
CREATE TRIGGER protect_jugador_sensitive_columns
  BEFORE UPDATE ON public.jugadores
  FOR EACH ROW
  EXECUTE FUNCTION public.protect_jugador_sensitive_columns();

-- Vincula la fila cuyo teléfono acaba de verificarse. No pisa un user_id ya puesto.
CREATE OR REPLACE FUNCTION public.sync_jugador_auth_phone()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  normalized text;
BEGIN
  IF NEW.phone IS NULL THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' AND NEW.phone IS NOT DISTINCT FROM OLD.phone THEN
    RETURN NEW;
  END IF;

  normalized := public.normalize_e164(NEW.phone);
  IF normalized IS NULL THEN
    RETURN NEW;
  END IF;

  -- user_id NULL es la fila que vamos a enlazar, no un conflicto.
  IF EXISTS (
    SELECT 1
    FROM public.jugadores
    WHERE user_id IS NOT NULL
      AND user_id <> NEW.id
      AND public.normalize_e164(telefono) = normalized
  ) THEN
    RAISE EXCEPTION 'telefono en uso' USING ERRCODE = '23505';
  END IF;

  PERFORM set_config('app.trusted_phone_sync', 'on', true);

  UPDATE public.jugadores
  SET user_id = NEW.id
  WHERE user_id IS NULL
    AND public.normalize_e164(telefono) = normalized;

  UPDATE public.jugadores
  SET telefono = normalized
  WHERE user_id = NEW.id
    AND public.normalize_e164(telefono) IS DISTINCT FROM normalized;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS sync_jugador_auth_phone ON auth.users;
CREATE TRIGGER sync_jugador_auth_phone
  AFTER INSERT OR UPDATE OF phone ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.sync_jugador_auth_phone();

-- Alta por SMS solo si el teléfono ya está en jugadores. El alta por email no se toca.
CREATE OR REPLACE FUNCTION public.hook_restrict_phone_signup(event jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  phone text := COALESCE(event -> 'user' ->> 'phone', '');
BEGIN
  IF btrim(phone) = '' THEN
    RETURN jsonb_build_object();
  END IF;

  IF NOT public.telefono_esta_registrado(phone) THEN
    RETURN jsonb_build_object(
      'error', jsonb_build_object(
        'http_code', 403,
        'message', 'Este teléfono no está dado de alta'
      )
    );
  END IF;

  RETURN jsonb_build_object();
END;
$$;

REVOKE ALL ON FUNCTION public.normalize_e164(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.normalize_e164(text) TO anon, authenticated, service_role;

REVOKE ALL ON FUNCTION public.is_admin() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_admin() TO anon, authenticated, service_role;

REVOKE ALL ON FUNCTION public.telefono_esta_registrado(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.telefono_esta_registrado(text) TO anon, authenticated, service_role;

REVOKE ALL ON FUNCTION public.telefono_disponible_para_mi(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.telefono_disponible_para_mi(text) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.aplicar_telefono_verificado() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.aplicar_telefono_verificado() TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.link_mi_jugador() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.link_mi_jugador() TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.admin_set_jugador_telefono(integer, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_set_jugador_telefono(integer, text) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.protect_jugador_sensitive_columns() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.protect_jugador_sensitive_columns() TO authenticated, service_role, supabase_auth_admin;

REVOKE ALL ON FUNCTION public.sync_jugador_auth_phone() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.sync_jugador_auth_phone() TO supabase_auth_admin, service_role;

REVOKE ALL ON FUNCTION public.hook_restrict_phone_signup(jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.hook_restrict_phone_signup(jsonb) TO supabase_auth_admin;

GRANT USAGE ON SCHEMA public TO supabase_auth_admin;

-- Quitar la política que dejaba escribir a cualquiera con el anon key.
DROP POLICY IF EXISTS "Allow all operations" ON temporadas;
DROP POLICY IF EXISTS "Allow all operations" ON equipos;
DROP POLICY IF EXISTS "Allow all operations" ON jugadores;
DROP POLICY IF EXISTS "Allow all operations" ON partidos;
DROP POLICY IF EXISTS "Allow all operations" ON alineaciones;

DROP POLICY IF EXISTS "Allow public read access" ON jugadores;

CREATE POLICY "Public read jugadores" ON jugadores
  FOR SELECT TO anon
  USING (true);

-- authenticated no tiene lectura pública: telefono está en la misma tabla y el
-- GRANT de authenticated incluye esa columna. Las páginas públicas leen con el
-- rol anon (sin privilegio sobre telefono). Un jugador solo ve su fila.
CREATE POLICY "Read own or admin jugadores" ON jugadores
  FOR SELECT TO authenticated
  USING (public.is_admin() OR user_id = (SELECT auth.uid()));

CREATE POLICY "Admin insert jugadores" ON jugadores
  FOR INSERT TO authenticated
  WITH CHECK (public.is_admin());

CREATE POLICY "Update own or admin jugadores" ON jugadores
  FOR UPDATE TO authenticated
  USING (public.is_admin() OR user_id = (SELECT auth.uid()))
  WITH CHECK (public.is_admin() OR user_id = (SELECT auth.uid()));

CREATE POLICY "Admin delete jugadores" ON jugadores
  FOR DELETE TO authenticated
  USING (public.is_admin());

CREATE POLICY "Admin write temporadas" ON temporadas
  FOR ALL TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

CREATE POLICY "Admin write equipos" ON equipos
  FOR ALL TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

CREATE POLICY "Admin write partidos" ON partidos
  FOR ALL TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

CREATE POLICY "Admin write alineaciones" ON alineaciones
  FOR ALL TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());
