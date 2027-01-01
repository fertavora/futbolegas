import 'server-only';
import { after } from 'next/server';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { getSupabaseServerUrl } from '@/lib/supabaseServerUrl';
import { detalleSeguro, pushError, pushInfo } from '@/lib/pushLog';
import { entregarNotificaciones, type ApiWebPush } from '@/lib/entregaPush';
import { mensajeAvisoComentarios } from '@/lib/avisoComentarios';
import {
  filasPush,
  mensajeNotificacionPrueba,
  suscripcionesDestino,
  type EventoPush,
  type MensajePush,
} from '@/lib/pushMensajes';
import { slugGrupoValido, urlAvisoGrupo } from '@/lib/grupo';

type ClientePush = Pick<SupabaseClient, 'rpc' | 'from'>;

function valorEnv(nombre: string): string | undefined {
  const valor = process.env[nombre]?.trim();
  return valor ? valor : undefined;
}

function estadoVapid(): string {
  const publica = Boolean(valorEnv('VAPID_PUBLIC_KEY'));
  const privada = Boolean(valorEnv('VAPID_PRIVATE_KEY'));
  const subject = Boolean(valorEnv('VAPID_SUBJECT'));
  return `publica=${publica ? 'si' : 'no'} privada=${privada ? 'si' : 'no'} subject=${subject ? 'si' : 'no'}`;
}

function vapidCompleta(): { publicKey: string; privateKey: string; subject: string } | null {
  const publicKey = valorEnv('VAPID_PUBLIC_KEY');
  const privateKey = valorEnv('VAPID_PRIVATE_KEY');
  const subject = valorEnv('VAPID_SUBJECT');
  if (!publicKey || !privateKey || !subject) return null;
  return { publicKey, privateKey, subject };
}

function clienteConToken(accessToken: string): ClientePush {
  return createClient(getSupabaseServerUrl(), process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    accessToken: async () => accessToken,
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}

function etiquetaEvento(evento: EventoPush, partidoId?: number): string {
  return `evento=${evento.tipo} partido=${partidoId ?? '-'}`;
}

function esApiWebPush(valor: Partial<ApiWebPush> | undefined): valor is ApiWebPush {
  return !!valor
    && typeof valor.sendNotification === 'function'
    && typeof valor.setVapidDetails === 'function';
}

async function cargarWebPush(): Promise<ApiWebPush> {
  // web-push@4 es ESM y no tiene exportación por defecto. El bundler de Next
  // deja esa forma en undefined y crear un partido no envía nada.
  const modulo = await import('web-push') as unknown as Partial<ApiWebPush> & { default?: Partial<ApiWebPush> };
  const api = esApiWebPush(modulo) ? modulo : modulo.default;
  if (!esApiWebPush(api)) {
    throw new Error('web-push no exporta sendNotification');
  }
  return api;
}

async function entregar(
  suscripciones: Parameters<typeof entregarNotificaciones>[2],
  mensaje: MensajePush,
  borrar: (endpoints: string[]) => Promise<void>,
) {
  const config = vapidCompleta();
  if (!config) {
    pushInfo(`envío omitido: falta VAPID (${estadoVapid()})`);
    return { enviados: 0, fallos: 0 };
  }
  let api;
  try {
    api = await cargarWebPush();
  } catch (error) {
    pushError(`web-push no se pudo cargar (${detalleSeguro(error)})`);
    return { enviados: 0, fallos: suscripciones.length };
  }
  try {
    return await entregarNotificaciones(
      api,
      config,
      suscripciones,
      mensaje,
      borrar,
      { info: pushInfo, error: pushError },
    );
  } catch (error) {
    pushError(`no se pudieron borrar suscripciones caducadas (${detalleSeguro(error)})`);
    return { enviados: 0, fallos: suscripciones.length };
  }
}

// La sesión se lee antes de after(): dentro del callback Next no garantiza
// cookies(), y un refresh del token no puede escribirlas. Sin el JWT de admin
// la RPC no ve suscripciones y el envío queda en cero destinatarios.
export async function programarPush(
  session: SupabaseClient,
  trabajo: (cliente: ClientePush) => Promise<void>,
): Promise<void> {
  try {
    const { data, error } = await session.auth.getSession();
    if (error || !data.session?.access_token) {
      pushError(`no se encola el envío: sesión de admin ausente (${error ? detalleSeguro(error) : 'sin access token'})`);
      return;
    }
    const accessToken = data.session.access_token;
    pushInfo('envío encolado en after()');
    after(() => {
      pushInfo('after() empieza el envío');
      const cliente = clienteConToken(accessToken);
      return trabajo(cliente).catch((error) => {
        pushError(`after() falló (${detalleSeguro(error)})`);
      });
    });
  } catch (error) {
    pushError(`no se pudo encolar el envío (${detalleSeguro(error)})`);
  }
}

export type FuentePush = 'general' | 'baja';

function slugDeRelacion(valor: unknown): string | null {
  const fila = Array.isArray(valor) ? valor[0] : valor;
  if (!fila || typeof fila !== 'object') return null;
  const slug = (fila as { slug?: unknown }).slug;
  return slugGrupoValido(slug) ? slug : null;
}

async function slugDelAviso(
  client: ClientePush,
  partidoId: number | undefined,
  slugGrupo: string | null | undefined,
): Promise<string | null> {
  if (slugGrupoValido(slugGrupo)) return slugGrupo;
  if (!Number.isInteger(partidoId)) return null;
  const fila = await client
    .from('partidos')
    .select('grupos!partidos_grupo_id_fkey(slug)')
    .eq('id', partidoId)
    .maybeSingle();
  if (fila.error || !fila.data) return null;
  return slugDeRelacion((fila.data as { grupos?: unknown }).grupos);
}

export async function enviarPushDeEvento(
  client: ClientePush,
  mensaje: MensajePush | null,
  evento: EventoPush,
  partidoId?: number,
  fuente: FuentePush = 'general',
  slugGrupo?: string | null,
): Promise<void> {
  const etiqueta = etiquetaEvento(evento, partidoId);
  if (evento.tipo === 'alta') {
    pushInfo(`${etiqueta} no se envía (las altas no generan push)`);
    return;
  }
  if (!mensaje) {
    pushInfo(`${etiqueta} omitido: no se pudo preparar el mensaje`);
    return;
  }
  if (!vapidCompleta()) {
    pushInfo(`${etiqueta} omitido: falta VAPID (${estadoVapid()})`);
    return;
  }

  const lectura = fuente === 'baja'
    ? await client.rpc('listar_push_suscripciones_baja', { p_partido_id: partidoId })
    : await client.rpc('listar_push_suscripciones');
  const { data, error } = lectura;
  if (error) {
    pushError(`${etiqueta} no se pudieron leer destinatarios (${detalleSeguro(error)})`);
    return;
  }

  const filas = filasPush(data);
  const elegidas = suscripcionesDestino(evento, filas);
  const conJugador = filas.filter((fila) => fila.jugadorId !== null).length;
  const audiencia = evento.tipo === 'cambio_hora'
    || evento.tipo === 'partido_creado'
    || evento.tipo === 'resultado_guardado'
    ? 'jugadores-suscritos'
    : evento.tipo === 'partido_cancelado'
      ? 'apuntados'
      : evento.tipo === 'equipos_armados'
        ? 'titulares'
        : evento.tipo === 'baja'
          ? 'registrados-y-admins'
          : evento.tipo === 'admin_concedido' || evento.tipo === 'titular_a_confirmar'
            ? 'jugador'
            : 'ninguna';
  pushInfo(`${etiqueta} filas=${filas.length} conJugador=${conJugador} destinatarios=${elegidas.length} audiencia=${audiencia}`);
  if (elegidas.length === 0) {
    const motivo = filas.length === 0
      ? 'no hay suscripciones'
      : conJugador === 0
        ? 'ninguna suscripción es de un jugador'
        : 'ningún destinatario entra en el filtro';
    pushInfo(`${etiqueta} sin envío: ${motivo}`);
  }
  if (Array.isArray(data) && filas.length < data.length) {
    pushInfo(`${etiqueta} filas descartadas=${data.length - filas.length} (respuesta incompleta de la RPC)`);
  }
  const slug = await slugDelAviso(client, partidoId, slugGrupo);
  const mensajeGrupo = slug ? { ...mensaje, url: urlAvisoGrupo(slug, mensaje.url) } : mensaje;
  await entregar(elegidas, mensajeGrupo, async (endpoints) => {
    const { error: borrado } = await client.rpc('borrar_push_endpoints', { p_endpoints: endpoints });
    if (borrado) {
      pushError(`borrar caducadas falló (${detalleSeguro(borrado)})`);
      throw new Error('borrar');
    }
  });
}

type FilaAvisoComentario = {
  endpoint?: unknown;
  p256dh?: unknown;
  auth?: unknown;
  jugador_id?: unknown;
  user_id?: unknown;
  es_admin?: unknown;
  cantidad?: unknown;
  fecha?: unknown;
};

export async function enviarPushComentariosPartido(
  client: ClientePush,
  partidoId: number,
  slugGrupo?: string | null,
): Promise<void> {
  const etiqueta = `evento=comentarios partido=${partidoId}`;
  if (!Number.isInteger(partidoId)) return;
  if (!vapidCompleta()) {
    pushInfo(`${etiqueta} omitido: falta VAPID (${estadoVapid()})`);
    return;
  }

  const lectura = await client.rpc('tomar_avisos_comentarios_partido', { p_partido_id: partidoId });
  if (lectura.error) {
    pushError(`${etiqueta} no se pudieron reclamar avisos (${detalleSeguro(lectura.error)})`);
    return;
  }

  const filas = Array.isArray(lectura.data) ? lectura.data as FilaAvisoComentario[] : [];
  if (filas.length === 0) {
    pushInfo(`${etiqueta} sin destinatarios`);
    return;
  }

  const porUsuario = new Map<string, { cantidad: number; fecha: string; subs: ReturnType<typeof filasPush> }>();
  for (const fila of filas) {
    const userId = typeof fila.user_id === 'string' ? fila.user_id : '';
    const cantidad = typeof fila.cantidad === 'number' ? fila.cantidad : Number(fila.cantidad);
    const fecha = typeof fila.fecha === 'string' ? fila.fecha : '';
    if (!userId || !Number.isInteger(cantidad) || cantidad < 1 || !fecha) continue;
    const actuales = porUsuario.get(userId) ?? { cantidad, fecha, subs: [] };
    actuales.subs.push(...filasPush([fila]));
    porUsuario.set(userId, actuales);
  }

  const slug = await slugDelAviso(client, partidoId, slugGrupo);
  for (const grupo of porUsuario.values()) {
    const mensaje = mensajeAvisoComentarios(grupo.cantidad, grupo.fecha, partidoId);
    if (!mensaje || grupo.subs.length === 0) continue;
    const mensajeGrupo = slug ? { ...mensaje, url: urlAvisoGrupo(slug, mensaje.url) } : mensaje;
    await entregar(grupo.subs, mensajeGrupo, async (endpoints) => {
      const { error: borrado } = await client.rpc('borrar_push_endpoints_comentarios', {
        p_partido_id: partidoId,
        p_endpoints: endpoints,
      });
      if (borrado) {
        pushError(`borrar caducadas de comentarios falló (${detalleSeguro(borrado)})`);
        throw new Error('borrar');
      }
    });
  }
}

export async function enviarNotificacionDePrueba(client: SupabaseClient, userId: string): Promise<
  { ok: true; enviados: number } | { ok: false; status: number; error: string }
> {
  const { data, error } = await client
    .from('push_subscriptions')
    .select('endpoint, p256dh, auth, jugador_id, user_id, es_admin')
    .eq('user_id', userId)
    .limit(20);
  if (error) {
    pushError(`prueba no leyó suscripciones (${detalleSeguro(error)})`);
    return { ok: false, status: 500, error: 'No se ha podido enviar la prueba' };
  }

  const propias = filasPush(data);
  pushInfo(`prueba filas=${propias.length}`);
  if (propias.length === 0) {
    return { ok: false, status: 404, error: 'No hay una suscripción activa en esta cuenta' };
  }

  if (!vapidCompleta()) {
    pushInfo(`prueba omitida: falta VAPID (${estadoVapid()})`);
    return { ok: false, status: 503, error: 'Las notificaciones no están disponibles en este momento' };
  }

  const resultado = await entregar(propias, mensajeNotificacionPrueba(), async (endpoints) => {
    for (const endpoint of endpoints) {
      const { error: borrado } = await client.from('push_subscriptions').delete().eq('endpoint', endpoint);
      if (borrado) pushError(`prueba no borró una suscripción caducada (${detalleSeguro(borrado)})`);
    }
  });
  if (resultado.enviados === 0) {
    pushError('prueba sin entregas');
    return { ok: false, status: 502, error: 'No se ha podido enviar la prueba' };
  }
  pushInfo(`prueba enviados=${resultado.enviados} fallos=${resultado.fallos}`);
  return { ok: true, enviados: resultado.enviados };
}
