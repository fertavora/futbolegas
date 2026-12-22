'use client';

import { useRef, useState } from 'react';
import Cropper, { type Area, type MediaSize } from 'react-easy-crop';
import { Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { cargarImagen, exportarRecorte } from '@/lib/recorteAvatar';

type RecorteAvatarProps = {
  imagenUrl: string;
  subiendo: boolean;
  onCancelar: () => void;
  onUsar: (archivo: Blob) => Promise<void>;
  onError: () => void;
};

export default function RecorteAvatar({ imagenUrl, subiendo, onCancelar, onUsar, onError }: RecorteAvatarProps) {
  const [crop, setCrop] = useState({ x: 0, y: 0 });
  const [zoom, setZoom] = useState(1);
  const [hayArea, setHayArea] = useState(false);
  const [exportando, setExportando] = useState(false);
  const areaRef = useRef<Area | null>(null);
  const ocupado = subiendo || exportando;

  const guardarArea = (_porcentaje: Area, pixeles: Area) => {
    areaRef.current = pixeles;
    setHayArea(true);
  };

  const alCargar = (media: MediaSize) => {
    if (areaRef.current) return;
    const lado = Math.min(media.naturalWidth, media.naturalHeight);
    if (lado < 1) return;
    areaRef.current = {
      x: (media.naturalWidth - lado) / 2,
      y: (media.naturalHeight - lado) / 2,
      width: lado,
      height: lado,
    };
    setHayArea(true);
  };

  const usar = async () => {
    const area = areaRef.current;
    if (!area || ocupado) return;
    setExportando(true);
    try {
      const imagen = await cargarImagen(imagenUrl);
      const blob = await exportarRecorte(imagen, area);
      await onUsar(blob);
    } catch {
      onError();
    } finally {
      setExportando(false);
    }
  };

  return (
    <Dialog open onOpenChange={(abierto) => { if (!abierto && !ocupado) onCancelar(); }}>
      <DialogContent
        data-testid="dialogoRecorte"
        className="flex h-[100dvh] max-h-[100dvh] w-screen max-w-none left-0 top-0 translate-x-0 translate-y-0 flex-col gap-4 rounded-none p-4 sm:left-[50%] sm:top-[50%] sm:h-auto sm:max-h-[90vh] sm:w-full sm:max-w-lg sm:translate-x-[-50%] sm:translate-y-[-50%] sm:rounded-lg"
      >
        <DialogHeader>
          <DialogTitle>Encuadrar foto</DialogTitle>
          <DialogDescription>Arrastra la foto y ajusta el zoom. El recorte es circular.</DialogDescription>
        </DialogHeader>
        <div data-testid="recorteAvatar" className="relative min-h-64 w-full flex-1 overflow-hidden rounded-md bg-muted sm:h-80 sm:flex-none">
          <Cropper
            image={imagenUrl}
            crop={crop}
            zoom={zoom}
            aspect={1}
            cropShape="round"
            showGrid={false}
            onCropChange={setCrop}
            onZoomChange={setZoom}
            onCropComplete={guardarArea}
            onMediaLoaded={alCargar}
          />
        </div>
        <label className="flex flex-col gap-2 text-sm text-foreground" htmlFor="zoomRecorte">
          Zoom
          <input
            id="zoomRecorte"
            data-testid="zoomRecorte"
            type="range"
            min={1}
            max={3}
            step={0.01}
            value={zoom}
            aria-label="Zoom"
            disabled={ocupado}
            onChange={(event) => setZoom(Number(event.target.value))}
          />
        </label>
        <DialogFooter className="gap-2">
          <Button
            type="button"
            variant="outline"
            data-testid="botonCancelarRecorte"
            className="h-11"
            disabled={ocupado}
            onClick={onCancelar}
          >
            Cancelar
          </Button>
          <Button
            type="button"
            data-testid="botonUsarFoto"
            className="h-11"
            disabled={!hayArea || ocupado}
            onClick={() => { void usar(); }}
          >
            {ocupado ? <Loader2 className="animate-spin" aria-hidden="true" /> : null}
            Usar foto
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
