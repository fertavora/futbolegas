'use client';

import { useEffect, useState } from 'react';
import { useTheme } from 'next-themes';
import { Monitor, Moon, Sun, SunMoon } from 'lucide-react';
import { cn } from '@/lib/utils';

const OPCIONES = [
  { id: 'light', label: 'Tema claro', icon: Sun },
  { id: 'dark', label: 'Tema oscuro', icon: Moon },
  { id: 'system', label: 'Tema del sistema', icon: Monitor },
] as const;

export default function SelectorTema({ className }: { className?: string }) {
  const { theme, setTheme } = useTheme();
  const [montado, setMontado] = useState(false);

  useEffect(() => setMontado(true), []);

  return (
    <div
      role="group"
      aria-label="Tema"
      data-testid="selectorTema"
      className={cn('flex min-h-[48px] w-full items-center gap-3 px-4', className)}
    >
      <SunMoon className="size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
      <span className="text-sm font-medium text-foreground">Tema</span>
      <div className="ml-auto flex items-center">
        {OPCIONES.map((opcion) => {
          const activo = montado && theme === opcion.id;
          const Icono = opcion.icon;
          return (
            <button
              key={opcion.id}
              type="button"
              aria-label={opcion.label}
              aria-pressed={activo}
              onClick={() => setTheme(opcion.id)}
              className={cn(
                'inline-flex size-11 shrink-0 items-center justify-center rounded-md text-muted-foreground',
                activo && 'bg-accent text-accent-foreground',
              )}
            >
              <Icono className="size-4" aria-hidden="true" />
            </button>
          );
        })}
      </div>
    </div>
  );
}
