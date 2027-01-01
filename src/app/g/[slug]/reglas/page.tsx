import { redirect } from 'next/navigation';
import { hrefGrupo, slugGrupoValido } from '@/lib/grupo';

export default async function ReglasGrupo({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  if (!slugGrupoValido(slug)) redirect('/mis-grupos');
  redirect(`${hrefGrupo(slug, '/clasificacion')}?como-se-puntua=1`);
}
