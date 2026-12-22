import { accesoPruebaHabilitado } from '@/lib/accesoPrueba';
import { leerEstadoInvitacion } from '@/lib/invitacion';
import { createClient } from '@/lib/supabaseAuthServer';
import { InvitacionClient } from './InvitacionClient';

export const dynamic = 'force-dynamic';

export default async function Invitacion({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();

  let vinculada: { nombre: string } | null = null;
  if (user) {
    const ficha = await supabase
      .from('jugadores')
      .select('nombre')
      .eq('user_id', user.id)
      .maybeSingle();
    if (typeof ficha.data?.nombre === 'string' && ficha.data.nombre.trim()) {
      vinculada = { nombre: ficha.data.nombre };
    }
  }

  let estado = leerEstadoInvitacion(null);
  if (!vinculada) {
    const { data } = await supabase.rpc('estado_invitacion', { p_token: token });
    estado = leerEstadoInvitacion(data);
  }

  return (
    <InvitacionClient
      token={token}
      estado={estado}
      vinculada={vinculada}
      accesoPrueba={accesoPruebaHabilitado()}
    />
  );
}
