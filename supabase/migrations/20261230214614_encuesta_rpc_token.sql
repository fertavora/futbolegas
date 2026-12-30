-- El envío de la encuesta deja de usar la service role. El route handler
-- llama al RPC con la anon key y un token de servidor. En la base solo
-- queda el hash sha256, en private.encuesta_config (esquema no expuesto).
-- Sin token configurado, o si el hash no coincide, el RPC rechaza.

CREATE SCHEMA IF NOT EXISTS private;

REVOKE ALL ON SCHEMA private FROM PUBLIC;
REVOKE ALL ON SCHEMA private FROM anon, authenticated;

CREATE TABLE private.encuesta_config (
  id smallint PRIMARY KEY,
  token_hash text NOT NULL,
  CONSTRAINT encuesta_config_una_fila CHECK (id = 1),
  CONSTRAINT encuesta_config_token_hash_chk CHECK (token_hash ~ '^[a-f0-9]{64}$')
);

COMMENT ON TABLE private.encuesta_config IS
  'Hash sha256 del token de servidor de la encuesta. Una sola fila (id = 1). No se expone por PostgREST.';

ALTER TABLE private.encuesta_config ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE private.encuesta_config FROM PUBLIC;
REVOKE ALL ON TABLE private.encuesta_config FROM anon, authenticated;

CREATE OR REPLACE FUNCTION private.encuesta_hashes_iguales(p_a text, p_b text)
RETURNS boolean
LANGUAGE plpgsql
IMMUTABLE
SET search_path = ''
AS $$
DECLARE
  i integer;
  v_diff integer := 0;
BEGIN
  IF p_a IS NULL OR p_b IS NULL OR char_length(p_a) <> 64 OR char_length(p_b) <> 64 THEN
    RETURN false;
  END IF;
  FOR i IN 1..64 LOOP
    v_diff := v_diff | (ascii(substr(p_a, i, 1)) # ascii(substr(p_b, i, 1)));
  END LOOP;
  RETURN v_diff = 0;
END;
$$;

CREATE OR REPLACE FUNCTION private.encuesta_token_valido(p_token text)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, private, extensions
AS $$
DECLARE
  v_guardado text;
  v_recibido text;
BEGIN
  IF p_token IS NULL OR btrim(p_token) = '' THEN
    RETURN false;
  END IF;
  SELECT c.token_hash INTO v_guardado
  FROM private.encuesta_config c
  WHERE c.id = 1;
  IF v_guardado IS NULL THEN
    RETURN false;
  END IF;
  v_recibido := encode(extensions.digest(convert_to(p_token, 'UTF8'), 'sha256'), 'hex');
  RETURN private.encuesta_hashes_iguales(v_recibido, v_guardado);
END;
$$;

REVOKE ALL ON FUNCTION private.encuesta_hashes_iguales(text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION private.encuesta_hashes_iguales(text, text) FROM anon, authenticated;
REVOKE ALL ON FUNCTION private.encuesta_token_valido(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION private.encuesta_token_valido(text) FROM anon, authenticated;

DROP FUNCTION IF EXISTS public.enviar_encuesta_respuesta(
  text, text, text, text[], text, text[], text, text, text, text, text, text, text, text, text, boolean, text
);
DROP FUNCTION IF EXISTS public.encuesta_limite_alcanzado(text);

CREATE OR REPLACE FUNCTION public.enviar_encuesta_respuesta(
  p_frecuencia text,
  p_rol text,
  p_tamano text,
  p_organizacion text[],
  p_organizacion_otra text,
  p_util text[],
  p_precio_barato text,
  p_precio_caro text,
  p_precio_demasiado_caro text,
  p_crearia_grupo text,
  p_crearia_grupo_porque text,
  p_organizador_pagaria text,
  p_organizador_pagaria_porque text,
  p_mejoras text,
  p_email text,
  p_consentimiento boolean,
  p_ip_hash text,
  p_token text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, private, extensions
AS $$
DECLARE
  v_id uuid;
  v_email text;
  v_consent boolean := coalesce(p_consentimiento, false);
  v_org text[];
  v_util text[];
  v_otra text;
  v_porque_crear text;
  v_porque_pagar text;
  v_mejoras text;
  v_recientes integer;
BEGIN
  IF NOT private.encuesta_token_valido(p_token) THEN
    RAISE EXCEPTION 'token de encuesta no válido' USING ERRCODE = '22023';
  END IF;

  IF p_ip_hash IS NULL OR p_ip_hash !~ '^[a-f0-9]{64}$' THEN
    RAISE EXCEPTION 'hash de IP no válido' USING ERRCODE = '22023';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext('encuesta:' || p_ip_hash));

  SELECT count(*)::integer INTO v_recientes
  FROM public.encuesta_respuestas
  WHERE ip_hash = p_ip_hash
    AND created_at > now() - interval '24 hours';

  IF v_recientes >= 3 THEN
    RAISE EXCEPTION 'limite de envios' USING ERRCODE = 'P0001';
  END IF;

  IF p_frecuencia IS NULL OR p_frecuencia NOT IN ('cada_semana', 'cada_dos_semanas', 'una_vez_al_mes', 'de_vez_en_cuando') THEN
    RAISE EXCEPTION 'frecuencia no válida' USING ERRCODE = '22023';
  END IF;
  IF p_rol IS NULL OR p_rol NOT IN ('organizo', 'juego', 'ambas') THEN
    RAISE EXCEPTION 'rol no válido' USING ERRCODE = '22023';
  END IF;
  IF p_tamano IS NULL OR p_tamano NOT IN ('menos_10', 'entre_10_15', 'entre_16_20', 'mas_20') THEN
    RAISE EXCEPTION 'tamaño no válido' USING ERRCODE = '22023';
  END IF;

  v_org := public.encuesta_opciones_unicas(
    p_organizacion,
    ARRAY['whatsapp', 'excel', 'otra', 'nada']::text[]
  );
  v_util := public.encuesta_opciones_unicas(
    p_util,
    ARRAY['apuntarse', 'cola', 'equipos', 'clasificacion', 'campos', 'avisos']::text[]
  );
  v_otra := public.encuesta_texto_opcional(p_organizacion_otra, 200);
  v_mejoras := public.encuesta_texto_opcional(p_mejoras, 2000);
  v_email := public.encuesta_texto_opcional(p_email, 254);

  IF v_email IS NOT NULL THEN
    v_email := lower(v_email);
    IF v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' THEN
      RAISE EXCEPTION 'email no válido' USING ERRCODE = '22023';
    END IF;
    IF v_consent IS NOT TRUE THEN
      RAISE EXCEPTION 'hace falta consentimiento' USING ERRCODE = '22023';
    END IF;
  ELSE
    v_consent := false;
  END IF;

  IF v_email IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.encuesta_respuestas e WHERE lower(e.email) = v_email
  ) THEN
    RETURN NULL;
  END IF;

  IF p_rol = 'juego' THEN
    IF p_organizador_pagaria IS NULL OR p_organizador_pagaria NOT IN ('si', 'quiza', 'no') THEN
      RAISE EXCEPTION 'falta si el organizador pagaría' USING ERRCODE = '22023';
    END IF;
    v_porque_pagar := public.encuesta_texto_opcional(p_organizador_pagaria_porque, 1000);
    INSERT INTO public.encuesta_respuestas (
      frecuencia, rol, tamano, organizacion, organizacion_otra, util,
      organizador_pagaria, organizador_pagaria_porque, mejoras,
      email, consentimiento, consentimiento_at, ip_hash
    ) VALUES (
      p_frecuencia, p_rol, p_tamano, v_org, v_otra, v_util,
      p_organizador_pagaria, v_porque_pagar, v_mejoras,
      v_email, v_consent, CASE WHEN v_consent THEN now() ELSE NULL END, p_ip_hash
    )
    RETURNING id INTO v_id;
  ELSE
    IF p_precio_barato IS NULL OR p_precio_barato NOT IN ('0_10', '10_20', '20_30', '30_50', 'mas_50')
      OR p_precio_caro IS NULL OR p_precio_caro NOT IN ('0_10', '10_20', '20_30', '30_50', 'mas_50')
      OR p_precio_demasiado_caro IS NULL OR p_precio_demasiado_caro NOT IN ('0_10', '10_20', '20_30', '30_50', 'mas_50')
    THEN
      RAISE EXCEPTION 'faltan rangos de precio' USING ERRCODE = '22023';
    END IF;
    IF p_crearia_grupo IS NULL OR p_crearia_grupo NOT IN ('si', 'quiza', 'no') THEN
      RAISE EXCEPTION 'falta si crearía el grupo' USING ERRCODE = '22023';
    END IF;
    v_porque_crear := public.encuesta_texto_opcional(p_crearia_grupo_porque, 1000);
    INSERT INTO public.encuesta_respuestas (
      frecuencia, rol, tamano, organizacion, organizacion_otra, util,
      precio_barato, precio_caro, precio_demasiado_caro,
      crearia_grupo, crearia_grupo_porque, mejoras,
      email, consentimiento, consentimiento_at, ip_hash
    ) VALUES (
      p_frecuencia, p_rol, p_tamano, v_org, v_otra, v_util,
      p_precio_barato, p_precio_caro, p_precio_demasiado_caro,
      p_crearia_grupo, v_porque_crear, v_mejoras,
      v_email, v_consent, CASE WHEN v_consent THEN now() ELSE NULL END, p_ip_hash
    )
    RETURNING id INTO v_id;
  END IF;

  RETURN v_id;
EXCEPTION
  WHEN unique_violation THEN
    RETURN NULL;
END;
$$;

CREATE OR REPLACE FUNCTION public.encuesta_limite_alcanzado(p_ip_hash text, p_token text)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, private, extensions
AS $$
BEGIN
  IF NOT private.encuesta_token_valido(p_token) THEN
    RAISE EXCEPTION 'token de encuesta no válido' USING ERRCODE = '22023';
  END IF;
  IF p_ip_hash IS NULL OR p_ip_hash !~ '^[a-f0-9]{64}$' THEN
    RAISE EXCEPTION 'hash de IP no válido' USING ERRCODE = '22023';
  END IF;
  RETURN (
    SELECT count(*) >= 3
    FROM public.encuesta_respuestas
    WHERE ip_hash = p_ip_hash
      AND created_at > now() - interval '24 hours'
  );
END;
$$;

REVOKE ALL ON FUNCTION public.enviar_encuesta_respuesta(
  text, text, text, text[], text, text[], text, text, text, text, text, text, text, text, text, boolean, text, text
) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.enviar_encuesta_respuesta(
  text, text, text, text[], text, text[], text, text, text, text, text, text, text, text, text, boolean, text, text
) FROM anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.enviar_encuesta_respuesta(
  text, text, text, text[], text, text[], text, text, text, text, text, text, text, text, text, boolean, text, text
) TO anon;

REVOKE ALL ON FUNCTION public.encuesta_limite_alcanzado(text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.encuesta_limite_alcanzado(text, text) FROM anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.encuesta_limite_alcanzado(text, text) TO anon;

REVOKE ALL ON TABLE public.encuesta_respuestas FROM anon;
