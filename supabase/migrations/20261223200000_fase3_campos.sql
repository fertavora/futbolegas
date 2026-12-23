-- Fase 3: campos por grupo, campo habitual y campo opcional en partidos.
-- Timestamp posterior a 20261223190000.
-- Local y CI aplican este archivo con `supabase db reset` o `migration up`.
-- QA lo aplica el deploy de develop. Producción, el workflow manual.
-- No enlaza ni empuja a un proyecto remoto. No borra filas.

CREATE TABLE IF NOT EXISTS public.campos (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  grupo_id bigint NOT NULL REFERENCES public.grupos(id) ON DELETE CASCADE,
  nombre text NOT NULL,
  direccion text,
  lat double precision,
  lng double precision,
  google_maps_url text,
  notas text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT campos_nombre_no_vacio CHECK (length(btrim(nombre)) > 0),
  CONSTRAINT campos_lat_rango CHECK (lat IS NULL OR (lat >= -90 AND lat <= 90)),
  CONSTRAINT campos_lng_rango CHECK (lng IS NULL OR (lng >= -180 AND lng <= 180)),
  CONSTRAINT campos_coords_juntas CHECK (
    (lat IS NULL AND lng IS NULL) OR (lat IS NOT NULL AND lng IS NOT NULL)
  )
);

CREATE INDEX IF NOT EXISTS idx_campos_grupo ON public.campos (grupo_id, nombre);

DROP TRIGGER IF EXISTS update_campos_updated_at ON public.campos;
CREATE TRIGGER update_campos_updated_at
  BEFORE UPDATE ON public.campos
  FOR EACH ROW
  EXECUTE FUNCTION public.update_updated_at_column();

ALTER TABLE public.partidos
  ADD COLUMN IF NOT EXISTS campo_id bigint REFERENCES public.campos(id) ON DELETE SET NULL;

ALTER TABLE public.grupos
  ADD COLUMN IF NOT EXISTS campo_defecto_id bigint REFERENCES public.campos(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_partidos_campo ON public.partidos (campo_id);
CREATE INDEX IF NOT EXISTS idx_grupos_campo_defecto ON public.grupos (campo_defecto_id);

CREATE OR REPLACE FUNCTION public.campo_pertenece_al_grupo()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_grupo bigint;
BEGIN
  IF TG_TABLE_NAME = 'partidos' THEN
    IF NEW.campo_id IS NULL THEN
      RETURN NEW;
    END IF;
    SELECT c.grupo_id INTO v_grupo FROM public.campos c WHERE c.id = NEW.campo_id;
    IF v_grupo IS NULL OR v_grupo IS DISTINCT FROM NEW.grupo_id THEN
      RAISE EXCEPTION 'el campo no pertenece a este grupo';
    END IF;
    RETURN NEW;
  END IF;

  IF TG_TABLE_NAME = 'grupos' THEN
    IF NEW.campo_defecto_id IS NULL THEN
      RETURN NEW;
    END IF;
    SELECT c.grupo_id INTO v_grupo FROM public.campos c WHERE c.id = NEW.campo_defecto_id;
    IF v_grupo IS NULL OR v_grupo IS DISTINCT FROM NEW.id THEN
      RAISE EXCEPTION 'el campo habitual no pertenece a este grupo';
    END IF;
    RETURN NEW;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS partidos_campo_mismo_grupo ON public.partidos;
CREATE TRIGGER partidos_campo_mismo_grupo
  BEFORE INSERT OR UPDATE OF campo_id, grupo_id ON public.partidos
  FOR EACH ROW
  EXECUTE FUNCTION public.campo_pertenece_al_grupo();

DROP TRIGGER IF EXISTS grupos_campo_defecto_mismo_grupo ON public.grupos;
CREATE TRIGGER grupos_campo_defecto_mismo_grupo
  BEFORE INSERT OR UPDATE OF campo_defecto_id ON public.grupos
  FOR EACH ROW
  EXECUTE FUNCTION public.campo_pertenece_al_grupo();

ALTER TABLE public.campos ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.campos FROM PUBLIC;
REVOKE ALL ON TABLE public.campos FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.campos TO authenticated;
GRANT ALL ON TABLE public.campos TO service_role;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO authenticated, service_role;

DROP POLICY IF EXISTS "Miembro lee campos del grupo" ON public.campos;
CREATE POLICY "Miembro lee campos del grupo" ON public.campos
  FOR SELECT TO authenticated
  USING (public.es_miembro_grupo(grupo_id));

DROP POLICY IF EXISTS "Admin grupo escribe campos" ON public.campos;
CREATE POLICY "Admin grupo escribe campos" ON public.campos
  FOR ALL TO authenticated
  USING (public.es_admin_grupo(grupo_id))
  WITH CHECK (public.es_admin_grupo(grupo_id));

NOTIFY pgrst, 'reload schema';
