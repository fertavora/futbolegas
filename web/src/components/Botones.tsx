import { urlApp, urlDemoApp } from '@/lib/urls';

const BASE =
  'inline-flex h-12 items-center justify-center rounded-[12px] px-5 text-sm font-medium transition-colors';

export function BotonCrearGrupo({
  testId,
  className = '',
}: {
  testId: string;
  className?: string;
}) {
  return (
    <a
      href={urlApp()}
      data-testid={testId}
      className={`${BASE} bg-dorado text-verde-oscuro hover:bg-[#f0d36a] ${className}`}
    >
      Crear mi grupo
    </a>
  );
}

export function BotonVerDemo({
  testId,
  tono = 'oscuro',
  className = '',
}: {
  testId: string;
  tono?: 'oscuro' | 'claro';
  className?: string;
}) {
  const estilo =
    tono === 'oscuro'
      ? 'border border-white/40 text-white hover:bg-white/10'
      : 'border border-verde-oscuro/20 bg-white text-tinta hover:bg-fondo';

  return (
    <a href={urlDemoApp()} data-testid={testId} className={`${BASE} ${estilo} ${className}`}>
      Ver la demo
    </a>
  );
}
