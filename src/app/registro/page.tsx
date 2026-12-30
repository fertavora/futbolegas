import { redirect } from 'next/navigation';
import { modoDemoActivo } from '@/lib/demo';
import { QUERY_REGISTRO_CERRADO, registroCerradoVisible } from '@/lib/registroCerrado';
import { RegistroClient } from './RegistroClient';

export default async function Registro({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; cerrado?: string }>;
}) {
  if (modoDemoActivo()) {
    redirect('/acceso-jugadores');
  }
  const params = await searchParams;
  return (
    <RegistroClient
      cerradoInicial={registroCerradoVisible(params[QUERY_REGISTRO_CERRADO])}
      nextInicial={typeof params.next === 'string' ? params.next : null}
    />
  );
}
