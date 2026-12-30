import { redirect } from 'next/navigation';
import { modoDemoActivo } from '@/lib/demo';
import { QUERY_REGISTRO_CERRADO, registroCerradoVisible } from '@/lib/registroCerrado';
import { AvisoRegistroCerrado } from '@/components/AvisoRegistroCerrado';

export default async function Registro({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; cerrado?: string }>;
}) {
  if (modoDemoActivo()) {
    redirect('/acceso-jugadores');
  }
  const params = await searchParams;
  const next = typeof params.next === 'string' ? params.next : null;
  if (!registroCerradoVisible(params[QUERY_REGISTRO_CERRADO])) {
    redirect(next ? `/acceso-jugadores?next=${encodeURIComponent(next)}` : '/acceso-jugadores');
  }
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-4 overflow-y-auto p-4" data-testid="paginaRegistro">
      <AvisoRegistroCerrado next={next} />
    </main>
  );
}
