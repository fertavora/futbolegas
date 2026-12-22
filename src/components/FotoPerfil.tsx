'use client';

import { createContext, useContext, useId, useRef, useState, type ReactNode } from 'react';
import { Camera, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import AvatarConRespaldo from '@/components/AvatarConRespaldo';
import RecorteAvatar from '@/components/RecorteAvatar';
import { useSesionCuenta } from '@/components/SesionCuenta';
import { Button } from '@/components/ui/button';
import {
  MENSAJE_FORMATO,
  MENSAJE_QUITAR,
  MENSAJE_SUBIDA,
  validarOriginalAvatar,
  validarSubidaAvatar,
} from '@/lib/avatarPerfil';
import { jugadorTieneFoto } from '@/lib/jugadorAvatar';
import { orientarParaRecorte } from '@/lib/recorteAvatar';

type FotoPerfilProps = {
  nombre: string;
  avatarImage: string | null | undefined;
  onAvatar: (avatarImage: string) => void;
  children?: ReactNode;
};

type AccionesQuitarFoto = {
  tieneFoto: boolean;
  subiendo: boolean;
  confirmar: boolean;
  pedir: () => void;
  cancelar: () => void;
  confirmarBorrado: () => void;
};

const QuitarFotoContexto = createContext<AccionesQuitarFoto | null>(null);

function EnlaceQuitarFoto() {
  const acciones = useContext(QuitarFotoContexto);
  const preguntaId = useId();
  if (!acciones?.tieneFoto) return null;

  if (!acciones.confirmar) {
    return (
      <button
        type="button"
        data-testid="botonQuitarFoto"
        className="mt-2 appearance-none bg-transparent p-0 text-sm text-destructive disabled:opacity-60"
        disabled={acciones.subiendo}
        onClick={acciones.pedir}
      >
        Quitar foto
      </button>
    );
  }

  return (
    <div
      role="group"
      aria-labelledby={preguntaId}
      data-testid="confirmacionQuitarFoto"
      className="mt-2 flex w-full flex-col items-center gap-2"
    >
      <p id={preguntaId} className="text-sm text-foreground">¿Quitar tu foto?</p>
      <div className="flex w-full gap-2">
        <Button
          type="button"
          variant="outline"
          data-testid="botonCancelarQuitarFoto"
          className="h-11 flex-1"
          disabled={acciones.subiendo}
          onClick={acciones.cancelar}
        >
          Cancelar
        </Button>
        <Button
          type="button"
          variant="destructive"
          data-testid="botonConfirmarQuitarFoto"
          className="h-11 flex-1"
          disabled={acciones.subiendo}
          onClick={acciones.confirmarBorrado}
        >
          Quitar
        </Button>
      </div>
    </div>
  );
}

export default function FotoPerfil({ nombre, avatarImage, onAvatar, children }: FotoPerfilProps) {
  const { refrescarPerfil } = useSesionCuenta();
  const inputRef = useRef<HTMLInputElement>(null);
  const [origen, setOrigen] = useState<string | null>(null);
  const [subiendo, setSubiendo] = useState(false);
  const [confirmarQuitar, setConfirmarQuitar] = useState(false);
  const tieneFoto = jugadorTieneFoto(avatarImage);
  const alt = `Foto de ${nombre || 'jugador'}`;

  const abrirSelector = () => {
    if (subiendo) return;
    inputRef.current?.click();
  };

  const cerrarRecorte = () => {
    setOrigen(null);
  };

  const blobADataUrl = (blob: Blob) => new Promise<string>((resolve, reject) => {
    const lector = new FileReader();
    lector.onload = () => {
      if (typeof lector.result === 'string') resolve(lector.result);
      else reject(new Error('formato'));
    };
    lector.onerror = () => reject(new Error('formato'));
    lector.readAsDataURL(blob);
  });

  const alElegir = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const archivo = event.target.files?.[0];
    event.target.value = '';
    if (!archivo || subiendo) return;
    const validado = validarOriginalAvatar({ type: archivo.type, size: archivo.size });
    if (!validado.ok) {
      toast.error(validado.error);
      return;
    }
    try {
      const orientado = await orientarParaRecorte(archivo);
      setOrigen(await blobADataUrl(orientado));
      setConfirmarQuitar(false);
    } catch {
      toast.error(MENSAJE_FORMATO);
    }
  };

  const publicar = async (respuesta: Response, mensajeError: string) => {
    const payload = await respuesta.json().catch(() => ({})) as { error?: unknown; data?: { avatar_image?: unknown } };
    if (!respuesta.ok || typeof payload.data?.avatar_image !== 'string') {
      toast.error(typeof payload.error === 'string' ? payload.error : mensajeError);
      return false;
    }
    onAvatar(payload.data.avatar_image);
    await refrescarPerfil({ forzar: true });
    return true;
  };

  const usarFoto = async (blob: Blob) => {
    const validado = validarSubidaAvatar({ type: blob.type || 'image/webp', size: blob.size });
    if (!validado.ok) {
      toast.error(validado.error);
      return;
    }
    setSubiendo(true);
    try {
      const cuerpo = new FormData();
      cuerpo.append('file', new File([blob], `avatar.${validado.extension}`, { type: validado.mime }));
      const respuesta = await fetch('/api/perfil/avatar', { method: 'POST', body: cuerpo, cache: 'no-store' });
      const ok = await publicar(respuesta, MENSAJE_SUBIDA);
      if (ok) {
        cerrarRecorte();
        toast.success('Foto actualizada');
      }
    } catch {
      toast.error(MENSAJE_SUBIDA);
    } finally {
      setSubiendo(false);
    }
  };

  const quitarFoto = async () => {
    setSubiendo(true);
    try {
      const respuesta = await fetch('/api/perfil/avatar', { method: 'DELETE', cache: 'no-store' });
      const ok = await publicar(respuesta, MENSAJE_QUITAR);
      if (ok) {
        setConfirmarQuitar(false);
        toast.success('Foto eliminada');
      }
    } catch {
      toast.error(MENSAJE_QUITAR);
    } finally {
      setSubiendo(false);
    }
  };

  const acciones: AccionesQuitarFoto = {
    tieneFoto,
    subiendo,
    confirmar: confirmarQuitar,
    pedir: () => setConfirmarQuitar(true),
    cancelar: () => setConfirmarQuitar(false),
    confirmarBorrado: () => { void quitarFoto(); },
  };

  return (
    <QuitarFotoContexto.Provider value={acciones}>
      <div className="mb-4 flex w-full flex-col items-center">
        <div className="relative size-24" data-testid="marcoFotoPerfil">
          <div className="relative size-full overflow-hidden rounded-full bg-muted ring-2 ring-border">
            <button
              type="button"
              data-testid="botonFotoPerfil"
              aria-label="Cambiar foto"
              disabled={subiendo}
              onClick={abrirSelector}
              className="block size-full cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring disabled:opacity-60"
            >
              <AvatarConRespaldo
                avatarImage={avatarImage}
                alt={alt}
                width={96}
                height={96}
                className="size-full object-cover"
                data-testid="fotoPerfil"
              />
            </button>
            {subiendo ? (
              <span className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/40 text-white">
                <Loader2 className="size-6 animate-spin" aria-hidden="true" />
              </span>
            ) : null}
          </div>
          <button
            type="button"
            data-testid="botonCambiarFoto"
            aria-label="Cambiar foto"
            disabled={subiendo}
            onClick={abrirSelector}
            className="absolute bottom-0 right-0 z-10 inline-flex size-9 translate-x-1/4 translate-y-1/4 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-md ring-[3px] ring-background after:absolute after:-inset-1 after:content-[''] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:opacity-60"
          >
            <Camera className="size-4" aria-hidden="true" />
          </button>
        </div>
        <EnlaceQuitarFoto />
      </div>
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        aria-label="Cambiar foto de perfil"
        data-testid="inputFotoPerfil"
        className="sr-only"
        onChange={(event) => { void alElegir(event); }}
      />
      {children}
      {origen ? (
        <RecorteAvatar
          imagenUrl={origen}
          subiendo={subiendo}
          onCancelar={cerrarRecorte}
          onUsar={usarFoto}
          onError={() => toast.error(MENSAJE_FORMATO)}
        />
      ) : null}
    </QuitarFotoContexto.Provider>
  );
}
