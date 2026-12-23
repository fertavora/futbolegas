'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import type { CampoGrupo } from '@/types/Campo';

export type FormularioCampoValores = {
  nombre: string;
  direccion: string;
  google_maps_url: string;
  notas: string;
};

export function valoresCampoVacios(): FormularioCampoValores {
  return { nombre: '', direccion: '', google_maps_url: '', notas: '' };
}

export function valoresDesdeCampo(campo: CampoGrupo): FormularioCampoValores {
  return {
    nombre: campo.nombre,
    direccion: campo.direccion ?? '',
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
        <Label htmlFor={`${testIdPrefijo}-direccion`}>Dirección</Label>
        <Input
          id={`${testIdPrefijo}-direccion`}
          data-testid={`${testIdPrefijo}-direccion`}
          value={valores.direccion}
          onChange={(event) => onChange({ ...valores, direccion: event.target.value })}
        />
      </div>
      <div>
        <Label htmlFor={`${testIdPrefijo}-maps`}>Enlace de Google Maps</Label>
        <Input
          id={`${testIdPrefijo}-maps`}
          data-testid={`${testIdPrefijo}-maps`}
          value={valores.google_maps_url}
          onChange={(event) => onChange({ ...valores, google_maps_url: event.target.value })}
          placeholder="https://maps.google.com/..."
        />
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
      <Button type="submit" className="w-full" data-testid={`${testIdPrefijo}-guardar`} disabled={enviando}>
        {textoEnviar}
      </Button>
    </form>
  );
}
