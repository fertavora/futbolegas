import { createClient } from '@/lib/supabaseAuthServer';
import { tokenInvitacionValido } from '@/lib/invitacion';
import { UnirmeClient } from './UnirmeClient';

export const dynamic = 'force-dynamic';

export default async function Unirme({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();

  let vista: {
    estado: string;
    nombre?: string;
    escudo_url?: string | null;
    dia_semana?: string | null;
    hora_habitual?: string | null;
  } = { estado: 'invalida' };

  if (tokenInvitacionValido(token)) {
    const { data } = await supabase.rpc('vista_unirme', { p_token: token });
    if (data && typeof data === 'object') {
      vista = data as typeof vista;
    }
  }

  let tieneFicha = false;
  if (user) {
    const ficha = await supabase.from('jugadores').select('id').eq('user_id', user.id).maybeSingle();
    tieneFicha = Boolean(ficha.data?.id);
  }

  return (
    <UnirmeClient
      token={token}
      vista={vista}
      sesion={Boolean(user)}
      tieneFicha={tieneFicha}
    />
  );
}
