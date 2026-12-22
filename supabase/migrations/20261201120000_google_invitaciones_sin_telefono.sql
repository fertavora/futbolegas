-- Acceso con Google e invitaciones. Quita el teléfono y el OTP.
-- Local y CI aplican este archivo con `supabase db reset`.
-- Producción no lo aplica sola: hay que ejecutar el mismo SQL a mano
-- después del deploy. Por eso cada DROP es IF EXISTS.
-- En QA lo aplica el deploy de develop si esta versión no está en schema_migrations.

DROP TRIGGER IF EXISTS sync_jugador_auth_phone ON auth.users;

DROP FUNCTION IF EXISTS public.hook_restrict_phone_signup(jsonb);
DROP FUNCTION IF EXISTS public.sync_jugador_auth_phone();
DROP FUNCTION IF EXISTS public.aplicar_telefono_verificado();
DROP FUNCTION IF EXISTS public.link_mi_jugador();
DROP FUNCTION IF EXISTS public.admin_set_jugador_telefono(integer, text);
DROP FUNCTION IF EXISTS public.telefono_esta_registrado(text);
DROP FUNCTION IF EXISTS public.telefono_disponible_para_mi(text);
DROP FUNCTION IF EXISTS public.normalize_e164(text);

-- El nombre lo puede cambiar el propio jugador (viene de Google y es editable).
-- El dorsal y la cuenta vinculada siguen cerrados, salvo el enlace de invitación.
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

  RETURN NEW;
END;
$$;

ALTER TABLE public.jugadores DROP CONSTRAINT IF EXISTS jugadores_telefono_e164_unique;
ALTER TABLE public.jugadores DROP CONSTRAINT IF EXISTS jugadores_telefono_e164_check;
ALTER TABLE public.jugadores DROP COLUMN IF EXISTS telefono;

CREATE TABLE IF NOT EXISTS public.invitaciones (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  token_hash text NOT NULL,
  jugador_id integer REFERENCES public.jugadores(id) ON DELETE CASCADE,
  expires_at timestamptz NOT NULL,
  used_at timestamptz,
  used_by_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'invitaciones_token_hash_unique'
      AND conrelid = 'public.invitaciones'::regclass
  ) THEN
    ALTER TABLE public.invitaciones
      ADD CONSTRAINT invitaciones_token_hash_unique UNIQUE (token_hash);
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_invitaciones_jugador_id ON public.invitaciones(jugador_id);

ALTER TABLE public.invitaciones ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admin gestiona invitaciones" ON public.invitaciones;
CREATE POLICY "Admin gestiona invitaciones" ON public.invitaciones
  FOR ALL TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

REVOKE ALL ON TABLE public.invitaciones FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.invitaciones TO authenticated;
GRANT ALL ON TABLE public.invitaciones TO service_role;

-- El token en claro no se guarda. Quien enseña el enlace calcula el mismo SHA-256.
CREATE OR REPLACE FUNCTION public.estado_invitacion(p_token text)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_hash text;
  v_row public.invitaciones%ROWTYPE;
  v_nombre text;
  v_dorsal integer;
BEGIN
  IF p_token IS NULL OR length(p_token) < 43 OR length(p_token) > 128 THEN
    RETURN jsonb_build_object('estado', 'invalida');
  END IF;

  v_hash := encode(digest(convert_to(p_token, 'UTF8'), 'sha256'), 'hex');

  SELECT * INTO v_row
  FROM public.invitaciones
  WHERE token_hash = v_hash;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('estado', 'invalida');
  END IF;

  IF v_row.used_at IS NOT NULL THEN
    RETURN jsonb_build_object('estado', 'usada');
  END IF;

  IF v_row.expires_at <= now() THEN
    RETURN jsonb_build_object('estado', 'caducada');
  END IF;

  IF v_row.jugador_id IS NULL THEN
    RETURN jsonb_build_object('estado', 'valida_generica');
  END IF;

  SELECT nombre, dorsal INTO v_nombre, v_dorsal
  FROM public.jugadores
  WHERE id = v_row.jugador_id;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('estado', 'invalida');
  END IF;

  RETURN jsonb_build_object(
    'estado', 'valida_personalizada',
    'jugador', jsonb_build_object('nombre', v_nombre, 'dorsal', v_dorsal)
  );
END;
$$;

-- Un solo UPDATE con used_at IS NULL cierra la carrera. No consume si la
-- cuenta ya tiene ficha: el enlace sigue valiendo para quien corresponda.
CREATE OR REPLACE FUNCTION public.consumir_invitacion(p_token text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_hash text;
  v_inv public.invitaciones%ROWTYPE;
  v_jugador_id integer;
  v_nombre text;
  v_dorsal integer;
  v_user_id uuid;
  v_meta jsonb;
  v_nuevo_nombre text;
  v_nuevo_dorsal integer;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'unauthorized' USING ERRCODE = '42501';
  END IF;

  SELECT id, nombre INTO v_jugador_id, v_nombre
  FROM public.jugadores
  WHERE user_id = v_uid
  LIMIT 1;

  IF FOUND THEN
    RETURN jsonb_build_object(
      'ok', false,
      'codigo', 'ya_vinculado',
      'nombre', v_nombre,
      'jugador_id', v_jugador_id
    );
  END IF;

  IF p_token IS NULL OR length(p_token) < 43 OR length(p_token) > 128 THEN
    RETURN jsonb_build_object('ok', false, 'codigo', 'invalida');
  END IF;

  v_hash := encode(digest(convert_to(p_token, 'UTF8'), 'sha256'), 'hex');

  SELECT * INTO v_inv
  FROM public.invitaciones
  WHERE token_hash = v_hash
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'codigo', 'invalida');
  END IF;

  IF v_inv.used_at IS NOT NULL THEN
    RETURN jsonb_build_object('ok', false, 'codigo', 'usada');
  END IF;

  IF v_inv.expires_at <= now() THEN
    RETURN jsonb_build_object('ok', false, 'codigo', 'caducada');
  END IF;

  PERFORM set_config('app.trusted_account_link', 'on', true);

  IF v_inv.jugador_id IS NOT NULL THEN
    SELECT id, nombre, dorsal, user_id
    INTO v_jugador_id, v_nombre, v_dorsal, v_user_id
    FROM public.jugadores
    WHERE id = v_inv.jugador_id
    FOR UPDATE;

    IF NOT FOUND OR (v_user_id IS NOT NULL AND v_user_id IS DISTINCT FROM v_uid) THEN
      RETURN jsonb_build_object(
        'ok', false,
        'codigo', 'jugador_ya_vinculado',
        'nombre', v_nombre
      );
    END IF;

    UPDATE public.jugadores
    SET user_id = v_uid
    WHERE id = v_jugador_id
      AND user_id IS NULL;

    IF NOT FOUND THEN
      RETURN jsonb_build_object(
        'ok', false,
        'codigo', 'jugador_ya_vinculado',
        'nombre', v_nombre
      );
    END IF;
  ELSE
    v_meta := coalesce(auth.jwt() -> 'user_metadata', '{}'::jsonb);
    v_nuevo_nombre := left(btrim(coalesce(
      nullif(btrim(v_meta ->> 'full_name'), ''),
      nullif(btrim(v_meta ->> 'name'), ''),
      nullif(split_part(coalesce(auth.jwt() ->> 'email', ''), '@', 1), ''),
      'Jugador'
    )), 255);

    SELECT coalesce(max(dorsal), 0) + 1 INTO v_nuevo_dorsal
    FROM public.jugadores;

    INSERT INTO public.jugadores (nombre, dorsal, user_id)
    VALUES (v_nuevo_nombre, v_nuevo_dorsal, v_uid)
    RETURNING id, nombre, dorsal INTO v_jugador_id, v_nombre, v_dorsal;
  END IF;

  UPDATE public.invitaciones
  SET used_at = now(),
      used_by_user_id = v_uid
  WHERE id = v_inv.id
    AND used_at IS NULL;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'invitacion en uso' USING ERRCODE = '40001';
  END IF;

  RETURN jsonb_build_object(
    'ok', true,
    'codigo', CASE WHEN v_inv.jugador_id IS NULL THEN 'generica' ELSE 'personalizada' END,
    'jugador_id', v_jugador_id,
    'nombre', v_nombre,
    'dorsal', v_dorsal
  );
END;
$$;

REVOKE ALL ON FUNCTION public.estado_invitacion(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.estado_invitacion(text) TO anon, authenticated, service_role;

REVOKE ALL ON FUNCTION public.consumir_invitacion(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.consumir_invitacion(text) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.protect_jugador_sensitive_columns() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.protect_jugador_sensitive_columns() TO authenticated, service_role, supabase_auth_admin;
