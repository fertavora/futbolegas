import { redirect } from 'next/navigation';
import { tokenInvitacionValido } from '@/lib/invitacion';

export const dynamic = 'force-dynamic';

export default async function Invitacion({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  if (!tokenInvitacionValido(token)) {
    redirect('/unirme/invalido');
  }
  redirect(`/unirme/${token}`);
}
