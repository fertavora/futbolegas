-- En producción la tabla alineaciones se creó antes de las migraciones del
-- repo. Su FK hacia partidos(id) (alineaciones_partido_id_fkey, o un nombre
-- distinto) quedó en NO ACTION o RESTRICT. DELETE /api/partidos/[partidoId]
-- sobre un partido con jugadores apuntados falla entonces con 23503.
-- En local y QA, 20260105000006 ya declara ON DELETE CASCADE.
--
-- Esta migración no borra, no actualiza y no reescribe filas. Solo sustituye
-- la restricción para que borrar el partido arrastre sus alineaciones.
-- No declara el tipo de la columna: sirve con integer (local/QA) y con
-- bigint (producción).
--
-- Idempotente. Si la FK ya se llama alineaciones_partido_id_fkey y su
-- confdeltype es 'c' (ON DELETE CASCADE), no se toca. Cualquier otra FK de
-- public.alineaciones cuya única columna local sea partido_id y apunte a
-- public.partidos(id) se elimina y, si hacía falta, se crea la restricción
-- con el nombre del repo y ON DELETE CASCADE.
-- Repetir el archivo deja la misma restricción.
-- El índice idx_alineaciones_partido, si ya existe, no se recrea.
--
-- Local y CI la aplican con `supabase db reset`.
-- QA la aplica el prepare del push a develop.
-- Producción la aplica el workflow `prod-migrations.yml`.
-- No enlaza ni empuja a un proyecto remoto.

DO $$
DECLARE
  fk record;
  att_local smallint;
  att_ref smallint;
  tiene_cascade boolean := false;
BEGIN
  IF to_regclass('public.alineaciones') IS NULL OR to_regclass('public.partidos') IS NULL THEN
    RAISE EXCEPTION 'faltan public.alineaciones o public.partidos';
  END IF;

  SELECT a.attnum INTO att_local
  FROM pg_catalog.pg_attribute a
  WHERE a.attrelid = 'public.alineaciones'::regclass
    AND a.attname = 'partido_id'
    AND NOT a.attisdropped;

  SELECT a.attnum INTO att_ref
  FROM pg_catalog.pg_attribute a
  WHERE a.attrelid = 'public.partidos'::regclass
    AND a.attname = 'id'
    AND NOT a.attisdropped;

  IF att_local IS NULL OR att_ref IS NULL THEN
    RAISE EXCEPTION 'faltan alineaciones.partido_id o partidos.id';
  END IF;

  FOR fk IN
    SELECT c.oid, c.conname, c.confdeltype
    FROM pg_catalog.pg_constraint c
    WHERE c.contype = 'f'
      AND c.conrelid = 'public.alineaciones'::regclass
      AND c.confrelid = 'public.partidos'::regclass
      AND cardinality(c.conkey) = 1
      AND c.conkey[1] = att_local
      AND cardinality(c.confkey) = 1
      AND c.confkey[1] = att_ref
  LOOP
    IF fk.conname = 'alineaciones_partido_id_fkey' AND fk.confdeltype = 'c' THEN
      tiene_cascade := true;
    ELSE
      RAISE NOTICE
        'se quita la FK % de alineaciones.partido_id (confdeltype %); no se tocan filas',
        fk.conname, fk.confdeltype;
      EXECUTE format('ALTER TABLE public.alineaciones DROP CONSTRAINT %I', fk.conname);
    END IF;
  END LOOP;

  IF NOT tiene_cascade THEN
    ALTER TABLE public.alineaciones
      ADD CONSTRAINT alineaciones_partido_id_fkey
      FOREIGN KEY (partido_id) REFERENCES public.partidos(id) ON DELETE CASCADE;
    RAISE NOTICE 'alineaciones_partido_id_fkey queda en ON DELETE CASCADE';
  END IF;
END $$;

-- El borrado en cascada busca alineaciones por partido_id. El repo ya crea
-- este índice en 20260105000006; en producción puede no existir. No reescribe
-- filas. Si el nombre ya está, no hace nada.
CREATE INDEX IF NOT EXISTS idx_alineaciones_partido
  ON public.alineaciones (partido_id);
