-- Avisos de equipos armados. Una fila por partido y jugador evita reenviar
-- el push si se vuelve a guardar. Local y CI aplican este archivo con
-- `supabase db reset`. QA lo aplica `apply-qa-migrations.sh` en el deploy
-- de QA. Producción lo aplica el workflow `prod-migrations.yml`.
-- No enlaza ni empuja a un proyecto remoto.

-- partidos.id, jugadores.id y equipos.id son integer en estas migraciones
-- y pueden ser bigint en producción. La FK copia el tipo real.
DO $$
DECLARE
  tipo_partido text;
  tipo_jugador text;
  tipo_equipo text;
BEGIN
  SELECT pg_catalog.format_type(a.atttypid, a.atttypmod) INTO tipo_partido
  FROM pg_catalog.pg_attribute a
  WHERE a.attrelid = 'public.partidos'::regclass
    AND a.attname = 'id'
    AND NOT a.attisdropped;

  SELECT pg_catalog.format_type(a.atttypid, a.atttypmod) INTO tipo_jugador
  FROM pg_catalog.pg_attribute a
  WHERE a.attrelid = 'public.jugadores'::regclass
    AND a.attname = 'id'
    AND NOT a.attisdropped;

  SELECT pg_catalog.format_type(a.atttypid, a.atttypmod) INTO tipo_equipo
  FROM pg_catalog.pg_attribute a
  WHERE a.attrelid = 'public.equipos'::regclass
    AND a.attname = 'id'
    AND NOT a.attisdropped;

  IF tipo_partido IS NULL OR tipo_jugador IS NULL OR tipo_equipo IS NULL THEN
    RAISE EXCEPTION 'faltan partidos.id, jugadores.id o equipos.id';
  END IF;

  EXECUTE format($ddl$
    CREATE TABLE public.avisos_equipos_armados (
      partido_id %1$s NOT NULL,
      jugador_id %2$s NOT NULL,
      equipo_id %3$s NOT NULL,
      created_at timestamptz NOT NULL DEFAULT now(),
      CONSTRAINT avisos_equipos_armados_pkey PRIMARY KEY (partido_id, jugador_id),
      CONSTRAINT avisos_equipos_armados_partido_id_fkey
        FOREIGN KEY (partido_id) REFERENCES public.partidos(id) ON DELETE CASCADE,
      CONSTRAINT avisos_equipos_armados_jugador_id_fkey
        FOREIGN KEY (jugador_id) REFERENCES public.jugadores(id) ON DELETE CASCADE,
      CONSTRAINT avisos_equipos_armados_equipo_id_fkey
        FOREIGN KEY (equipo_id) REFERENCES public.equipos(id) ON DELETE RESTRICT
    )
  $ddl$, tipo_partido, tipo_jugador, tipo_equipo);
END $$;

ALTER TABLE public.avisos_equipos_armados ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, DELETE ON TABLE public.avisos_equipos_armados TO authenticated;
GRANT ALL ON TABLE public.avisos_equipos_armados TO service_role;

CREATE POLICY "Admin lee avisos de equipos" ON public.avisos_equipos_armados
  FOR SELECT TO authenticated
  USING ((SELECT public.is_admin()));

CREATE POLICY "Admin registra avisos de equipos" ON public.avisos_equipos_armados
  FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.is_admin()));

CREATE POLICY "Admin borra avisos de equipos" ON public.avisos_equipos_armados
  FOR DELETE TO authenticated
  USING ((SELECT public.is_admin()));
