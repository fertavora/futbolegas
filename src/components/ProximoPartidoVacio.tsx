import type { ReactNode } from 'react';

export default function ProximoPartidoVacio({ accion }: { accion?: ReactNode }) {
  return (
    <div
      data-testid="proximoPartidoVacio"
      className="rounded-xl border border-dashed border-border bg-muted/40 px-4 py-3 text-left"
    >
      <p data-testid="proximoPartidoKicker" className="text-xs font-medium text-muted-foreground">
        Próximo partido
      </p>
      <p data-testid="proximoPartidoVacioTexto" className="mt-1 text-sm font-medium text-foreground">
        Todavía no hay partido programado
      </p>
      {accion}
    </div>
  );
}
