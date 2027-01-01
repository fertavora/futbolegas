'use client';

import Link from 'next/link';
import { useHrefGrupo } from '@/hooks/useHrefGrupo';

export default function VolverAdministracion() {
  const href = useHrefGrupo();
  return (
    <Link
      href={href('/administracion')}
      data-testid="volverAdministracion"
      className="inline-flex min-h-11 items-center text-sm font-medium text-primary"
    >
      ← Administración
    </Link>
  );
}
