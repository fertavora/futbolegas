-- comparte_grupo_con puede devolver NULL si la sesión no tiene ficha:
-- jugador_id_sesion() es NULL y FALSE OR NULL OR FALSE es NULL.
-- WHEN NOT NULL no entra en el CASE, y IF NOT NULL no corta el IF.
-- IS NOT TRUE trata NULL como ausencia de grupo compartido.
-- No se edita 20261231233410: esa versión ya puede estar aplicada en local.

CREATE OR REPLACE FUNCTION public.nivel_ficha_jugador(p_id bigint)
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT CASE
    WHEN auth.uid() IS NULL THEN NULL
    WHEN public.comparte_grupo_con(p_id) IS NOT TRUE THEN NULL
    ELSE (SELECT j.nivel FROM public.jugadores j WHERE j.id = p_id)
  END;
$$;

CREATE OR REPLACE FUNCTION public.crear_objecion_nivel(
  p_jugador_objetado_id bigint,
  p_nivel_sugerido text,
  p_motivo text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_objetor_id bigint;
  v_nivel text;
  v_motivo text;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 'unauthorized');
  END IF;

  IF public.is_admin() THEN
    RETURN jsonb_build_object('ok', false, 'code', 'admin');
  END IF;

  SELECT id INTO v_objetor_id
  FROM public.jugadores
  WHERE user_id = v_uid
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'code', 'sin_ficha');
  END IF;

  IF v_objetor_id = p_jugador_objetado_id THEN
    RETURN jsonb_build_object('ok', false, 'code', 'propio');
  END IF;

  IF public.comparte_grupo_con(p_jugador_objetado_id) IS NOT TRUE THEN
    RETURN jsonb_build_object('ok', false, 'code', 'no_encontrado');
  END IF;

  SELECT nivel INTO v_nivel
  FROM public.jugadores
  WHERE id = p_jugador_objetado_id;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'code', 'no_encontrado');
  END IF;

  IF v_nivel IS NULL OR v_nivel NOT IN ('paquete', 'federado', 'leyenda') THEN
    RETURN jsonb_build_object('ok', false, 'code', 'sin_nivel');
  END IF;

  IF p_nivel_sugerido IS NULL
     OR p_nivel_sugerido NOT IN ('paquete', 'federado', 'leyenda')
     OR p_nivel_sugerido = v_nivel THEN
    RETURN jsonb_build_object('ok', false, 'code', 'nivel_sugerido');
  END IF;

  v_motivo := NULL;
  IF p_motivo IS NOT NULL AND btrim(p_motivo) <> '' THEN
    v_motivo := btrim(p_motivo);
    IF char_length(v_motivo) > 200 THEN
      RETURN jsonb_build_object('ok', false, 'code', 'motivo');
    END IF;
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.objeciones_nivel
    WHERE jugador_objetor_id = v_objetor_id
      AND jugador_objetado_id = p_jugador_objetado_id
      AND estado = 'pendiente'
  ) THEN
    RETURN jsonb_build_object('ok', false, 'code', 'duplicada');
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.objeciones_nivel
    WHERE jugador_objetor_id = v_objetor_id
      AND jugador_objetado_id = p_jugador_objetado_id
      AND estado = 'rechazada'
      AND omite_cooldown = false
      AND nivel_actual = v_nivel
      AND resolved_at > now() - interval '30 days'
  ) THEN
    RETURN jsonb_build_object('ok', false, 'code', 'cooldown');
  END IF;

  BEGIN
    INSERT INTO public.objeciones_nivel (
      jugador_objetado_id,
      jugador_objetor_id,
      nivel_actual,
      nivel_sugerido,
      motivo,
      estado,
      resolved_at,
      resolved_by,
      omite_cooldown
    ) VALUES (
      p_jugador_objetado_id,
      v_objetor_id,
      v_nivel,
      p_nivel_sugerido,
      v_motivo,
      'pendiente',
      NULL,
      NULL,
      false
    );
  EXCEPTION
    WHEN unique_violation THEN
      RETURN jsonb_build_object('ok', false, 'code', 'duplicada');
  END;

  RETURN jsonb_build_object('ok', true);
END;
$$;

REVOKE ALL ON FUNCTION public.nivel_ficha_jugador(bigint) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.nivel_ficha_jugador(bigint) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.crear_objecion_nivel(bigint, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.crear_objecion_nivel(bigint, text, text) TO authenticated, service_role;

NOTIFY pgrst, 'reload schema';
