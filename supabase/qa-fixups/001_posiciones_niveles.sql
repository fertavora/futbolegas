-- Solo QA. No está en supabase/migrations ni en seed.sql: supabase db reset,
-- el CI local y prod-migrations.yml no lo ejecutan. Lo aplica el prepare del
-- push a develop, después de las migraciones y antes de reescribir
-- qa-baseline.dump.
--
-- El dump de QA sale de producción. El armado automático necesita puesto y
-- nivel en todos los jugadores, repartidos. Puestos: defensa, mediocampista,
-- delantero. No hay portero: ese puesto rota en cada partido. Niveles:
-- paquete, federado, leyenda, en bloques de tres para que un puesto no quede
-- atado a un solo nivel.
--
-- Se reescribe posicion_principal y nivel de todos, no solo los NULL: un dump
-- sesgado volvería a quedar sesgado si se respetaran los valores de prod.
-- posicion_alternativa no se toca. Si el puesto calculado coincide con la
-- alternativa, se pasa al siguiente: la restricción no permite que sean iguales.
-- El resultado depende solo del id y de la alternativa, así que repetirlo
-- deja las mismas filas (QA_FIXUP_CHANGED=0).

DO $$
DECLARE
  changed integer;
BEGIN
  WITH ordenados AS (
    SELECT
      id,
      posicion_alternativa,
      (row_number() OVER (ORDER BY id) - 1) AS n
    FROM public.jugadores
  ),
  calculada AS (
    SELECT
      id,
      posicion_alternativa,
      (ARRAY['defensa', 'mediocampista', 'delantero'])[(n % 3) + 1] AS propuesta,
      (ARRAY['paquete', 'federado', 'leyenda'])[((n / 3) % 3) + 1] AS nivel
    FROM ordenados
  ),
  asignada AS (
    SELECT
      id,
      nivel,
      CASE
        WHEN posicion_alternativa IS NULL OR posicion_alternativa IS DISTINCT FROM propuesta THEN propuesta
        WHEN propuesta = 'defensa' THEN 'mediocampista'
        WHEN propuesta = 'mediocampista' THEN 'delantero'
        ELSE 'defensa'
      END AS posicion_principal
    FROM calculada
  )
  UPDATE public.jugadores AS j
  SET
    posicion_principal = a.posicion_principal,
    nivel = a.nivel
  FROM asignada AS a
  WHERE j.id = a.id
    AND (
      j.posicion_principal IS DISTINCT FROM a.posicion_principal
      OR j.nivel IS DISTINCT FROM a.nivel
    );

  GET DIAGNOSTICS changed = ROW_COUNT;
  RAISE NOTICE 'QA_FIXUP_CHANGED=%', changed;
END $$;
