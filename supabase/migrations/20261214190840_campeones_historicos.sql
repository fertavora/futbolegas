-- Títulos de campeón. La tabla es la única fuente: la ficha no los recalcula.
-- Local y CI aplican este archivo con `supabase db reset`.
-- QA lo aplica el prepare del push a develop.
-- Producción lo aplica el workflow `prod-migrations.yml`.
-- No enlaza ni empuja a un proyecto remoto.
--
-- 23/24 se jugó antes de la app. En local, Temporada 2024/2025 va del
-- 2024-09-01 al 2025-06-30. La 23/24 usa la misma ventana, un año antes:
-- 2023-09-01 .. 2024-06-30. No solapa la temporada en curso
-- (2025-12-14 .. 2027-12-14). Confirma esas fechas antes de aplicar en un entorno real.

-- jugadores.id y temporadas.id son integer en estas migraciones y pueden
-- ser bigint en producción. La FK copia el tipo real.
DO $$
DECLARE
  tipo_jugador text;
  tipo_temporada text;
BEGIN
  SELECT pg_catalog.format_type(a.atttypid, a.atttypmod) INTO tipo_jugador
  FROM pg_catalog.pg_attribute a
  WHERE a.attrelid = 'public.jugadores'::regclass
    AND a.attname = 'id'
    AND NOT a.attisdropped;

  SELECT pg_catalog.format_type(a.atttypid, a.atttypmod) INTO tipo_temporada
  FROM pg_catalog.pg_attribute a
  WHERE a.attrelid = 'public.temporadas'::regclass
    AND a.attname = 'id'
    AND NOT a.attisdropped;

  IF tipo_jugador IS NULL OR tipo_temporada IS NULL THEN
    RAISE EXCEPTION 'faltan jugadores.id o temporadas.id';
  END IF;

  EXECUTE format($ddl$
    CREATE TABLE public.campeones_historicos (
      temporada_id %1$s NOT NULL,
      jugador_id %2$s NOT NULL,
      CONSTRAINT campeones_historicos_pkey PRIMARY KEY (temporada_id, jugador_id),
      CONSTRAINT campeones_historicos_temporada_id_fkey
        FOREIGN KEY (temporada_id) REFERENCES public.temporadas(id) ON DELETE CASCADE,
      CONSTRAINT campeones_historicos_jugador_id_fkey
        FOREIGN KEY (jugador_id) REFERENCES public.jugadores(id) ON DELETE CASCADE
    )
  $ddl$, tipo_temporada, tipo_jugador);
END $$;

COMMENT ON TABLE public.campeones_historicos IS
  'Temporadas en las que el jugador fue campeón. Única fuente de los títulos de la ficha.';

-- La PK empieza por temporada_id. La ficha busca por jugador.
CREATE INDEX campeones_historicos_jugador_id_idx
  ON public.campeones_historicos (jugador_id);

ALTER TABLE public.campeones_historicos ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.campeones_historicos FROM PUBLIC;
REVOKE ALL ON TABLE public.campeones_historicos FROM anon;
REVOKE ALL ON TABLE public.campeones_historicos FROM authenticated;

GRANT SELECT ON TABLE public.campeones_historicos TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON TABLE public.campeones_historicos TO authenticated;
GRANT ALL ON TABLE public.campeones_historicos TO service_role;

CREATE POLICY "Lectura publica" ON public.campeones_historicos
  FOR SELECT TO anon, authenticated
  USING (true);

CREATE POLICY "Escritura admin" ON public.campeones_historicos
  FOR ALL TO authenticated
  USING ((SELECT public.is_admin()))
  WITH CHECK ((SELECT public.is_admin()));

INSERT INTO public.temporadas (nombre, fecha_inicio, fecha_fin)
SELECT '23/24', DATE '2023-09-01', DATE '2024-06-30'
WHERE NOT EXISTS (
  SELECT 1 FROM public.temporadas WHERE nombre = '23/24'
);

-- El seed hace TRUNCATE ... CASCADE y borra estas filas. Vuelve a llamar
-- a la misma función al final, cuando ya hay partidos y alineaciones.
-- Si el primer puesto empata a puntos y jugados, se avisa y se guarda
-- solo la primera fila. El orden es el de clasificacion: puntos DESC,
-- jugados DESC, nombre ASC.
CREATE OR REPLACE FUNCTION public.insertar_campeones_temporadas_cerradas()
RETURNS void
LANGUAGE plpgsql
SET search_path = public
AS $func$
DECLARE
  empate record;
BEGIN
  FOR empate IN
    SELECT cerrada.nombre, cuenta.n AS empatados
    FROM (
      SELECT t.id, t.nombre
      FROM public.temporadas t
      WHERE t.fecha_fin < (timezone('Europe/Madrid', now()))::date
        AND EXISTS (
          SELECT 1 FROM public.partidos p WHERE p.temporada_id = t.id
        )
    ) AS cerrada
    JOIN LATERAL (
      SELECT c.puntos, c.jugados
      FROM public.clasificacion(cerrada.id::integer) AS c
      ORDER BY c.puntos DESC, c.jugados DESC, c.nombre ASC
      LIMIT 1
    ) AS primero ON true
    JOIN LATERAL (
      SELECT count(*) AS n
      FROM public.clasificacion(cerrada.id::integer) AS c
      WHERE c.puntos = primero.puntos
        AND c.jugados = primero.jugados
    ) AS cuenta ON cuenta.n > 1
  LOOP
    RAISE NOTICE 'EMPATE_CAMPEON temporada=% empatados=%', empate.nombre, empate.empatados;
  END LOOP;

  INSERT INTO public.campeones_historicos (temporada_id, jugador_id)
  SELECT cerrada.id, j.id
  FROM (
    SELECT t.id
    FROM public.temporadas t
    WHERE t.fecha_fin < (timezone('Europe/Madrid', now()))::date
      AND EXISTS (
        SELECT 1 FROM public.partidos p WHERE p.temporada_id = t.id
      )
  ) AS cerrada
  JOIN LATERAL (
    SELECT c.id
    FROM public.clasificacion(cerrada.id::integer) AS c
    ORDER BY c.puntos DESC, c.jugados DESC, c.nombre ASC
    LIMIT 1
  ) AS c ON true
  JOIN public.jugadores j ON j.id = c.id
  ON CONFLICT DO NOTHING;
END;
$func$;

REVOKE ALL ON FUNCTION public.insertar_campeones_temporadas_cerradas() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.insertar_campeones_temporadas_cerradas() FROM anon, authenticated, service_role;

SELECT public.insertar_campeones_temporadas_cerradas();

-- La temporada 23/24 no tiene partidos. El campeón de prueba, si hace falta,
-- lo inserta supabase/seed.sql o supabase/qa-fixups/002_campeon_23_24.sql.

NOTIFY pgrst, 'reload schema';
