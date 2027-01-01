'use client';

import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import CamisetaEquipo from '@/components/CamisetaEquipo';
import { ControlModoCamisetas } from '@/components/ControlModoCamisetas';
import { useGrupoOpcional } from '@/components/GrupoContexto';
import {
  CAMISETAS_SIN_COLORES,
  PALETA_CAMISETAS,
  hexCamiseta,
  mismosColoresCamiseta,
  nombreDePaleta,
} from '@/lib/camisetasGrupo';
import {
  DIAS_SEMANA,
  PARES_CAMISETAS,
  PRESETS_CUPO,
  parseCupoTitulares,
} from '@/lib/crearGrupo';
import { slugCandidatoDesdeNombre } from '@/lib/onboarding';
import { textoCompartirGrupo } from '@/lib/enlaceGrupo';
import { copiarEnlace } from '@/lib/copiarEnlace';
import { PUNTOS_POR_DEFECTO, parseSistemaPuntos, type SistemaPuntos } from '@/lib/sistemaPuntos';
import SelectorSistemaPuntos from '@/components/SelectorSistemaPuntos';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';

const selectClassName = 'flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring';

type CamisetaDraft = { nombre: string; color: string; nombreManual: boolean };

const PASOS = {
  1: {
    subtitulo: 'Ponle nombre a tu grupo.',
    leyenda: 'Así lo reconocerás entre tus grupos. El escudo es opcional y puedes añadirlo más tarde.',
  },
  2: {
    subtitulo: 'Cuándo jugáis.',
    leyenda: 'El día, la hora y el cupo de titulares se usarán al crear cada partido. Podrás cambiarlos después en la configuración del grupo.',
  },
  3: {
    subtitulo: '¿Cómo puntuáis?',
    leyenda: 'Así se suma la clasificación. Elige un sistema o pon el vuestro. Podrás cambiarlo después en la configuración del grupo.',
  },
  4: {
    subtitulo: 'Camisetas del grupo.',
    leyenda: 'Son las camisetas con las que se distinguen los dos equipos en cada partido. Elige unos colores o sigue sin colores. Podrás cambiarlas cuando quieras.',
  },
} as const;

function desdePar(par: (typeof PARES_CAMISETAS)[number]): CamisetaDraft[] {
  return par.camisetas.map((camiseta) => ({
    nombre: camiseta.nombre,
    color: camiseta.color,
    nombreManual: false,
  }));
}

export default function CrearGrupo() {
  const router = useRouter();
  const grupoCtx = useGrupoOpcional();
  const [paso, setPaso] = useState(1);
  const [nombre, setNombre] = useState('');
  const [escudo, setEscudo] = useState('');
  const [dia, setDia] = useState('martes');
  const [hora, setHora] = useState('21:30');
  const [preset, setPreset] = useState<(typeof PRESETS_CUPO)[number]['id'] | 'custom'>('8');
  const [cupoCustom, setCupoCustom] = useState('16');
  const [modoColores, setModoColores] = useState<'con' | 'sin'>('con');
  const [puntos, setPuntos] = useState<SistemaPuntos>(PUNTOS_POR_DEFECTO);
  const [camisetas, setCamisetas] = useState<CamisetaDraft[]>(() => desdePar(PARES_CAMISETAS[0]));
  const [camisetasPrevias, setCamisetasPrevias] = useState<CamisetaDraft[] | null>(null);
  const [editando, setEditando] = useState<0 | 1>(0);
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [listo, setListo] = useState<{ slug: string; invitacion: string } | null>(null);

  const slug = useMemo(() => slugCandidatoDesdeNombre(nombre || 'grupo'), [nombre]);
  const cupo = preset === 'custom'
    ? parseCupoTitulares(Number(cupoCustom))
    : PRESETS_CUPO.find((item) => item.id === preset)?.cupo ?? 16;
  const textos = PASOS[paso as 1 | 2 | 3 | 4];
  const parMarcado = PARES_CAMISETAS.find((item) => mismosColoresCamiseta(camisetas, item.camisetas));
  const camisetasAlta = (modoColores === 'sin' ? CAMISETAS_SIN_COLORES : camisetas).map((item) => ({
    nombre: item.nombre,
    color: item.color,
  }));

  const cambiarModo = (siguiente: 'con' | 'sin') => {
    if (siguiente === modoColores) return;
    if (siguiente === 'sin') {
      setCamisetasPrevias(camisetas);
      setCamisetas(CAMISETAS_SIN_COLORES.map((item) => ({ ...item, nombreManual: false })));
      setModoColores('sin');
      return;
    }
    if (camisetasPrevias) setCamisetas(camisetasPrevias);
    setCamisetasPrevias(null);
    setModoColores('con');
  };

  const elegirPar = (par: (typeof PARES_CAMISETAS)[number]) => {
    setCamisetas(desdePar(par));
    setEditando(0);
  };

  const elegirColor = (color: string) => {
    const otra = camisetas[editando === 0 ? 1 : 0];
    if (hexCamiseta(otra.color) === hexCamiseta(color)) return;
    setCamisetas((actual) => actual.map((fila, indice) => {
      if (indice !== editando) return fila;
      const nombrePaleta = nombreDePaleta(color);
      return {
        ...fila,
        color,
        nombre: fila.nombreManual || !nombrePaleta ? fila.nombre : nombrePaleta,
      };
    }));
  };

  const crear = async () => {
    setError(null);
    if (!cupo) {
      setError('El cupo de titulares tiene que ser un número par entre 4 y 22');
      return;
    }
    if (camisetasAlta.some((item) => !item.nombre.trim())) {
      setError('Cada camiseta necesita un nombre');
      return;
    }
    const puntosAlta = parseSistemaPuntos(puntos);
    if (!puntosAlta.ok) {
      setError(puntosAlta.error);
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
          camisetas: camisetasAlta,
          puntos_victoria: puntosAlta.value.puntos_victoria,
          puntos_empate: puntosAlta.value.puntos_empate,
          puntos_derrota: puntosAlta.value.puntos_derrota,
        }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        setError(typeof payload.error === 'string' ? payload.error : 'No se pudo crear el grupo');
        setEnviando(false);
        return;
      }
      await grupoCtx?.recargar();
      setListo({ slug: payload.slug, invitacion: payload.invitacion });
    } catch {
      setError('No se pudo crear el grupo');
    } finally {
      setEnviando(false);
    }
  };

  if (listo) {
    const url = typeof window !== 'undefined' ? `${window.location.origin}${listo.invitacion}` : listo.invitacion;
    const compartir = async () => {
      const texto = textoCompartirGrupo(nombre.trim() || 'el grupo', url);
      if (typeof navigator.share === 'function') {
        try {
          await navigator.share({ text: texto });
          return;
        } catch (causa) {
          if (causa instanceof DOMException && causa.name === 'AbortError') return;
        }
      }
      await copiarEnlace(url);
    };
    return (
      <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-4 overflow-y-auto p-4" data-testid="paginaGrupoCreado">
        <Card>
          <CardHeader>
            <CardTitle data-testid="tituloGrupoCreado" className="font-poppins text-lg">Grupo creado</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <p data-testid="textoGrupoCreado" className="text-sm text-muted-foreground">
              Comparte este enlace con quien quieras invitar. Sirve tanto si ya tiene cuenta como si todavía no la tiene.
            </p>
            <Input data-testid="enlaceInvitacionGrupo" readOnly value={url} />
            <div className="flex gap-2">
              <Button
                type="button"
                data-testid="botonCompartirInvitacionGrupo"
                className="flex-1"
                onClick={() => void compartir()}
              >
                Compartir enlace
              </Button>
              <Button
                type="button"
                variant="outline"
                data-testid="botonCopiarInvitacionGrupo"
                className="flex-1"
                onClick={() => void copiarEnlace(url)}
              >
                Copiar enlace
              </Button>
            </div>
            <p data-testid="notaEnlacePlantilla" className="text-sm text-muted-foreground">
              Lo encontrarás siempre en Plantilla, en Invitaciones.
            </p>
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
          <p data-testid="pasoCrearGrupo" className="text-sm text-muted-foreground">Paso {paso} de 4</p>
          <p data-testid="subtituloPasoCrearGrupo" className="text-sm font-medium">{textos.subtitulo}</p>
          <p data-testid="leyendaPasoCrearGrupo" className="text-sm text-muted-foreground">{textos.leyenda}</p>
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
                <p data-testid="notaCupoTitulares" className="mb-2 text-xs text-muted-foreground">
                  Cuenta a los titulares de los dos equipos juntos.
                </p>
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
            <div className="space-y-3" data-testid="pasoPuntosCrearGrupo">
              <SelectorSistemaPuntos valor={puntos} onChange={setPuntos} />
              <p data-testid="notaPuntosCrearGrupo" className="text-sm text-muted-foreground">
                Podrás cambiarlo luego en la configuración del grupo.
              </p>
            </div>
          ) : null}
          {paso === 4 ? (
            <div className="space-y-3">
              <ControlModoCamisetas modo={modoColores} onChange={cambiarModo} />
              {modoColores === 'sin' ? (
                <div className="space-y-3" data-testid="camisetasSinColores">
                  <p data-testid="notaSinColores" className="text-sm text-muted-foreground">
                    Sin colores se usan negro y blanco.
                  </p>
                  <div className="grid grid-cols-2 gap-2">
                    {CAMISETAS_SIN_COLORES.map((camiseta) => (
                      <div key={camiseta.nombre} className="flex flex-col items-center gap-2 rounded-lg border border-border p-3">
                        <CamisetaEquipo nombre={camiseta.nombre} color={camiseta.color} size={36} />
                        <span className="text-sm">{camiseta.nombre}</span>
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                <>
                  {PARES_CAMISETAS.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      data-testid={`parCamisetas-${item.id}`}
                      aria-pressed={parMarcado?.id === item.id}
                      className={`flex w-full items-center justify-between rounded-lg border px-3 py-3 ${parMarcado?.id === item.id ? 'border-primary' : 'border-border'}`}
                      onClick={() => elegirPar(item)}
                    >
                      <span>{item.etiqueta}</span>
                      <span className="flex gap-2">
                        {item.camisetas.map((camiseta) => (
                          <CamisetaEquipo key={camiseta.nombre} nombre={camiseta.nombre} color={camiseta.color} size={28} />
                        ))}
                      </span>
                    </button>
                  ))}
                  {!parMarcado ? (
                    <p data-testid="camisetasPersonalizadas" className="text-sm text-muted-foreground">Personalizado</p>
                  ) : null}
                  <div className="grid grid-cols-2 gap-2" data-testid="camisetasPersonalizar">
                    {camisetas.map((camiseta, indice) => (
                      <button
                        key={indice}
                        type="button"
                        data-testid={`camisetaEditable-${indice}`}
                        aria-pressed={editando === indice}
                        className={`flex flex-col items-center gap-2 rounded-lg border p-3 ${editando === indice ? 'border-primary' : 'border-border'}`}
                        onClick={() => setEditando(indice as 0 | 1)}
                      >
                        <CamisetaEquipo nombre={camiseta.nombre} color={camiseta.color} size={36} />
                        <Input
                          data-testid={`camisetaNombreAlta-${indice}`}
                          value={camiseta.nombre}
                          aria-label={`Nombre de la camiseta ${indice + 1}`}
                          onClick={(event) => event.stopPropagation()}
                          onChange={(event) => {
                            const nombreNuevo = event.target.value;
                            setCamisetas((actual) => actual.map((fila, i) => (
                              i === indice ? { ...fila, nombre: nombreNuevo, nombreManual: true } : fila
                            )));
                          }}
                        />
                      </button>
                    ))}
                  </div>
                  <div className="flex flex-wrap gap-2" data-testid="paletaCamisetasAlta">
                    {PALETA_CAMISETAS.map((color) => {
                      const usadaPorOtra = hexCamiseta(camisetas[editando === 0 ? 1 : 0].color) === hexCamiseta(color.color);
                      const elegida = hexCamiseta(camisetas[editando].color) === hexCamiseta(color.color);
                      return (
                        <button
                          key={color.color}
                          type="button"
                          data-testid={`paletaAlta-${color.nombre}`}
                          aria-label={color.nombre}
                          aria-pressed={elegida}
                          disabled={usadaPorOtra}
                          className={`size-7 rounded-full border ${elegida ? 'border-primary ring-2 ring-primary' : 'border-border'} disabled:opacity-30`}
                          style={{ backgroundColor: color.color }}
                          onClick={() => elegirColor(color.color)}
                        />
                      );
                    })}
                  </div>
                </>
              )}
            </div>
          ) : null}
          {error ? <p data-testid="crearGrupoError" className="text-sm text-destructive">{error}</p> : null}
          <div className="flex gap-2">
            {paso > 1 ? (
              <Button type="button" variant="outline" className="flex-1" data-testid="botonPasoAnterior" onClick={() => setPaso(paso - 1)}>
                Atrás
              </Button>
            ) : null}
            {paso < 4 ? (
              <Button
                type="button"
                className="flex-1"
                data-testid="botonPasoSiguiente"
                disabled={
                  (paso === 1 && nombre.trim().length < 2)
                  || (paso === 3 && !parseSistemaPuntos(puntos).ok)
                }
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
