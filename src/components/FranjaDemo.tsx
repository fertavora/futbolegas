'use client';

import { useSesionCuenta } from '@/components/SesionCuenta';
import {
  esCuentaDemo,
  modoDemoActivo,
  registroCerradoEnInicio,
  TEXTO_FRANJA_CUENTAS_PRONTO,
  urlAppReal,
} from '@/lib/demo';

export default function FranjaDemo() {
  const { listo, session } = useSesionCuenta();
  const modoDemo = modoDemoActivo();
  const cerradoEnInicio = registroCerradoEnInicio();
  if (!modoDemo && (!listo || !esCuentaDemo(session?.user?.email))) return null;

  return (
    <div
      data-testid="franjaDemo"
      className="w-full border-b border-amber-300 bg-amber-50 px-3 py-2 text-amber-950"
    >
      <div className="mx-auto flex max-w-md flex-col gap-2 sm:flex-row sm:items-center sm:justify-between lg:max-w-none">
        <p data-testid="franjaDemoTexto" className="text-sm font-medium">
          {cerradoEnInicio
            ? TEXTO_FRANJA_CUENTAS_PRONTO
            : modoDemo
              ? 'Modo demo · Los datos se reinician cada 24 h'
              : 'Estás viendo una demo. Los datos son de ejemplo.'}
        </p>
        {cerradoEnInicio ? null : (
          <a
            href={modoDemo ? urlAppReal() : '/demo/salir'}
            data-testid="botonCrearMiGrupo"
            className="inline-flex min-h-10 items-center justify-center rounded-lg bg-primary px-3 text-sm font-medium text-primary-foreground"
          >
            {modoDemo ? 'Crear mi grupo real' : 'Crear mi grupo'}
          </a>
        )}
      </div>
    </div>
  );
}
