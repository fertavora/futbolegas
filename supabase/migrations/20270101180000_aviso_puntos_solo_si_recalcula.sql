-- El aviso de cambio de puntos solo se marca cuando la temporada activa se recalcula.
-- Timestamp posterior a 20270101170000.

CREATE OR REPLACE FUNCTION public.guardar_sistema_puntos(
  p_grupo_id bigint,
  p_victoria integer,
  p_empate integer,
  p_derrota integer
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_recalc jsonb;
BEGIN
  IF auth.uid() IS NULL OR NOT public.es_admin_grupo(p_grupo_id) THEN
    RETURN jsonb_build_object('ok', false, 'codigo', 'sin_permiso');
  END IF;
  IF p_victoria IS NULL OR p_empate IS NULL OR p_derrota IS NULL
     OR p_victoria < 0 OR p_empate < 0 OR p_derrota < 0
     OR p_victoria > 20 OR p_empate > 20 OR p_derrota > 20 THEN
    RETURN jsonb_build_object('ok', false, 'codigo', 'puntos_invalidos');
  END IF;

  UPDATE public.grupos
  SET puntos_victoria = p_victoria,
      puntos_empate = p_empate,
      puntos_derrota = p_derrota
  WHERE id = p_grupo_id;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'codigo', 'grupo_no_encontrado');
  END IF;

  v_recalc := public.recalcular_puntos_temporada_activa(p_grupo_id);
  IF coalesce((v_recalc ->> 'ok')::boolean, false) THEN
    UPDATE public.grupos
    SET puntos_aviso_at = now()
    WHERE id = p_grupo_id;
    RETURN v_recalc;
  END IF;
  IF v_recalc ->> 'codigo' = 'sin_temporada' THEN
    RETURN jsonb_build_object('ok', true, 'partidos', 0);
  END IF;
  RAISE EXCEPTION 'no se pudo recalcular la clasificación' USING ERRCODE = 'P0001';
END;
$$;

REVOKE ALL ON FUNCTION public.guardar_sistema_puntos(bigint, integer, integer, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.guardar_sistema_puntos(bigint, integer, integer, integer) TO authenticated, service_role;

NOTIFY pgrst, 'reload schema';
