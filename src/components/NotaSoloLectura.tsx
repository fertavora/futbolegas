import type { ReactNode } from 'react';
import { Lock } from 'lucide-react';

export function NotaSoloLectura({
  children,
  testId = 'notaSoloLectura',
}: {
  children: ReactNode;
  testId?: string;
}) {
  return (
    <p
      data-testid={testId}
      className="flex items-start gap-1.5 text-xs text-muted-foreground"
    >
      <Lock aria-hidden="true" className="mt-0.5 size-3.5 shrink-0" />
      <span>{children}</span>
    </p>
  );
}
