'use client';

import { useEffect, useRef } from 'react';
import { Button } from '@/components/ui/button';

type ConfirmacionCerrarSesionProps = {
  pendiente: boolean;
  onCancelar: () => void;
  onConfirmar: () => void;
};

export default function ConfirmacionCerrarSesion({
  pendiente,
  onCancelar,
  onConfirmar,
}: ConfirmacionCerrarSesionProps) {
  const cancelarRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    cancelarRef.current?.focus();
  }, []);

  return (
    <div
      data-testid="confirmacionCerrarSesion"
      role="group"
      aria-label="¿Cerrar sesión?"
      className="flex flex-col gap-3 px-4 py-3"
    >
      <p className="text-sm font-medium text-foreground">¿Cerrar sesión?</p>
      <div className="flex gap-2">
        <Button
          ref={cancelarRef}
          type="button"
          variant="outline"
          data-testid="buttonCancelarCerrarSesion"
          className="min-h-[48px] flex-1"
          disabled={pendiente}
          onClick={onCancelar}
        >
          Cancelar
        </Button>
        <Button
          type="button"
          variant="destructive"
          data-testid="buttonConfirmarCerrarSesion"
          className="min-h-[48px] flex-1"
          disabled={pendiente}
          onClick={onConfirmar}
        >
          Cerrar sesión
        </Button>
      </div>
    </div>
  );
}
