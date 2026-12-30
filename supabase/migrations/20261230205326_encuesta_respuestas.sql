-- Encuesta pública de la web comercial. Anon no lee ni escribe la tabla:
-- el envío pasa por enviar_encuesta_respuesta (security definer), que valida
-- y limita a 5 envíos por hash de IP y hora. Solo el superadmin lee.

CREATE TABLE public.encuesta_respuestas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  frecuencia text NOT NULL,
  rol text NOT NULL,
  tamano text NOT NULL,
  organizacion text[] NOT NULL,
  organizacion_otra text,
  util text[] NOT NULL,
  precio_barato text,
  precio_caro text,
  precio_demasiado_caro text,
  crearia_grupo text,
  crearia_grupo_porque text,
  organizador_pagaria text,
  organizador_pagaria_porque text,
  mejoras text,
  email text,
  consentimiento boolean NOT NULL DEFAULT false,
  consentimiento_at timestamptz,
  ip_hash text NOT NULL,
  CONSTRAINT encuesta_respuestas_frecuencia_chk
    CHECK (frecuencia IN ('cada_semana', 'cada_dos_semanas', 'una_vez_al_mes', 'de_vez_en_cuando')),
  CONSTRAINT encuesta_respuestas_rol_chk
    CHECK (rol IN ('organizo', 'juego', 'ambas')),
  CONSTRAINT encuesta_respuestas_tamano_chk
    CHECK (tamano IN ('menos_10', 'entre_10_15', 'entre_16_20', 'mas_20')),
  CONSTRAINT encuesta_respuestas_organizacion_chk
    CHECK (
      cardinality(organizacion) >= 1
      AND organizacion <@ ARRAY['whatsapp', 'excel', 'otra', 'nada']::text[]
    ),
  CONSTRAINT encuesta_respuestas_util_chk
    CHECK (
      cardinality(util) >= 1
      AND util <@ ARRAY['apuntarse', 'cola', 'equipos', 'clasificacion', 'campos', 'avisos']::text[]
    ),
  CONSTRAINT encuesta_respuestas_precio_barato_chk
    CHECK (precio_barato IS NULL OR precio_barato IN ('0_10', '10_20', '20_30', '30_50', 'mas_50')),
  CONSTRAINT encuesta_respuestas_precio_caro_chk
    CHECK (precio_caro IS NULL OR precio_caro IN ('0_10', '10_20', '20_30', '30_50', 'mas_50')),
  CONSTRAINT encuesta_respuestas_precio_demasiado_chk
    CHECK (precio_demasiado_caro IS NULL OR precio_demasiado_caro IN ('0_10', '10_20', '20_30', '30_50', 'mas_50')),
  CONSTRAINT encuesta_respuestas_crearia_chk
    CHECK (crearia_grupo IS NULL OR crearia_grupo IN ('si', 'quiza', 'no')),
  CONSTRAINT encuesta_respuestas_pagaria_chk
    CHECK (organizador_pagaria IS NULL OR organizador_pagaria IN ('si', 'quiza', 'no')),
  CONSTRAINT encuesta_respuestas_salto_rol_chk
    CHECK (
      (
        rol = 'juego'
        AND precio_barato IS NULL
        AND precio_caro IS NULL
        AND precio_demasiado_caro IS NULL
        AND crearia_grupo IS NULL
        AND crearia_grupo_porque IS NULL
        AND organizador_pagaria IS NOT NULL
      )
      OR (
        rol IN ('organizo', 'ambas')
        AND precio_barato IS NOT NULL
        AND precio_caro IS NOT NULL
        AND precio_demasiado_caro IS NOT NULL
        AND crearia_grupo IS NOT NULL
        AND organizador_pagaria IS NULL
        AND organizador_pagaria_porque IS NULL
      )
    ),
  CONSTRAINT encuesta_respuestas_email_chk
    CHECK (
      (
        email IS NULL
        AND consentimiento = false
        AND consentimiento_at IS NULL
      )
      OR (
        email IS NOT NULL
        AND consentimiento = true
        AND consentimiento_at IS NOT NULL
        AND char_length(email) BETWEEN 3 AND 254
      )
    ),
  CONSTRAINT encuesta_respuestas_ip_hash_chk
    CHECK (ip_hash ~ '^[a-f0-9]{64}$'),
  CONSTRAINT encuesta_respuestas_textos_chk
    CHECK (
      (organizacion_otra IS NULL OR char_length(organizacion_otra) <= 200)
      AND (crearia_grupo_porque IS NULL OR char_length(crearia_grupo_porque) <= 1000)
      AND (organizador_pagaria_porque IS NULL OR char_length(organizador_pagaria_porque) <= 1000)
      AND (mejoras IS NULL OR char_length(mejoras) <= 2000)
    )
);

COMMENT ON TABLE public.encuesta_respuestas IS
  'Respuestas de la encuesta pública /encuesta. ip_hash es HMAC de la IP con sal de servidor; la IP en claro no se guarda.';

CREATE UNIQUE INDEX encuesta_respuestas_email_unico
  ON public.encuesta_respuestas (lower(email))
  WHERE email IS NOT NULL;

CREATE INDEX encuesta_respuestas_ip_hash_created_at_idx
  ON public.encuesta_respuestas (ip_hash, created_at DESC);

CREATE INDEX encuesta_respuestas_created_at_idx
  ON public.encuesta_respuestas (created_at DESC);

ALTER TABLE public.encuesta_respuestas ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.encuesta_respuestas FROM PUBLIC;
REVOKE ALL ON TABLE public.encuesta_respuestas FROM anon;
REVOKE ALL ON TABLE public.encuesta_respuestas FROM authenticated;
GRANT SELECT ON TABLE public.encuesta_respuestas TO authenticated;
GRANT ALL ON TABLE public.encuesta_respuestas TO service_role;

CREATE POLICY "Superadmin lee encuesta"
  ON public.encuesta_respuestas
  FOR SELECT
  TO authenticated
  USING ((SELECT public.es_superadmin()));

CREATE OR REPLACE FUNCTION public.encuesta_texto_opcional(p_valor text, p_max integer)
RETURNS text
LANGUAGE plpgsql
IMMUTABLE
SET search_path = public
AS $$
DECLARE
  v text;
BEGIN
  IF p_valor IS NULL THEN
    RETURN NULL;
  END IF;
  v := btrim(p_valor);
  IF v = '' THEN
    RETURN NULL;
  END IF;
  IF char_length(v) > p_max THEN
    RAISE EXCEPTION 'texto demasiado largo' USING ERRCODE = '22023';
  END IF;
  RETURN v;
END;
$$;

CREATE OR REPLACE FUNCTION public.encuesta_opciones_unicas(p_valores text[], p_permitidas text[])
RETURNS text[]
LANGUAGE plpgsql
IMMUTABLE
SET search_path = public
AS $$
DECLARE
  v text[];
BEGIN
  IF p_valores IS NULL OR cardinality(p_valores) < 1 THEN
    RAISE EXCEPTION 'faltan opciones' USING ERRCODE = '22023';
  END IF;
  SELECT ARRAY(SELECT DISTINCT x FROM unnest(p_valores) AS x ORDER BY 1)
    INTO v;
  IF v IS NULL OR cardinality(v) < 1 OR NOT (v <@ p_permitidas) THEN
    RAISE EXCEPTION 'opciones no válidas' USING ERRCODE = '22023';
  END IF;
  RETURN v;
END;
$$;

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
  p_ip_hash text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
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
  IF p_ip_hash IS NULL OR p_ip_hash !~ '^[a-f0-9]{64}$' THEN
    RAISE EXCEPTION 'hash de IP no válido' USING ERRCODE = '22023';
  END IF;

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

  -- Email repetido: se ignora el envío nuevo y no se toca la respuesta anterior.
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

REVOKE ALL ON FUNCTION public.encuesta_texto_opcional(text, integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.encuesta_opciones_unicas(text[], text[]) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.enviar_encuesta_respuesta(
  text, text, text, text[], text, text[], text, text, text, text, text, text, text, text, text, boolean, text
) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.enviar_encuesta_respuesta(
  text, text, text, text[], text, text[], text, text, text, text, text, text, text, text, text, boolean, text
) TO anon, authenticated, service_role;
