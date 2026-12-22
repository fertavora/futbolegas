-- Color y, si existe, el PNG de la camiseta. Las filas que ya existen
-- reciben #6b7280, un gris neutro, y camiseta NULL. Los ids 3 y 4 son
-- Rosa y Amarillo en producción: se les pone el PNG de /public y el hex
-- medido en ese archivo. Local y CI aplican este archivo con
-- `supabase db reset`. QA lo aplica `apply-qa-migrations.sh`.
-- Producción lo aplica el workflow `prod-migrations.yml`.
-- No enlaza ni empuja a un proyecto remoto.

ALTER TABLE public.equipos
  ADD COLUMN color text NOT NULL DEFAULT '#6b7280';

ALTER TABLE public.equipos
  ADD CONSTRAINT equipos_color_hex CHECK (color ~ '^#[0-9A-Fa-f]{6}$');

ALTER TABLE public.equipos
  ADD COLUMN camiseta text;

ALTER TABLE public.equipos
  ADD CONSTRAINT equipos_camiseta_ruta CHECK (
    camiseta IS NULL OR camiseta ~ '^/[A-Za-z0-9._-]+$'
  );

COMMENT ON COLUMN public.equipos.color IS
  'Hex #RRGGBB de la camiseta. #6b7280 es el gris neutro de las filas que ya existían al añadir la columna.';

COMMENT ON COLUMN public.equipos.camiseta IS
  'Ruta del PNG en /public, por ejemplo /rosa.png. NULL si no hay foto y hay que teñir el SVG con color.';

-- Ids fijos de producción: 3 Rosa, 4 Amarillo. El hex sale del cuerpo del PNG.
UPDATE public.equipos
SET color = '#cc379b', camiseta = '/rosa.png'
WHERE id = 3;

UPDATE public.equipos
SET color = '#b2cf01', camiseta = '/amarillo.png'
WHERE id = 4;
