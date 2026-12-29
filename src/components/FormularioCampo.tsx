'use client';

import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import MapaCampo from '@/components/MapaCampo';
import { ERROR_UBICACION_MAPS } from '@/lib/camposGrupo';
import type { CampoGrupo } from '@/types/Campo';

export type FormularioCampoValores = {
  nombre: string;
  google_maps_url: string;
  notas: string;
};

type EstadoUbicacion =
  | { tipo: 'vacio' }
  | { tipo: 'comprobando' }
  | { tipo: 'ok'; lat: number; lng: number }
  | { tipo: 'error'; mensaje: string };

export function valoresCampoVacios(): FormularioCampoValores {
  return { nombre: '', google_maps_url: '', notas: '' };
}

export function valoresDesdeCampo(campo: CampoGrupo): FormularioCampoValores {
  return {
    nombre: campo.nombre,
    google_maps_url: campo.google_maps_url ?? '',
    notas: campo.notas ?? '',
  };
}

export default function FormularioCampo({
  valores,
  onChange,
  onSubmit,
  enviando,
  textoEnviar,
  testIdPrefijo,
}: {
  valores: FormularioCampoValores;
  onChange: (valores: FormularioCampoValores) => void;
  onSubmit: () => void;
  enviando?: boolean;
  textoEnviar: string;
  testIdPrefijo: string;
}) {
  const [error, setError] = useState<string | null>(null);
  const [ayudaAbierta, setAyudaAbierta] = useState(false);
  const [ubicacion, setUbicacion] = useState<EstadoUbicacion>({ tipo: 'vacio' });
  const maps = valores.google_maps_url.trim();

  useEffect(() => {
    if (!maps) {
      setUbicacion({ tipo: 'vacio' });
      return;
    }

    const controller = new AbortController();
    const espera = window.setTimeout(() => {
      setUbicacion({ tipo: 'comprobando' });
      void fetch('/api/campos/ubicacion', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ google_maps_url: maps }),
        signal: controller.signal,
      }).then(async (response) => {
        const payload = await response.json().catch(() => ({})) as {
          data?: { lat?: number; lng?: number };
          error?: string;
        };
        if (controller.signal.aborted) return;
        const lat = payload.data?.lat;
        const lng = payload.data?.lng;
        if (response.ok && typeof lat === 'number' && typeof lng === 'number') {
          setUbicacion({ tipo: 'ok', lat, lng });
          return;
        }
        setUbicacion({
          tipo: 'error',
          mensaje: typeof payload.error === 'string' ? payload.error : ERROR_UBICACION_MAPS,
        });
      }).catch(() => {
        if (controller.signal.aborted) return;
        setUbicacion({ tipo: 'error', mensaje: ERROR_UBICACION_MAPS });
      });
    }, 400);

    return () => {
      controller.abort();
      window.clearTimeout(espera);
    };
  }, [maps]);

  return (
    <form
      className="space-y-3"
      data-testid={`${testIdPrefijo}-form`}
      onSubmit={(event) => {
        event.preventDefault();
        if (valores.nombre.trim().length < 2) {
          setError('El nombre del campo no es válido');
          return;
        }
        if (maps && ubicacion.tipo !== 'ok') {
          setError(ubicacion.tipo === 'error' ? ubicacion.mensaje : ERROR_UBICACION_MAPS);
          return;
        }
        setError(null);
        onSubmit();
      }}
    >
      <div>
        <Label htmlFor={`${testIdPrefijo}-nombre`}>Nombre</Label>
        <Input
          id={`${testIdPrefijo}-nombre`}
          data-testid={`${testIdPrefijo}-nombre`}
          value={valores.nombre}
          onChange={(event) => onChange({ ...valores, nombre: event.target.value })}
        />
      </div>
      <div>
        <Label htmlFor={`${testIdPrefijo}-maps`}>Enlace de Google Maps</Label>
        <Input
          id={`${testIdPrefijo}-maps`}
          data-testid={`${testIdPrefijo}-maps`}
          value={valores.google_maps_url}
          onChange={(event) => onChange({ ...valores, google_maps_url: event.target.value })}
          placeholder="https://maps.app.goo.gl/..."
        />
        <p data-testid={`${testIdPrefijo}-maps-ayuda`} className="mt-1 text-sm text-muted-foreground">
          Pega el enlace de Google Maps (botón Compartir)
        </p>
        <button
          type="button"
          className="mt-1 text-sm font-medium text-primary underline-offset-2 hover:underline"
          data-testid={`${testIdPrefijo}-maps-como`}
          aria-expanded={ayudaAbierta}
          onClick={() => setAyudaAbierta((abierto) => !abierto)}
        >
          ¿Cómo lo consigo?
        </button>
        {ayudaAbierta ? (
          <ol
            data-testid={`${testIdPrefijo}-maps-pasos`}
            className="mt-2 list-decimal space-y-1 pl-5 text-sm text-muted-foreground"
          >
            <li data-testid={`${testIdPrefijo}-maps-paso-1`}>Abre el campo en Google Maps.</li>
            <li data-testid={`${testIdPrefijo}-maps-paso-2`}>Pulsa el botón Compartir.</li>
            <li data-testid={`${testIdPrefijo}-maps-paso-3`}>Copia el enlace y pégalo aquí.</li>
          </ol>
        ) : null}
        {ubicacion.tipo === 'comprobando' ? (
          <p data-testid={`${testIdPrefijo}-ubicacion-comprobando`} className="mt-2 text-sm text-muted-foreground">
            Comprobando ubicación…
          </p>
        ) : null}
        {ubicacion.tipo === 'ok' ? (
          <div className="mt-2 space-y-2" data-testid={`${testIdPrefijo}-ubicacion-ok`}>
            <p className="text-sm font-medium text-foreground">✓ Ubicación detectada</p>
            <MapaCampo
              lat={ubicacion.lat}
              lng={ubicacion.lng}
              titulo="Ubicación detectada"
              altura={120}
              testId={`${testIdPrefijo}-minimapa`}
              iframeTestId={`${testIdPrefijo}-minimapa-iframe`}
            />
          </div>
        ) : null}
        {ubicacion.tipo === 'error' ? (
          <p data-testid={`${testIdPrefijo}-ubicacion-error`} className="mt-2 text-sm text-destructive">
            {ubicacion.mensaje}
          </p>
        ) : null}
      </div>
      <div>
        <Label htmlFor={`${testIdPrefijo}-notas`}>Notas prácticas</Label>
        <Input
          id={`${testIdPrefijo}-notas`}
          data-testid={`${testIdPrefijo}-notas`}
          value={valores.notas}
          onChange={(event) => onChange({ ...valores, notas: event.target.value })}
          placeholder="Césped, calzado, parking…"
        />
      </div>
      {error ? <p data-testid={`${testIdPrefijo}-error`} className="text-sm text-destructive">{error}</p> : null}
      <Button
        type="submit"
        className="w-full"
        data-testid={`${testIdPrefijo}-guardar`}
        disabled={enviando || ubicacion.tipo === 'comprobando'}
      >
        {textoEnviar}
      </Button>
    </form>
  );
}
