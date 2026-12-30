'use client';

import Link from 'next/link';
import { useState } from 'react';
import { mensajeObjecionCooldown, textoPosicion, etiquetaNivel, type AccionFichaObjecion, type Nivel } from '@/lib/objecionesNivel';
import type { Posicion } from '@/lib/playerOptions';
import { Badge } from '@/components/ui/badge';
import { BotonObjetar, DialogObjetarNivel } from '@/components/DialogObjetarNivel';
import { useHrefGrupo } from '@/hooks/useHrefGrupo';

function EnlaceEditarPerfil() {
  const href = useHrefGrupo();
  return (
    <Link
      href={href('/mi-perfil')}
      data-testid="enlace-editar-perfil"
      className="inline-flex min-h-[44px] items-center text-sm text-muted-foreground underline-offset-4 hover:underline"
    >
      Editar mi perfil
    </Link>
  );
}

type JugadorFicha = {
  id: number;
  nombre: string;
  posicion_principal?: Posicion | null;
  posicion_alternativa?: Posicion | null;
  nivel?: Nivel | null;
};

export function TarjetaFichaJugador({
  jugador,
  mostrarNivel,
  accionInicial,
}: {
  jugador: JugadorFicha;
  mostrarNivel: boolean;
  accionInicial: AccionFichaObjecion;
}) {
  const [accion, setAccion] = useState(accionInicial);
  const [abierto, setAbierto] = useState(false);
  const nivel = mostrarNivel ? (jugador.nivel ?? null) : undefined;

  return (
    <section data-testid="jugador-ficha" className="rounded-xl border border-border bg-card p-4 shadow-sm">
      <div data-testid="jugador-posicion">
        <p className="text-xs text-muted-foreground">Posición</p>
        <p className="mt-1 text-sm font-medium text-foreground">
          {textoPosicion(jugador.posicion_principal, jugador.posicion_alternativa)}
        </p>
      </div>
      {mostrarNivel ? (
        <div data-testid="jugador-nivel" className="mt-3 flex items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2">
            <span className="text-sm text-muted-foreground">Nivel</span>
            <Badge variant="secondary" data-testid="jugador-nivel-badge">{etiquetaNivel(nivel)}</Badge>
          </div>
          {accion === 'objetar' && nivel ? (
            <BotonObjetar nombre={jugador.nombre} onClick={() => setAbierto(true)} />
          ) : null}
          {accion === 'pendiente' ? (
            <span
              data-testid="objecion-pendiente"
              className="inline-flex min-h-[44px] items-center rounded-full border border-border px-3 text-xs font-medium text-muted-foreground"
            >
              Objeción pendiente
            </span>
          ) : null}
          {accion === 'propio' ? <EnlaceEditarPerfil /> : null}
        </div>
      ) : null}
      {!mostrarNivel && accion === 'propio' ? (
        <div className="mt-3 flex justify-end">
          <EnlaceEditarPerfil />
        </div>
      ) : null}
      {accion === 'cooldown' && mostrarNivel ? (
        <p role="status" data-testid="objecion-cooldown" className="mt-2 text-xs text-muted-foreground">
          {mensajeObjecionCooldown(jugador.nombre)}
        </p>
      ) : null}
      {nivel ? (
        <DialogObjetarNivel
          abierto={abierto}
          jugadorId={jugador.id}
          nombre={jugador.nombre}
          nivelActual={nivel}
          onCerrar={() => setAbierto(false)}
          onEnviada={() => {
            setAbierto(false);
            setAccion('pendiente');
          }}
          onDuplicada={() => {
            setAbierto(false);
            setAccion('pendiente');
          }}
        />
      ) : null}
    </section>
  );
}
