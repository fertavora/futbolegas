'use client';

import Link from 'next/link';
import { ChevronRight } from 'lucide-react';
import type { ReactNode } from 'react';

export default function FilaAdministracion({
  href,
  titulo,
  resumen,
  testId,
  extra,
}: {
  href: string;
  titulo: string;
  resumen: ReactNode;
  testId: string;
  extra?: ReactNode;
}) {
  return (
    <Link
      href={href}
      data-testid={testId}
      className="flex min-h-14 items-center gap-3 px-4 py-3 hover:bg-accent/60"
    >
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium text-foreground">{titulo}</p>
        <div data-testid={`${testId}-resumen`} className="mt-0.5 text-xs text-muted-foreground">
          {resumen}
        </div>
      </div>
      {extra}
      <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
    </Link>
  );
}
