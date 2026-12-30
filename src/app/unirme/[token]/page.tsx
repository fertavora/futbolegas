import { createClient } from '@/lib/supabaseAuthServer';
import { tokenInvitacionValido } from '@/lib/invitacion';
import { accesoPruebaHabilitado } from '@/lib/accesoPrueba';
import { QUERY_REGISTRO_CERRADO, registroCerradoVisible } from '@/lib/registroCerrado';
import { UnirmeClient, type VistaUnirme } from './UnirmeClient';

export const dynamic = 'force-dynamic';

export default async function Unirme({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>;
  searchParams: Promise<{ cerrado?: string }>;
}) {
  const { token } = await params;
  const consulta = await searchParams;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();

  let vista: VistaUnirme = { estado: 'invalida' };

  if (tokenInvitacionValido(token)) {
    const { data } = await supabase.rpc('vista_unirme', { p_token: token });
    if (data && typeof data === 'object') {
      vista = data as VistaUnirme;
    }
  }

  let tieneFicha = false;
  let yaMiembro = false;
  if (user) {
    const ficha = await supabase.from('jugadores').select('id').eq('user_id', user.id).maybeSingle();
    tieneFicha = Boolean(ficha.data?.id);
    if (tieneFicha && vista.estado === 'valida' && typeof vista.grupo_id === 'number' && ficha.data?.id) {
      const miembro = await supabase
        .from('grupo_miembros')
        .select('jugador_id')
        .eq('grupo_id', vista.grupo_id)
        .eq('jugador_id', ficha.data.id)
        .eq('activo', true)
        .maybeSingle();
      yaMiembro = Boolean(miembro.data);
    }
  }

  return (
    <UnirmeClient
      token={token}
      vista={vista}
      sesion={Boolean(user)}
      tieneFicha={tieneFicha}
      yaMiembro={yaMiembro}
      accesoPrueba={accesoPruebaHabilitado()}
      registroCerrado={registroCerradoVisible(consulta[QUERY_REGISTRO_CERRADO])}
    />
  );
}
