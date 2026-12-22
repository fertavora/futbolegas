import { notFound, redirect } from 'next/navigation';
import { createClient } from '@/lib/supabaseAuthServer';
import { slugGrupoValido } from '@/lib/grupo';
import { cargarGrupoPorSlug, rolEnGrupo, usuarioEsSuperAdminDb } from '@/lib/grupoServidor';

export default async function GrupoLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  if (!slugGrupoValido(slug)) notFound();

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect(`/acceso-jugadores?next=${encodeURIComponent(`/g/${slug}`)}`);

  const grupo = await cargarGrupoPorSlug(supabase, slug);
  if (!grupo) notFound();

  const superadmin = await usuarioEsSuperAdminDb(supabase, user);
  const rol = await rolEnGrupo(supabase, user.id, grupo.id);
  if (!superadmin && !rol) redirect('/mis-grupos');

  return children;
}
