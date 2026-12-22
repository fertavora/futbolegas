-- Suscripciones Web Push.
-- Local y CI aplican este archivo con `supabase db reset`.
-- Producción no lo aplica solo: hay que ejecutar el mismo SQL a mano.
-- En QA lo aplica el deploy de develop si esta versión no está en schema_migrations.

-- Misma función que 20260105000002_create_temporadas.sql. QA y producción
-- salen del dump y no tienen esa migración, así que el trigger no puede depender de ella.
CREATE OR REPLACE FUNCTION public.update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TABLE public.push_subscriptions (
  id SERIAL PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  jugador_id integer REFERENCES public.jugadores(id) ON DELETE CASCADE,
  endpoint text NOT NULL,
  p256dh text NOT NULL,
  auth text NOT NULL,
  es_admin boolean NOT NULL DEFAULT false,
  user_agent text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT push_subscriptions_endpoint_unique UNIQUE (endpoint),
  CONSTRAINT push_subscriptions_claves_no_vacias CHECK (
    length(btrim(endpoint)) > 0
    AND length(btrim(p256dh)) > 0
    AND length(btrim(auth)) > 0
  )
);

CREATE INDEX idx_push_subscriptions_user_id ON public.push_subscriptions(user_id);
CREATE INDEX idx_push_subscriptions_jugador_id ON public.push_subscriptions(jugador_id);

CREATE TRIGGER update_push_subscriptions_updated_at
  BEFORE UPDATE ON public.push_subscriptions
  FOR EACH ROW
  EXECUTE FUNCTION public.update_updated_at_column();

ALTER TABLE public.push_subscriptions ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.push_subscriptions FROM PUBLIC;
REVOKE ALL ON TABLE public.push_subscriptions FROM anon;
REVOKE ALL ON TABLE public.push_subscriptions FROM authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.push_subscriptions TO authenticated;
GRANT ALL ON TABLE public.push_subscriptions TO service_role;
GRANT USAGE, SELECT ON SEQUENCE public.push_subscriptions_id_seq TO authenticated, service_role;

-- Cada cuenta solo ve y escribe sus filas. Un jugador no puede colgar la
-- suscripción de otro ni marcarse como admin.
CREATE POLICY "Own push subscriptions" ON public.push_subscriptions
  FOR ALL TO authenticated
  USING (user_id = (SELECT auth.uid()))
  WITH CHECK (
    user_id = (SELECT auth.uid())
    AND es_admin = public.is_admin()
    AND (
      (
        public.is_admin()
        AND (
          jugador_id IS NULL
          OR jugador_id = (
            SELECT j.id FROM public.jugadores j WHERE j.user_id = (SELECT auth.uid())
          )
        )
      )
      OR (
        NOT public.is_admin()
        AND jugador_id IS NOT NULL
        AND jugador_id = (
          SELECT j.id FROM public.jugadores j WHERE j.user_id = (SELECT auth.uid())
        )
      )
    )
  );

-- El envío lo hace el servidor con la sesión del admin que provoca el aviso.
-- Un jugador que llame a la función no recibe filas.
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
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_admin() THEN
    RETURN;
  END IF;

  RETURN QUERY
    SELECT s.id, s.endpoint, s.p256dh, s.auth, s.jugador_id, s.user_id, s.es_admin
    FROM public.push_subscriptions AS s;
END;
$$;

CREATE OR REPLACE FUNCTION public.borrar_push_endpoints(p_endpoints text[])
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;
  IF p_endpoints IS NULL OR cardinality(p_endpoints) = 0 OR cardinality(p_endpoints) > 500 THEN
    RETURN;
  END IF;
  DELETE FROM public.push_subscriptions WHERE endpoint = ANY(p_endpoints);
END;
$$;

REVOKE ALL ON FUNCTION public.listar_push_suscripciones() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.listar_push_suscripciones() TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.borrar_push_endpoints(text[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.borrar_push_endpoints(text[]) TO authenticated, service_role;
