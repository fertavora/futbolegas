import { redirect } from 'next/navigation';
import { modoDemoActivo } from '@/lib/demo';
import { RegistroClient } from './RegistroClient';

export default function Registro() {
  if (modoDemoActivo()) {
    redirect('/acceso-jugadores');
  }
  return <RegistroClient />;
}
