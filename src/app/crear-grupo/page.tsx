'use client';

import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import CamisetaEquipo from '@/components/CamisetaEquipo';
import {
  DIAS_SEMANA,
  PARES_CAMISETAS,
  PRESETS_CUPO,
  parseCupoTitulares,
} from '@/lib/crearGrupo';
import { slugCandidatoDesdeNombre } from '@/lib/onboarding';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';

const selectClassName = 'flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring';

export default function CrearGrupo() {
  const router = useRouter();
  const [paso, setPaso] = useState(1);
  const [nombre, setNombre] = useState('');
  const [escudo, setEscudo] = useState('');
  const [dia, setDia] = useState('martes');
  const [hora, setHora] = useState('21:30');
  const [preset, setPreset] = useState<(typeof PRESETS_CUPO)[number]['id'] | 'custom'>('8');
  const [cupoCustom, setCupoCustom] = useState('16');
  const [par, setPar] = useState<(typeof PARES_CAMISETAS)[number]['id']>('blanco-naranja');
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [listo, setListo] = useState<{ slug: string; invitacion: string } | null>(null);

  const slug = useMemo(() => slugCandidatoDesdeNombre(nombre || 'grupo'), [nombre]);
  const cupo = preset === 'custom'
    ? parseCupoTitulares(Number(cupoCustom))
    : PRESETS_CUPO.find((item) => item.id === preset)?.cupo ?? 16;
  const camisetas = PARES_CAMISETAS.find((item) => item.id === par)?.camisetas ?? PARES_CAMISETAS[0].camisetas;

  const crear = async () => {
    setError(null);
    if (!cupo) {
      setError('El cupo de titulares tiene que ser un número par entre 4 y 22');
      return;
    }
    setEnviando(true);
    try {
      const response = await fetch('/api/grupos', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          nombre,
          slug,
          escudo_url: escudo || null,
          dia_semana: dia,
          hora_habitual: hora,
          cupo_titulares: cupo,
          camisetas,
        }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        setError(typeof payload.error === 'string' ? payload.error : 'No se pudo crear el grupo');
        setEnviando(false);
        return;
      }
      setListo({ slug: payload.slug, invitacion: payload.invitacion });
    } catch {
      setError('No se pudo crear el grupo');
    } finally {
      setEnviando(false);
    }
  };

  if (listo) {
    const url = typeof window !== 'undefined' ? `${window.location.origin}${listo.invitacion}` : listo.invitacion;
    return (
      <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-4 overflow-y-auto p-4" data-testid="paginaGrupoCreado">
        <Card>
          <CardHeader>
            <CardTitle data-testid="tituloGrupoCreado" className="font-poppins text-lg">Grupo creado</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <p className="text-sm text-muted-foreground">Copia este enlace y pégalo en WhatsApp para invitar al grupo.</p>
            <Input data-testid="enlaceInvitacionGrupo" readOnly value={url} />
            <Button
              type="button"
              data-testid="botonCopiarInvitacionGrupo"
              className="w-full"
              onClick={() => void navigator.clipboard.writeText(url)}
            >
              Copiar enlace
            </Button>
            <Button
              type="button"
              data-testid="botonIrAlGrupo"
              className="w-full"
              variant="outline"
              onClick={() => router.push(`/g/${listo.slug}`)}
            >
              Ir al grupo
            </Button>
          </CardContent>
        </Card>
      </main>
    );
  }

  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-4 overflow-y-auto p-4" data-testid="paginaCrearGrupo">
      <Card>
        <CardHeader>
          <CardTitle data-testid="tituloCrearGrupo" className="font-poppins text-lg">Crear un grupo</CardTitle>
          <p data-testid="pasoCrearGrupo" className="text-sm text-muted-foreground">Paso {paso} de 3</p>
        </CardHeader>
        <CardContent className="space-y-4">
          {paso === 1 ? (
            <>
              <div>
                <Label htmlFor="nombreGrupo" className="mb-2 block">Nombre del grupo</Label>
                <Input id="nombreGrupo" data-testid="nombreGrupo" value={nombre} onChange={(e) => setNombre(e.target.value)} />
                <p data-testid="slugGrupoPreview" className="mt-1 text-xs text-muted-foreground">Identificador: {slug}</p>
              </div>
              <div>
                <Label htmlFor="escudoGrupo" className="mb-2 block">Escudo (URL opcional)</Label>
                <Input id="escudoGrupo" data-testid="escudoGrupo" value={escudo} onChange={(e) => setEscudo(e.target.value)} />
              </div>
            </>
          ) : null}
          {paso === 2 ? (
            <>
              <div>
                <Label htmlFor="diaGrupo" className="mb-2 block">Día habitual</Label>
                <select id="diaGrupo" data-testid="diaGrupo" className={selectClassName} value={dia} onChange={(e) => setDia(e.target.value)}>
                  {DIAS_SEMANA.map((item) => <option key={item} value={item}>{item}</option>)}
                </select>
              </div>
              <div>
                <Label htmlFor="horaGrupo" className="mb-2 block">Hora habitual</Label>
                <Input id="horaGrupo" data-testid="horaGrupo" type="time" value={hora} onChange={(e) => setHora(e.target.value)} />
              </div>
              <div>
                <Label className="mb-2 block">Cupo de titulares</Label>
                <div className="grid grid-cols-2 gap-2">
                  {PRESETS_CUPO.map((item) => (
                    <Button
                      key={item.id}
                      type="button"
                      variant={preset === item.id ? 'default' : 'outline'}
                      data-testid={`presetCupo-${item.id}`}
                      onClick={() => setPreset(item.id)}
                    >
                      {item.etiqueta}
                    </Button>
                  ))}
                </div>
                <Button type="button" variant={preset === 'custom' ? 'default' : 'outline'} className="mt-2 w-full" data-testid="presetCupo-custom" onClick={() => setPreset('custom')}>
                  Número par personalizado
                </Button>
                {preset === 'custom' ? (
                  <Input className="mt-2" data-testid="cupoCustom" type="number" min={4} max={22} step={2} value={cupoCustom} onChange={(e) => setCupoCustom(e.target.value)} />
                ) : null}
              </div>
            </>
          ) : null}
          {paso === 3 ? (
            <div className="space-y-3">
              {PARES_CAMISETAS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  data-testid={`parCamisetas-${item.id}`}
                  className={`flex w-full items-center justify-between rounded-lg border px-3 py-3 ${par === item.id ? 'border-primary' : 'border-border'}`}
                  onClick={() => setPar(item.id)}
                >
                  <span>{item.etiqueta}</span>
                  <span className="flex gap-2">
                    {item.camisetas.map((camiseta) => (
                      <CamisetaEquipo key={camiseta.nombre} nombre={camiseta.nombre} color={camiseta.color} size={28} />
                    ))}
                  </span>
                </button>
              ))}
            </div>
          ) : null}
          {error ? <p data-testid="crearGrupoError" className="text-sm text-destructive">{error}</p> : null}
          <div className="flex gap-2">
            {paso > 1 ? (
              <Button type="button" variant="outline" className="flex-1" data-testid="botonPasoAnterior" onClick={() => setPaso(paso - 1)}>
                Atrás
              </Button>
            ) : null}
            {paso < 3 ? (
              <Button
                type="button"
                className="flex-1"
                data-testid="botonPasoSiguiente"
                disabled={paso === 1 && nombre.trim().length < 2}
                onClick={() => setPaso(paso + 1)}
              >
                Siguiente
              </Button>
            ) : (
              <Button type="button" className="flex-1" data-testid="botonCrearGrupo" disabled={enviando} onClick={() => void crear()}>
                Crear grupo
              </Button>
            )}
          </div>
        </CardContent>
      </Card>
    </main>
  );
}
