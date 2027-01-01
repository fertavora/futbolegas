import { expect, test } from '@playwright/test';

function credencialesAnon() {
  return {
    url: process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/$/, '') ?? '',
    key: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? '',
  };
}

const funcionesRevocadas: { nombre: string; cuerpo: Record<string, unknown> }[] = [
  { nombre: 'listar_push_suscripciones', cuerpo: {} },
  { nombre: 'listar_push_suscripciones_baja', cuerpo: { p_partido_id: 1, p_user_id: '00000000-0000-0000-0000-000000000001' } },
  { nombre: 'borrar_push_endpoints', cuerpo: { p_endpoints: [] } },
  { nombre: 'superadmin_listar_grupos', cuerpo: {} },
  { nombre: 'superadmin_listar_usuarios', cuerpo: {} },
  { nombre: 'superadmin_metricas', cuerpo: {} },
  { nombre: 'admin_set_jugador_admin', cuerpo: { p_jugador_id: 1, p_es_admin: false } },
  { nombre: 'recalcular_puntos_temporada_activa', cuerpo: { p_grupo_id: 1 } },
  { nombre: 'guardar_sistema_puntos', cuerpo: { p_grupo_id: 1, p_victoria: 3, p_empate: 1, p_derrota: 0 } },
  { nombre: 'aceptar_invitacion_unirme', cuerpo: { p_token: 'x'.repeat(43) } },
  { nombre: 'unirse_con_enlace', cuerpo: { p_token: 'x'.repeat(43) } },
  { nombre: 'asegurar_ficha_propia', cuerpo: { p_nombre: 'Prueba' } },
  { nombre: 'crear_objecion_nivel', cuerpo: { p_jugador_objetado_id: 1, p_nivel_sugerido: 'federado', p_motivo: null } },
  { nombre: 'nivel_ficha_jugador', cuerpo: { p_id: 1 } },
  { nombre: 'registrar_inscripcion_partido', cuerpo: { p_partido_id: 1, p_estado: 'baja' } },
  { nombre: 'estado_invitacion', cuerpo: { p_token: 'x'.repeat(43) } },
  { nombre: 'es_superadmin', cuerpo: {} },
  { nombre: 'is_admin', cuerpo: {} },
  { nombre: 'jugador_id_sesion', cuerpo: {} },
  { nombre: 'comparte_grupo_con', cuerpo: { p_jugador_id: 1 } },
  { nombre: 'es_admin_grupo', cuerpo: { p_grupo_id: 1 } },
  { nombre: 'es_miembro_grupo', cuerpo: { p_grupo_id: 1 } },
  { nombre: 'partido_esta_jugado', cuerpo: { p_partido_id: 1 } },
  { nombre: 'tomar_avisos_comentarios_partido', cuerpo: { p_partido_id: 1, p_autor_id: '00000000-0000-0000-0000-000000000001' } },
  { nombre: 'borrar_push_endpoints_comentarios', cuerpo: { p_partido_id: 1, p_endpoints: [] } },
  {
    nombre: 'crear_grupo_completo',
    cuerpo: {
      p_nombre: 'Grupo prueba',
      p_slug: 'grupo-prueba',
      p_escudo_url: null,
      p_dia_semana: null,
      p_hora_habitual: null,
      p_cupo_titulares: 16,
      p_camiseta1_nombre: 'Uno',
      p_camiseta1_color: '#111111',
      p_camiseta2_nombre: 'Dos',
      p_camiseta2_color: '#eeeeee',
      p_token_hash: 'a'.repeat(64),
      p_token: 'b'.repeat(43),
    },
  },
];

test('anon recibe 42501 al llamar por RPC a las funciones revocadas', async ({ request }) => {
  const { url, key } = credencialesAnon();
  test.skip(!url || !key, 'Faltan NEXT_PUBLIC_SUPABASE_URL o NEXT_PUBLIC_SUPABASE_ANON_KEY');
  const cabeceras = {
    apikey: key,
    Authorization: `Bearer ${key}`,
    'Content-Type': 'application/json',
  };

  for (const funcion of funcionesRevocadas) {
    await test.step(`anon no ejecuta ${funcion.nombre}`, async () => {
      const respuesta = await request.post(`${url}/rest/v1/rpc/${funcion.nombre}`, {
        headers: cabeceras,
        data: funcion.cuerpo,
      });
      const cuerpo = await respuesta.json() as { code?: string; message?: string };
      expect(respuesta.status(), `${funcion.nombre} tiene que rechazar a anon`).toBeGreaterThanOrEqual(400);
      expect(cuerpo.code, `${funcion.nombre} responde permiso denegado`).toBe('42501');
    });
  }
});

test('anon sigue pudiendo leer la vista de unirse y el límite de la encuesta', async ({ request }) => {
  const { url, key } = credencialesAnon();
  test.skip(!url || !key, 'Faltan NEXT_PUBLIC_SUPABASE_URL o NEXT_PUBLIC_SUPABASE_ANON_KEY');
  const cabeceras = {
    apikey: key,
    Authorization: `Bearer ${key}`,
    'Content-Type': 'application/json',
  };

  await test.step('vista_unirme responde sin sesión', async () => {
    const respuesta = await request.post(`${url}/rest/v1/rpc/vista_unirme`, {
      headers: cabeceras,
      data: { p_token: 'x'.repeat(43) },
    });
    expect(respuesta.ok(), 'vista_unirme sigue ejecutable por anon').toBeTruthy();
    const cuerpo = await respuesta.json() as { estado?: string };
    expect(cuerpo.estado, 'Un token inventado no es un enlace válido').toBe('invalida');
  });

  await test.step('encuesta_limite_alcanzado no es un 42501', async () => {
    const token = process.env.ENCUESTA_RPC_TOKEN?.trim() || 'futbolegas-encuesta-rpc-dev';
    const respuesta = await request.post(`${url}/rest/v1/rpc/encuesta_limite_alcanzado`, {
      headers: cabeceras,
      data: { p_ip_hash: 'a'.repeat(64), p_token: token },
    });
    const cuerpo = await respuesta.json() as { code?: string } | boolean;
    expect(respuesta.ok(), 'La encuesta anónima sigue consultando el límite').toBeTruthy();
    expect(cuerpo, 'Una IP nueva no está bloqueada').toBe(false);
  });
});

test('un JWT authenticated no ejecuta las RPC de push ni lee suscripciones ajenas', async ({ request }) => {
  const { url, key } = credencialesAnon();
  test.skip(!url || !key, 'Faltan NEXT_PUBLIC_SUPABASE_URL o NEXT_PUBLIC_SUPABASE_ANON_KEY');
  const email = process.env.TEST_PLAYER_EMAIL || 'jugador1@futbolegas.com';
  const password = process.env.TEST_PLAYER_PASSWORD || 'password123';
  const adminEmail = process.env.TEST_USER_EMAIL || 'admin@futbolegas.com';
  const adminPassword = process.env.TEST_USER_PASSWORD || 'password123';

  async function tokenDe(correo: string, clave: string) {
    const sesion = await request.post(`${url}/auth/v1/token?grant_type=password`, {
      headers: { apikey: key, 'Content-Type': 'application/json' },
      data: { email: correo, password: clave },
    });
    expect(sesion.ok(), `La cuenta ${correo} inicia sesión`).toBeTruthy();
    const cuerpo = await sesion.json() as { access_token?: string };
    expect(cuerpo.access_token, 'La sesión trae access_token').toBeTruthy();
    return cuerpo.access_token!;
  }

  const jugador = await tokenDe(email, password);
  const admin = await tokenDe(adminEmail, adminPassword);
  const rpcs: { nombre: string; cuerpo: Record<string, unknown> }[] = [
    { nombre: 'listar_push_suscripciones', cuerpo: {} },
    { nombre: 'listar_push_suscripciones_baja', cuerpo: { p_partido_id: 1, p_user_id: '00000000-0000-0000-0000-000000000001' } },
    { nombre: 'borrar_push_endpoints', cuerpo: { p_endpoints: [] } },
    { nombre: 'tomar_avisos_comentarios_partido', cuerpo: { p_partido_id: 1, p_autor_id: '00000000-0000-0000-0000-000000000001' } },
  ];

  for (const [quien, token] of [['jugador', jugador], ['admin', admin]] as const) {
    const cabeceras = {
      apikey: key,
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    };
    for (const rpc of rpcs) {
      await test.step(`${quien} no ejecuta ${rpc.nombre}`, async () => {
        const respuesta = await request.post(`${url}/rest/v1/rpc/${rpc.nombre}`, {
          headers: cabeceras,
          data: rpc.cuerpo,
        });
        const cuerpo = await respuesta.json() as { code?: string };
        expect(respuesta.status(), `${rpc.nombre} rechaza al JWT ${quien}`).toBeGreaterThanOrEqual(400);
        expect(cuerpo.code, `${rpc.nombre} responde permiso denegado`).toBe('42501');
      });
    }

    await test.step(`${quien} no lee suscripciones de otra cuenta`, async () => {
      const lectura = await request.get(`${url}/rest/v1/push_subscriptions?select=endpoint,p256dh,auth,user_id`, {
        headers: cabeceras,
      });
      expect(lectura.ok(), 'La lectura de suscripciones propias responde').toBeTruthy();
      const filas = await lectura.json() as { user_id?: string }[];
      const sesion = await request.get(`${url}/auth/v1/user`, { headers: cabeceras });
      const usuario = await sesion.json() as { id?: string };
      expect(
        filas.every((fila) => fila.user_id === usuario.id),
        'Solo salen las suscripciones de la propia cuenta',
      ).toBeTruthy();
    });
  }
});

test('una cuenta sin ficha no lee el nivel de otra ficha', async ({ request }) => {
  const { url, key } = credencialesAnon();
  test.skip(!url || !key, 'Faltan NEXT_PUBLIC_SUPABASE_URL o NEXT_PUBLIC_SUPABASE_ANON_KEY');
  const email = process.env.TEST_PLAYER_NUEVO_EMAIL || 'jugador-nuevo@futbolegas.com';
  const password = process.env.TEST_PLAYER_NUEVO_PASSWORD || 'password123';

  const sesion = await request.post(`${url}/auth/v1/token?grant_type=password`, {
    headers: { apikey: key, 'Content-Type': 'application/json' },
    data: { email, password },
  });
  expect(sesion.ok(), 'La cuenta sin ficha inicia sesión').toBeTruthy();
  const cuerpoSesion = await sesion.json() as { access_token?: string };
  expect(cuerpoSesion.access_token, 'La sesión trae access_token').toBeTruthy();

  await test.step('comparte_grupo_con no afirma el grupo y el nivel no sale', async () => {
    const cabeceras = {
      apikey: key,
      Authorization: `Bearer ${cuerpoSesion.access_token}`,
      'Content-Type': 'application/json',
    };
    const comparte = await request.post(`${url}/rest/v1/rpc/comparte_grupo_con`, {
      headers: cabeceras,
      data: { p_jugador_id: 1 },
    });
    expect(comparte.ok(), 'comparte_grupo_con responde con sesión').toBeTruthy();
    expect(await comparte.json(), 'Sin ficha no hay grupo compartido').not.toBe(true);

    const nivel = await request.post(`${url}/rest/v1/rpc/nivel_ficha_jugador`, {
      headers: cabeceras,
      data: { p_id: 1 },
    });
    expect(nivel.ok(), 'nivel_ficha_jugador responde con sesión').toBeTruthy();
    expect(await nivel.json(), 'Sin ficha el nivel de otra ficha no se devuelve').toBeNull();
  });
});
