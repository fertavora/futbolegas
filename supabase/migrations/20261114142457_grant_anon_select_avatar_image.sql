-- avatar_image se añadió después del GRANT por columnas de anon.
-- Sin este privilegio, un SELECT de esa columna (listado y clasificacion,
-- que corre como el rol que llama) falla con
-- "permission denied for table jugadores".
-- telefono y user_id siguen fuera del rol anon.

GRANT SELECT (avatar_image) ON TABLE public.jugadores TO anon;
