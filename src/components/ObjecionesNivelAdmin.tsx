'use client';

import dayjs from '@/lib/dayjsConfig';
import {
  etiquetaNivel,
  presentacionObjecionAdmin,
  textoBannerObjeciones,
  type Nivel,
} from '@/lib/objecionesNivel';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';

export type ObjecionAdmin = {
  id: number;
  motivo: string | null;
  nivel_actual: Nivel;
  nivel_sugerido: Nivel;
  nivel_jugador: Nivel | null;
  created_at: string;
  objetado: { id: number; nombre: string; avatar_image?: string | null };
  objetor: { id: number; nombre: string };
};

export function BannerObjeciones({
  cantidad,
  onRevisar,
}: {
  cantidad: number;
  onRevisar: () => void;
}) {
  const texto = textoBannerObjeciones(cantidad);
  if (!texto) return null;

  return (
    <div
      role="status"
      data-testid="banner-objeciones"
      className="flex items-center justify-between gap-3 rounded-xl border border-amber-300/80 bg-amber-50 px-3 py-3 text-sm text-amber-950 dark:border-amber-700/60 dark:bg-amber-950/40 dark:text-amber-50"
    >
      <p data-testid="banner-objeciones-texto">{texto}</p>
      <Button
        type="button"
        variant="outline"
        data-testid="banner-objeciones-revisar"
        className="min-h-[44px] shrink-0 border-amber-400/80 bg-card"
        onClick={onRevisar}
      >
        Revisar
      </Button>
    </div>
  );
}

export function ListaObjeciones({
  objeciones,
  resolviendoId,
  onAceptar,
  onRechazar,
}: {
  objeciones: ObjecionAdmin[];
  resolviendoId: number | null;
  onAceptar: (objecion: ObjecionAdmin) => void;
  onRechazar: (objecion: ObjecionAdmin) => void;
}) {
  if (objeciones.length === 0) return null;

  return (
    <section
      id="objeciones-pendientes"
      data-testid="seccion-objeciones"
      aria-label="Objeciones pendientes"
      className="space-y-3 rounded-xl border border-border bg-card p-4 shadow-sm"
    >
      <h2 className="font-poppins text-base font-bold text-foreground">Objeciones pendientes</h2>
      <ul className="space-y-3">
        {objeciones.map((objecion) => {
          const vista = presentacionObjecionAdmin({
            nivelActual: objecion.nivel_actual,
            nivelSugerido: objecion.nivel_sugerido,
            nivelJugador: objecion.nivel_jugador,
          });
          const ocupado = resolviendoId === objecion.id;
          return (
            <li
              key={objecion.id}
              data-testid="tarjeta-objecion"
              data-objetado-id={objecion.objetado.id}
              className="space-y-3 rounded-lg border border-border p-3"
            >
              <div>
                <div className="flex flex-wrap items-center gap-1 text-sm font-medium text-foreground">
                  <span data-testid="objecion-nombre-objetado">{objecion.objetado.nombre}</span>
                  <span aria-hidden="true">·</span>
                  <Badge variant="secondary" data-testid="objecion-nivel-desde">
                    {etiquetaNivel(objecion.nivel_actual)}
                  </Badge>
                  <span aria-hidden="true">→</span>
                  <Badge data-testid="objecion-nivel-hasta">
                    {etiquetaNivel(objecion.nivel_sugerido)}
                  </Badge>
                </div>
                <p data-testid="objecion-meta" className="mt-1 text-xs text-muted-foreground">
                  Por {objecion.objetor.nombre} · {dayjs(objecion.created_at).format('D MMM YYYY')}
                </p>
              </div>
              {objecion.motivo ? (
                <p data-testid="objecion-motivo-admin" className="text-sm text-muted-foreground">{objecion.motivo}</p>
              ) : null}
              {vista.aviso ? (
                <p role="status" data-testid="objecion-aviso-nivel" className="text-sm text-amber-800 dark:text-amber-200">
                  {vista.aviso}
                </p>
              ) : null}
              <div className="flex flex-col gap-2">
                {vista.mostrarCambiar ? (
                  <Button
                    type="button"
                    data-testid="objecion-aceptar"
                    className="min-h-[44px] w-full"
                    disabled={ocupado}
                    onClick={() => onAceptar(objecion)}
                  >
                    Cambiar a {etiquetaNivel(objecion.nivel_sugerido)}
                  </Button>
                ) : null}
                <Button
                  type="button"
                  variant="outline"
                  data-testid="objecion-rechazar"
                  className="min-h-[44px] w-full"
                  disabled={ocupado}
                  onClick={() => onRechazar(objecion)}
                >
                  Rechazar
                </Button>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
