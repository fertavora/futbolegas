import { accesoPruebaHabilitado } from '@/lib/accesoPrueba';
import { registroCerrado } from '@/lib/registroCerrado';
import { AccesoJugadoresClient } from './AccesoJugadoresClient';

export const dynamic = 'force-dynamic';

export default async function AccesoJugadores({
  searchParams,
}: {
  searchParams: Promise<{ estado?: string; email?: string }>;
}) {
  const params = await searchParams;
  return (
    <AccesoJugadoresClient
      accesoPrueba={accesoPruebaHabilitado()}
      estado={typeof params.estado === 'string' ? params.estado : null}
      email={typeof params.email === 'string' ? params.email : null}
      registroCerrado={registroCerrado()}
    />
  );
}
