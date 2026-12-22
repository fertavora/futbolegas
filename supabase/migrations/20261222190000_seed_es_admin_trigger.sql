-- El trigger de 20261212200000 bloquea cualquier cambio de jugadores.es_admin
-- salvo app.trusted_jugador_admin. Eso vale para PostgREST (authenticated/anon),
-- pero también cortaba el seed: supabase db reset corre como postgres, sin JWT,
-- y seed.sql hace UPDATE jugadores SET es_admin = true para jugador1 y jugador2.
-- El error era: No autorizado a modificar el permiso de administrador (42501).
--
-- Un usuario autenticado o anon sigue sin poder subir ni bajar es_admin por
-- UPDATE/INSERT directo. postgres, supabase_admin y service_role sí pueden,
-- igual que el resto de columnas sensibles cuando no hay rol de API.

CREATE OR REPLACE FUNCTION public.protect_jugador_sensitive_columns()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  trusted_link boolean := coalesce(current_setting('app.trusted_account_link', true), '') = 'on';
  trusted_admin boolean := coalesce(current_setting('app.trusted_jugador_admin', true), '') = 'on';
  actor text := coalesce(auth.jwt() ->> 'role', '');
  api_actor boolean := actor IN ('authenticated', 'anon');
BEGIN
  IF NEW.user_id IS NULL THEN
    NEW.es_admin := false;
  END IF;

  IF TG_OP = 'INSERT' THEN
    IF coalesce(NEW.es_admin, false) AND NOT trusted_admin AND api_actor THEN
      RAISE EXCEPTION 'No autorizado a modificar el permiso de administrador'
        USING ERRCODE = '42501';
    END IF;
    RETURN NEW;
  END IF;

  IF NEW.es_admin IS DISTINCT FROM OLD.es_admin AND NOT trusted_admin AND api_actor THEN
    IF NOT (NEW.user_id IS NULL AND OLD.es_admin IS TRUE AND NEW.es_admin IS FALSE) THEN
      RAISE EXCEPTION 'No autorizado a modificar el permiso de administrador'
        USING ERRCODE = '42501';
    END IF;
  END IF;

  IF public.is_admin() OR trusted_link OR NOT api_actor THEN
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

REVOKE ALL ON FUNCTION public.protect_jugador_sensitive_columns() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.protect_jugador_sensitive_columns() TO authenticated, service_role, supabase_auth_admin;
