'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { MoreHorizontal } from 'lucide-react';
import { toast } from 'sonner';
import JugadorImage from '@/components/JugadorImage';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  EMOJIS_REACCION,
  MAX_TEXTO_COMENTARIO,
  mostrarContadorComentario,
  tiempoRelativoComentario,
  type ResumenReaccion,
} from '@/lib/comentariosPartido';
import { cn } from '@/lib/utils';

type JugadorComentario = {
  id: number;
  nombre: string;
  avatar_image: string;
};

type Comentario = {
  id: number;
  texto: string;
  created_at: string;
  user_id: string;
  jugador: JugadorComentario | JugadorComentario[] | null;
};

type DatosComentarios = {
  comentarios: Comentario[];
  reacciones: ResumenReaccion[];
  totalComentarios: number;
  jugado: boolean;
  puedeComentar: boolean;
  esAdmin: boolean;
  userId: string;
};

function jugadorDe(valor: Comentario['jugador']): JugadorComentario | null {
  const fila = Array.isArray(valor) ? valor[0] : valor;
  if (!fila || typeof fila.nombre !== 'string') return null;
  return fila;
}

export default function ComentariosPartido({ partidoId }: { partidoId: number }) {
  const [datos, setDatos] = useState<DatosComentarios | null>(null);
  const [texto, setTexto] = useState('');
  const [editandoId, setEditandoId] = useState<number | null>(null);
  const [borrarId, setBorrarId] = useState<number | null>(null);
  const [menuId, setMenuId] = useState<number | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const caja = useRef<HTMLTextAreaElement | null>(null);
  const pulsacion = useRef<number | null>(null);

  const cargar = useCallback(async () => {
    const response = await fetch(`/api/partidos/${partidoId}/comentarios`, { cache: 'no-store' });
    if (!response.ok) return;
    const cuerpo = await response.json() as { data?: DatosComentarios };
    if (cuerpo.data?.jugado) setDatos(cuerpo.data);
  }, [partidoId]);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  if (!datos) return null;

  const vacio = texto.trim().length === 0;
  const publicar = async () => {
    if (vacio || ocupado || !datos.puedeComentar) return;
    setOcupado(true);
    try {
      if (editandoId !== null) {
        const response = await fetch(`/api/partidos/${partidoId}/comentarios/${editandoId}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ texto }),
        });
        if (!response.ok) {
          toast.error('No se pudo guardar el comentario');
          return;
        }
        setEditandoId(null);
      } else {
        const response = await fetch(`/api/partidos/${partidoId}/comentarios`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ texto }),
        });
        if (response.status === 429) {
          toast.error('Espera un momento antes de publicar otro comentario');
          return;
        }
        if (!response.ok) {
          toast.error('No se pudo publicar el comentario');
          return;
        }
      }
      setTexto('');
      await cargar();
    } finally {
      setOcupado(false);
    }
  };

  const reaccionar = async (emoji: string) => {
    if (!datos.puedeComentar || ocupado) return;
    setOcupado(true);
    try {
      const response = await fetch(`/api/partidos/${partidoId}/reacciones`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ emoji }),
      });
      if (!response.ok) {
        toast.error('No se pudo guardar la reacción');
        return;
      }
      const cuerpo = await response.json() as { data?: { reacciones?: ResumenReaccion[] } };
      if (cuerpo.data?.reacciones) {
        setDatos({ ...datos, reacciones: cuerpo.data.reacciones });
      } else {
        await cargar();
      }
    } finally {
      setOcupado(false);
    }
  };

  const confirmarBorrar = async () => {
    if (borrarId === null) return;
    setOcupado(true);
    try {
      const response = await fetch(`/api/partidos/${partidoId}/comentarios/${borrarId}`, {
        method: 'DELETE',
      });
      if (!response.ok) {
        toast.error('No se pudo borrar el comentario');
        return;
      }
      if (editandoId === borrarId) {
        setEditandoId(null);
        setTexto('');
      }
      setBorrarId(null);
      await cargar();
    } finally {
      setOcupado(false);
    }
  };

  const empezarEdicion = (comentario: Comentario) => {
    setEditandoId(comentario.id);
    setTexto(comentario.texto);
    setMenuId(null);
    caja.current?.focus();
  };

  return (
    <section data-testid="comentarios-partido" className="flex flex-col gap-3 pb-28">
      <h2 data-testid="comentarios-titulo" className="font-poppins text-lg font-semibold">
        Comentarios · {datos.totalComentarios}
      </h2>

      <div data-testid="reacciones-partido" className="flex flex-wrap gap-2">
        {EMOJIS_REACCION.map((emoji) => {
          const resumen = datos.reacciones.find((fila) => fila.emoji === emoji);
          const marcada = resumen?.mia === true;
          return (
            <button
              key={emoji}
              type="button"
              data-testid={`reaccion-${emoji}`}
              data-marcada={marcada ? 'true' : 'false'}
              aria-pressed={marcada}
              disabled={!datos.puedeComentar || ocupado}
              onClick={() => void reaccionar(emoji)}
              className={cn(
                'inline-flex min-h-10 items-center gap-1.5 rounded-full border px-3 text-sm',
                marcada ? 'border-primary bg-primary/10 font-semibold' : 'border-border bg-card',
              )}
            >
              <span aria-hidden>{emoji}</span>
              <span data-testid={`reaccion-contador-${emoji}`}>{resumen?.total ?? 0}</span>
            </button>
          );
        })}
      </div>

      {datos.comentarios.length === 0 ? (
        <p data-testid="comentarios-vacio" className="text-sm text-muted-foreground">
          Nadie ha dicho nada aún. ¿Qué tal fue el partido?
        </p>
      ) : (
        <ol data-testid="comentarios-lista" className="flex flex-col gap-3">
          {datos.comentarios.map((comentario) => {
            const autor = jugadorDe(comentario.jugador);
            const propio = comentario.user_id === datos.userId;
            const puedeMenu = propio || datos.esAdmin;
            return (
              <li
                key={comentario.id}
                data-testid="comentario-item"
                data-comentario-id={comentario.id}
                className="flex gap-2"
                onPointerDown={() => {
                  if (!puedeMenu) return;
                  pulsacion.current = window.setTimeout(() => setMenuId(comentario.id), 550);
                }}
                onPointerUp={() => {
                  if (pulsacion.current) window.clearTimeout(pulsacion.current);
                }}
                onPointerLeave={() => {
                  if (pulsacion.current) window.clearTimeout(pulsacion.current);
                }}
              >
                <div className="size-9 shrink-0 overflow-hidden rounded-full bg-muted">
                  <JugadorImage
                    avatarImage={autor?.avatar_image ?? ''}
                    alt=""
                    width={36}
                    height={36}
                    className="object-cover"
                  />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-start justify-between gap-2">
                    <p className="truncate text-sm font-semibold">{autor?.nombre ?? 'Jugador'}</p>
                    {puedeMenu ? (
                      <DropdownMenu
                        open={menuId === comentario.id}
                        onOpenChange={(abierto) => setMenuId(abierto ? comentario.id : null)}
                      >
                        <DropdownMenuTrigger asChild>
                          <button
                            type="button"
                            data-testid="comentario-menu"
                            aria-label="Opciones del comentario"
                            className="rounded-md p-1 text-muted-foreground hover:bg-muted"
                          >
                            <MoreHorizontal className="size-4" />
                          </button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          {propio ? (
                            <DropdownMenuItem
                              data-testid="comentario-editar"
                              onSelect={() => empezarEdicion(comentario)}
                            >
                              Editar
                            </DropdownMenuItem>
                          ) : null}
                          <DropdownMenuItem
                            data-testid="comentario-borrar"
                            onSelect={() => setBorrarId(comentario.id)}
                          >
                            Borrar
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    ) : null}
                  </div>
                  <p data-testid="comentario-texto" className="whitespace-pre-wrap text-sm">
                    {comentario.texto}
                  </p>
                  <p data-testid="comentario-tiempo" className="text-xs text-muted-foreground">
                    {tiempoRelativoComentario(comentario.created_at)}
                  </p>
                </div>
              </li>
            );
          })}
        </ol>
      )}

      {datos.puedeComentar ? (
        <div
          data-testid="comentarios-caja"
          className="fixed inset-x-0 bottom-[4.25rem] z-20 mx-auto w-full max-w-md border-t border-border bg-background/95 p-3 backdrop-blur-sm lg:bottom-0 lg:max-w-none"
        >
          <div className="mx-auto flex w-full max-w-md flex-col gap-1 lg:max-w-2xl">
            {editandoId !== null ? (
              <p className="text-xs text-muted-foreground">Editando tu comentario</p>
            ) : null}
            <div className="flex items-end gap-2">
              <textarea
                ref={caja}
                data-testid="comentario-input"
                value={texto}
                maxLength={MAX_TEXTO_COMENTARIO}
                placeholder="Escribe un comentario…"
                rows={2}
                onChange={(evento) => setTexto(evento.target.value)}
                className="min-h-12 flex-1 resize-none rounded-md border border-input bg-transparent px-3 py-2 text-sm"
              />
              <Button
                data-testid="comentario-publicar"
                type="button"
                disabled={vacio || ocupado}
                onClick={() => void publicar()}
              >
                {editandoId !== null ? 'Guardar' : 'Publicar'}
              </Button>
            </div>
            {mostrarContadorComentario(texto.length) ? (
              <p data-testid="comentario-contador" className="text-right text-xs text-muted-foreground">
                {texto.length}/{MAX_TEXTO_COMENTARIO}
              </p>
            ) : null}
          </div>
        </div>
      ) : null}

      <Dialog open={borrarId !== null} onOpenChange={(abierto) => !abierto && setBorrarId(null)}>
        <DialogContent data-testid="comentario-borrar-dialogo" className="w-[90vw] max-w-sm rounded-2xl">
          <DialogHeader>
            <DialogTitle>¿Borrar este comentario?</DialogTitle>
          </DialogHeader>
          <DialogFooter>
            <Button
              data-testid="comentario-borrar-cancelar"
              type="button"
              variant="outline"
              onClick={() => setBorrarId(null)}
            >
              Cancelar
            </Button>
            <Button
              data-testid="comentario-borrar-confirmar"
              type="button"
              variant="destructive"
              disabled={ocupado}
              onClick={() => void confirmarBorrar()}
            >
              Borrar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}
