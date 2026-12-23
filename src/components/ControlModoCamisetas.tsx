'use client';

export function ControlModoCamisetas({
  modo,
  onChange,
}: {
  modo: 'con' | 'sin';
  onChange: (modo: 'con' | 'sin') => void;
}) {
  return (
    <div
      role="tablist"
      aria-label="Colores de las camisetas"
      data-testid="controlModoCamisetas"
      className="grid grid-cols-2 rounded-lg bg-muted p-1"
    >
      <button
        type="button"
        role="tab"
        aria-selected={modo === 'con'}
        data-testid="modoCamisetasConColores"
        className={`rounded-md px-3 py-1.5 text-sm font-medium ${modo === 'con' ? 'bg-background text-foreground shadow' : 'text-muted-foreground'}`}
        onClick={() => onChange('con')}
      >
        Con colores
      </button>
      <button
        type="button"
        role="tab"
        aria-selected={modo === 'sin'}
        data-testid="modoCamisetasSinColores"
        className={`rounded-md px-3 py-1.5 text-sm font-medium ${modo === 'sin' ? 'bg-background text-foreground shadow' : 'text-muted-foreground'}`}
        onClick={() => onChange('sin')}
      >
        Sin colores
      </button>
    </div>
  );
}
