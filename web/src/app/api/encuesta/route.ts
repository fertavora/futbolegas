import { NextResponse } from 'next/server';
import { hashIp, ipDePeticion } from '@/lib/ipHash';
import { clienteSupabaseAnon, tokenRpcEncuesta } from '@/lib/supabase';
import { validarPayload } from '@/lib/encuesta';
import { verificarTurnstile } from '@/lib/turnstile';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  let cuerpo: unknown;
  try {
    cuerpo = await request.json();
  } catch {
    return NextResponse.json({ error: 'No se pudo leer el envío' }, { status: 400 });
  }

  const validado = validarPayload(cuerpo);
  if (!validado.ok) {
    return NextResponse.json({ error: validado.error }, { status: 400 });
  }

  const ip = ipDePeticion(request.headers);
  const token = cuerpo && typeof cuerpo === 'object' ? (cuerpo as { turnstileToken?: unknown }).turnstileToken : undefined;
  const captchaOk = await verificarTurnstile(token, ip);
  if (!captchaOk) {
    return NextResponse.json({ error: 'No se pudo verificar el captcha' }, { status: 400 });
  }

  const supabase = clienteSupabaseAnon();
  const ipHash = hashIp(ip);
  const rpcToken = tokenRpcEncuesta();
  if (!supabase || !ipHash || !rpcToken) {
    return NextResponse.json({ error: 'La encuesta no está configurada' }, { status: 503 });
  }

  const data = validado.data;
  const rpc = await supabase.rpc('enviar_encuesta_respuesta', {
    p_frecuencia: data.frecuencia,
    p_rol: data.rol,
    p_tamano: data.tamano,
    p_organizacion: data.organizacion,
    p_organizacion_otra: data.organizacionOtra,
    p_util: data.util,
    p_precio_barato: data.precioBarato,
    p_precio_caro: data.precioCaro,
    p_precio_demasiado_caro: data.precioDemasiadoCaro,
    p_crearia_grupo: data.creariaGrupo,
    p_crearia_grupo_porque: data.creariaGrupoPorque,
    p_organizador_pagaria: data.organizadorPagaria,
    p_organizador_pagaria_porque: data.organizadorPagariaPorque,
    p_mejoras: data.mejoras,
    p_email: data.email,
    p_consentimiento: data.consentimiento,
    p_ip_hash: ipHash,
    p_token: rpcToken,
  });

  if (rpc.error) {
    const mensaje = rpc.error.message || '';
    if (mensaje.includes('limite de envios')) {
      return NextResponse.json({
        error: 'Desde esta conexión ya se ha respondido varias veces hoy. Si compartís wifi, prueba con los datos del móvil',
      }, { status: 429 });
    }
    console.error('encuesta rpc', rpc.error.message);
    return NextResponse.json({ error: 'No se pudo guardar la respuesta' }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}

export async function GET(request: Request) {
  const supabase = clienteSupabaseAnon();
  if (!supabase) {
    return NextResponse.json({ error: 'La encuesta no está configurada' }, { status: 503 });
  }
  const ipHash = hashIp(ipDePeticion(request.headers));
  const rpcToken = tokenRpcEncuesta();
  if (!ipHash || !rpcToken) {
    return NextResponse.json({ error: 'La encuesta no está configurada' }, { status: 503 });
  }
  const rpc = await supabase.rpc('encuesta_limite_alcanzado', {
    p_ip_hash: ipHash,
    p_token: rpcToken,
  });
  if (rpc.error) {
    console.error('encuesta limite', rpc.error.message);
    return NextResponse.json({ error: 'No se pudo comprobar el límite' }, { status: 500 });
  }
  return NextResponse.json({ bloqueado: rpc.data === true });
}
