import { redirect } from 'next/navigation';
import { cookies } from 'next/headers';
import { createClient } from '@/lib/supabaseAuthServer';
import { COOKIE_GRUPO_ACTIVO, destinoInicio, hrefGrupo } from '@/lib/grupo';
import { listarGruposDeUsuario, usuarioEsSuperAdminDb } from '@/lib/grupoServidor';

export default async function Reglas() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect('/acceso-jugadores');

  const superadmin = await usuarioEsSuperAdminDb(supabase, user);
  const grupos = await listarGruposDeUsuario(supabase, user.id, superadmin);
  const jar = await cookies();
  const destino = destinoInicio({
    grupos: grupos.filter((grupo) => !grupo.archivado_at),
    ultimoSlug: jar.get(COOKIE_GRUPO_ACTIVO)?.value ?? null,
  });
  if (destino === '/mis-grupos') redirect('/mis-grupos');
  const slug = destino.replace(/^\/g\//, '');
  redirect(`${hrefGrupo(slug, '/clasificacion')}?como-se-puntua=1`);
}
