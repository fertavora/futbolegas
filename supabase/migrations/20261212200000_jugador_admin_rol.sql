-- Un jugador vinculado puede ser administrador sin tocar app_metadata.
-- El permiso vive en jugadores.es_admin y is_admin() lo lee en cada
-- petición, así que concederlo o quitarlo surte efecto al momento.
-- El cambio de esa columna solo pasa por admin_set_jugador_admin:
-- el trigger rechaza el UPDATE directo salvo el set_config local de la RPC
-- (el mismo patrón que app.trusted_account_link).

ALTER TABLE public.jugadores
  ADD COLUMN IF NOT EXISTS es_admin boolean NOT NULL DEFAULT false;

ALTER TABLE public.jugadores
  DROP CONSTRAINT IF EXISTS jugadores_es_admin_requiere_cuenta_check;

ALTER TABLE public.jugadores
  ADD CONSTRAINT jugadores_es_admin_requiere_cuenta_check
  CHECK (NOT es_admin OR user_id IS NOT NULL);

-- anon sigue con GRANT por columnas. La columna nueva no entra en esa lista.
-- Si en algún esquema anon tiene SELECT de tabla, ese privilegio sí incluye
-- las columnas nuevas y un REVOKE de columna no lo recorta: se cambia por la
-- lista pública.
REVOKE SELECT (es_admin) ON TABLE public.jugadores FROM anon;
GRANT SELECT (es_admin) ON TABLE public.jugadores TO authenticated;

DO $$
BEGIN
  IF has_column_privilege('anon', 'public.jugadores', 'es_admin', 'SELECT') THEN
    REVOKE SELECT ON TABLE public.jugadores FROM anon;
    GRANT SELECT (
      id,
      nombre,
      dorsal,
      posicion_principal,
      posicion_alternativa,
      avatar_image
    ) ON TABLE public.jugadores TO anon;
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT coalesce(auth.jwt() -> 'app_metadata' ->> 'role', '') = 'admin'
    OR EXISTS (
      SELECT 1
      FROM public.jugadores
      WHERE user_id = (SELECT auth.uid())
        AND es_admin
    );
$$;

REVOKE ALL ON FUNCTION public.is_admin() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_admin() TO anon, authenticated, service_role;

-- Versión vigente de 20261204140000, más el bloqueo de es_admin.
-- Limpiar user_id baja el permiso para que el CHECK no impida desvincular
-- ni borrar la cuenta (ON DELETE SET NULL).
CREATE OR REPLACE FUNCTION public.protect_jugador_sensitive_columns()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  trusted_link boolean := coalesce(current_setting('app.trusted_account_link', true), '') = 'on';
  trusted_admin boolean := coalesce(current_setting('app.trusted_jugador_admin', true), '') = 'on';
  actor text := coalesce(auth.jwt() ->> 'role', '');
BEGIN
  IF NEW.user_id IS NULL THEN
    NEW.es_admin := false;
  END IF;

  IF TG_OP = 'INSERT' THEN
    IF coalesce(NEW.es_admin, false) AND NOT trusted_admin THEN
      RAISE EXCEPTION 'No autorizado a modificar el permiso de administrador'
        USING ERRCODE = '42501';
    END IF;
    RETURN NEW;
  END IF;

  IF NEW.es_admin IS DISTINCT FROM OLD.es_admin AND NOT trusted_admin THEN
    IF NOT (NEW.user_id IS NULL AND OLD.es_admin IS TRUE AND NEW.es_admin IS FALSE) THEN
      RAISE EXCEPTION 'No autorizado a modificar el permiso de administrador'
        USING ERRCODE = '42501';
    END IF;
  END IF;

  IF public.is_admin() OR trusted_link OR actor NOT IN ('authenticated', 'anon') THEN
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

DROP TRIGGER IF EXISTS protect_jugador_sensitive_columns ON public.jugadores;
CREATE TRIGGER protect_jugador_sensitive_columns
  BEFORE INSERT OR UPDATE ON public.jugadores
  FOR EACH ROW
  EXECUTE FUNCTION public.protect_jugador_sensitive_columns();

REVOKE ALL ON FUNCTION public.protect_jugador_sensitive_columns() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.protect_jugador_sensitive_columns() TO authenticated, service_role, supabase_auth_admin;

-- Si se borra la cuenta, el permiso cae antes del SET NULL de la FK.
CREATE OR REPLACE FUNCTION public.quitar_admin_si_borra_usuario()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  PERFORM set_config('app.trusted_jugador_admin', 'on', true);
  UPDATE public.jugadores
  SET es_admin = false
  WHERE user_id = OLD.id
    AND es_admin IS TRUE;
  RETURN OLD;
END;
$$;

DROP TRIGGER IF EXISTS quitar_admin_si_borra_usuario ON auth.users;
CREATE TRIGGER quitar_admin_si_borra_usuario
  BEFORE DELETE ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.quitar_admin_si_borra_usuario();

REVOKE ALL ON FUNCTION public.quitar_admin_si_borra_usuario() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.quitar_admin_si_borra_usuario() TO supabase_auth_admin, service_role;

CREATE OR REPLACE FUNCTION public.admin_set_jugador_admin(p_jugador_id integer, p_es_admin boolean)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_user uuid;
  v_super boolean;
BEGIN
  IF v_uid IS NULL OR NOT public.is_admin() THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;

  IF p_es_admin IS NULL THEN
    RAISE EXCEPTION 'valor no valido' USING ERRCODE = '22023';
  END IF;

  SELECT user_id INTO v_user
  FROM public.jugadores
  WHERE id = p_jugador_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'jugador no encontrado' USING ERRCODE = 'P0002';
  END IF;

  IF p_es_admin THEN
    IF v_user IS NULL THEN
      RAISE EXCEPTION 'sin cuenta vinculada' USING ERRCODE = '22023';
    END IF;
  ELSE
    v_super := coalesce(auth.jwt() -> 'app_metadata' ->> 'role', '') = 'admin';
    IF NOT v_super AND v_user IS DISTINCT FROM v_uid THEN
      RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
    END IF;
  END IF;

  PERFORM set_config('app.trusted_jugador_admin', 'on', true);
  UPDATE public.jugadores
  SET es_admin = p_es_admin
  WHERE id = p_jugador_id;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_set_jugador_admin(integer, boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_set_jugador_admin(integer, boolean) TO authenticated;
