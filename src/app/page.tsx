import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabaseAuthServer';
import { COOKIE_GRUPO_ACTIVO, destinoInicio } from '@/lib/grupo';
import { listarGruposDeUsuario, usuarioEsSuperAdminDb } from '@/lib/grupoServidor';

export default async function Inicio() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect('/acceso-jugadores');

  const superadmin = await usuarioEsSuperAdminDb(supabase, user);
  const grupos = await listarGruposDeUsuario(supabase, user.id, superadmin);
  const jar = await cookies();
  redirect(destinoInicio({ grupos, ultimoSlug: jar.get(COOKIE_GRUPO_ACTIVO)?.value ?? null }));
}
