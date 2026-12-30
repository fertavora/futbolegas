-- El envío de la encuesta solo lo llama el route handler con la service role.
-- anon no puede invocar el RPC ni elegir el hash de IP. El tope es 3 envíos
-- por hash en 24 horas, serializado con un advisory lock de transacción.
-- Un email ya guardado no inserta otra fila: la función devuelve null.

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

REVOKE ALL ON FUNCTION public.enviar_encuesta_respuesta(
  text, text, text, text[], text, text[], text, text, text, text, text, text, text, text, text, boolean, text
) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.enviar_encuesta_respuesta(
  text, text, text, text[], text, text[], text, text, text, text, text, text, text, text, text, boolean, text
) FROM anon, authenticated;

GRANT EXECUTE ON FUNCTION public.enviar_encuesta_respuesta(
  text, text, text, text[], text, text[], text, text, text, text, text, text, text, text, text, boolean, text
) TO service_role;

CREATE OR REPLACE FUNCTION public.encuesta_limite_alcanzado(p_ip_hash text)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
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

REVOKE ALL ON FUNCTION public.encuesta_limite_alcanzado(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.encuesta_limite_alcanzado(text) FROM anon, authenticated;
GRANT EXECUTE ON FUNCTION public.encuesta_limite_alcanzado(text) TO service_role;
