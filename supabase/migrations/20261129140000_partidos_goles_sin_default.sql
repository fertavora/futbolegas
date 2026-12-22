-- Alinea el esquema local y de CI con producción, donde equipo1_goles y
-- equipo2_goles ya tienen default NULL. En producción no hace falta
-- aplicarla: sería un no-op.
-- No reescribe filas. DROP DEFAULT es idempotente si el default ya no está.
ALTER TABLE public.partidos ALTER COLUMN equipo1_goles DROP DEFAULT;
ALTER TABLE public.partidos ALTER COLUMN equipo2_goles DROP DEFAULT;
