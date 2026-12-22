-- Bucket público de fotos de perfil. No usa URLs firmadas: la foto se ve
-- en páginas abiertas. El archivo va en {jugador_id}/{timestamp}.webp y
-- jugadores.avatar_image guarda avatares/{jugador_id}/{timestamp}.webp.
-- La RPC clasificacion no cambia: sigue leyendo esa columna.
--
-- Límite 2 MiB. Solo image/webp e image/jpeg. SELECT público. INSERT,
-- UPDATE y DELETE solo en la carpeta del propio jugador, o si is_admin().
--
-- QA recarga los datos de storage, no sus policies. Si el bucket o las
-- policies siguen de un despliegue anterior, se dejan en este mismo estado.

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'avatares',
  'avatares',
  true,
  2097152,
  ARRAY['image/webp', 'image/jpeg']::text[]
)
ON CONFLICT (id) DO UPDATE
SET
  "public" = EXCLUDED."public",
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

DROP POLICY IF EXISTS "Lectura publica avatares" ON storage.objects;
CREATE POLICY "Lectura publica avatares"
  ON storage.objects
  FOR SELECT
  TO public
  USING (bucket_id = 'avatares');

DROP POLICY IF EXISTS "Insertar avatar propio o admin" ON storage.objects;
CREATE POLICY "Insertar avatar propio o admin"
  ON storage.objects
  FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'avatares'
    AND (
      (SELECT public.is_admin())
      OR (storage.foldername(name))[1] = (
        SELECT id::text FROM public.jugadores WHERE user_id = (SELECT auth.uid())
      )
    )
  );

DROP POLICY IF EXISTS "Actualizar avatar propio o admin" ON storage.objects;
CREATE POLICY "Actualizar avatar propio o admin"
  ON storage.objects
  FOR UPDATE
  TO authenticated
  USING (
    bucket_id = 'avatares'
    AND (
      (SELECT public.is_admin())
      OR (storage.foldername(name))[1] = (
        SELECT id::text FROM public.jugadores WHERE user_id = (SELECT auth.uid())
      )
    )
  )
  WITH CHECK (
    bucket_id = 'avatares'
    AND (
      (SELECT public.is_admin())
      OR (storage.foldername(name))[1] = (
        SELECT id::text FROM public.jugadores WHERE user_id = (SELECT auth.uid())
      )
    )
  );

DROP POLICY IF EXISTS "Borrar avatar propio o admin" ON storage.objects;
CREATE POLICY "Borrar avatar propio o admin"
  ON storage.objects
  FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'avatares'
    AND (
      (SELECT public.is_admin())
      OR (storage.foldername(name))[1] = (
        SELECT id::text FROM public.jugadores WHERE user_id = (SELECT auth.uid())
      )
    )
  );
