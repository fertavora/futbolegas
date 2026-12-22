-- Solo QA. No está en supabase/migrations ni en seed.sql.
-- Lo aplica el prepare del push a develop, después de las migraciones.
--
-- La 23/24 no tiene partidos. Si QA (copia de prod) ya tiene un campeón
-- de esa temporada, no se toca. Si no hay ninguno, el jugador de menor id
-- queda como campeón de prueba. Repetirlo no añade otra fila.

DO $$
DECLARE
  changed integer := 0;
BEGIN
  -- El test de qa-baseline aplica los fixups sobre una semilla mínima
  -- que todavía no tiene esta tabla. En QA real la migración va antes.
  IF to_regclass('public.campeones_historicos') IS NULL THEN
    RAISE NOTICE 'QA_FIXUP_CHANGED=%', changed;
    RETURN;
  END IF;

  INSERT INTO public.campeones_historicos (temporada_id, jugador_id)
  SELECT t.id, j.id
  FROM public.temporadas t
  CROSS JOIN LATERAL (
    SELECT id FROM public.jugadores ORDER BY id LIMIT 1
  ) AS j
  WHERE t.nombre = '23/24'
    AND NOT EXISTS (
      SELECT 1
      FROM public.campeones_historicos c
      WHERE c.temporada_id = t.id
    )
  ON CONFLICT DO NOTHING;

  GET DIAGNOSTICS changed = ROW_COUNT;
  RAISE NOTICE 'QA_FIXUP_CHANGED=%', changed;
END $$;
