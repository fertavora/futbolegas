'use client';

import type { SupabaseClient } from '@supabase/supabase-js';
import { rutaInterna } from '@/lib/destinoLogin';
import { tokenInvitacionValido } from '@/lib/invitacion';

export async function continuarConGoogle(
  supabase: SupabaseClient,
  opciones: { token?: string | null; prompt?: 'select_account'; next?: string | null },
): Promise<string | null> {
  if (opciones.token) {
    if (!tokenInvitacionValido(opciones.token)) return 'El enlace de invitación no es válido';
    const respuesta = await fetch('/api/auth/invitacion', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: opciones.token }),
    });
    if (!respuesta.ok) return 'No se pudo preparar el acceso';
  }

  const destino = new URL('/auth/callback', window.location.origin);
  const next = rutaInterna(opciones.next);
  if (next) destino.searchParams.set('next', next);

  const { error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: {
      redirectTo: destino.toString(),
      queryParams: opciones.prompt ? { prompt: opciones.prompt } : undefined,
    },
  });
  return error ? 'No se pudo abrir Google' : null;
}
