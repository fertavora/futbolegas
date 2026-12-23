import { urlInicioApp } from '@/lib/urls';

export function Acciones({ compacta = false }: { compacta?: boolean }) {
  const inicio = urlInicioApp();
  const sufijo = compacta ? 'Cabecera' : '';
  const claseBase = compacta
    ? 'inline-flex min-h-10 items-center justify-center rounded-lg px-3 text-sm font-medium'
    : 'inline-flex min-h-12 items-center justify-center rounded-lg px-4 text-sm font-medium';

  return (
    <div className={`flex ${compacta ? 'gap-2' : 'w-full flex-col gap-3 sm:flex-row'}`}>
      <a
        href="/demo"
        data-testid={`botonVerDemo${sufijo}`}
        className={`${claseBase} border border-border bg-card text-foreground`}
      >
        Ver la demo
      </a>
      <a
        href={inicio}
        data-testid={`botonEmpezar${sufijo}`}
        className={`${claseBase} bg-primary text-primary-foreground`}
      >
        Empezar
      </a>
    </div>
  );
}
