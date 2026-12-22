-- Varios jugadores pueden llevar el mismo dorsal.
ALTER TABLE jugadores DROP CONSTRAINT IF EXISTS unique_dorsal;
