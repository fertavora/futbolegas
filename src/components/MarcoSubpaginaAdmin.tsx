'use client';

import type { ReactNode } from 'react';
import VolverAdministracion from '@/components/VolverAdministracion';
import { Button } from '@/components/ui/button';

export default function MarcoSubpaginaAdmin({
  titulo,
  tituloTestId,
  paginaTestId,
  error,
  children,
  guardar,
}: {
  titulo: string;
  tituloTestId: string;
  paginaTestId: string;
  error?: string | null;
  children: ReactNode;
  guardar?: {
    testId: string;
    disabled?: boolean;
    onClick?: () => void;
    form?: string;
    texto?: string;
  };
}) {
  return (
    <main
      data-testid={paginaTestId}
      className="mx-auto flex w-full max-w-md flex-1 flex-col gap-4 p-4 pb-28 lg:max-w-xl lg:pb-8"
    >
      <VolverAdministracion />
      <h1 data-testid={tituloTestId} className="font-poppins text-lg font-semibold text-foreground">
        {titulo}
      </h1>
      {error ? <p data-testid="configuracionError" className="text-sm text-destructive">{error}</p> : null}
      <div className="flex flex-1 flex-col gap-4">{children}</div>
      {guardar ? (
        <div className="sticky bottom-16 z-10 -mx-4 border-t border-border bg-background/95 p-4 backdrop-blur-sm lg:bottom-0">
          <Button
            type={guardar.form ? 'submit' : 'button'}
            form={guardar.form}
            className="w-full"
            data-testid={guardar.testId}
            disabled={guardar.disabled}
            onClick={guardar.onClick}
          >
            {guardar.texto ?? 'Guardar'}
          </Button>
        </div>
      ) : null}
    </main>
  );
}
