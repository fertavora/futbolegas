-- Naranja (id 2) y Blanco (id 1) quedaron con el mismo color al añadir
-- la columna. Solo se corrigen si el id y el nombre normalizado coinciden.
-- Rosa (3) y Amarillo (4) no se tocan. Si el id no existe o el nombre
-- no coincide, no actualiza: solo avisa con el id y el nombre real.
-- Idempotente: repetirla deja los mismos hex.
-- Local y CI la aplican con `supabase db reset`.
-- QA la aplica el prepare del push a develop.
-- Producción la aplica el workflow `prod-migrations.yml`.
-- No enlaza ni empuja a un proyecto remoto.

DO $$
DECLARE
  nombre_real text;
BEGIN
  nombre_real := NULL;
  SELECT nombre INTO nombre_real
  FROM public.equipos
  WHERE id = 1;

  IF NOT FOUND THEN
    RAISE NOTICE 'No existe el equipo con id 1; no se cambia su color.';
  ELSIF lower(trim(nombre_real)) IS DISTINCT FROM 'blanco' THEN
    RAISE NOTICE 'El equipo id 1 se llama "%" y no "blanco"; no se cambia su color.', nombre_real;
  ELSE
    UPDATE public.equipos
    SET color = '#FFFFFF'
    WHERE id = 1
      AND lower(trim(nombre)) = 'blanco';
  END IF;

  nombre_real := NULL;
  SELECT nombre INTO nombre_real
  FROM public.equipos
  WHERE id = 2;

  IF NOT FOUND THEN
    RAISE NOTICE 'No existe el equipo con id 2; no se cambia su color.';
  ELSIF lower(trim(nombre_real)) IS DISTINCT FROM 'naranja' THEN
    RAISE NOTICE 'El equipo id 2 se llama "%" y no "naranja"; no se cambia su color.', nombre_real;
  ELSE
    UPDATE public.equipos
    SET color = '#F97316'
    WHERE id = 2
      AND lower(trim(nombre)) = 'naranja';
  END IF;
END $$;
