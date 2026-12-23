'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import CamisetaEquipo from '@/components/CamisetaEquipo';
import { ControlModoCamisetas } from '@/components/ControlModoCamisetas';
import { useGrupo } from '@/components/GrupoContexto';
import {
  CAMISETAS_SIN_COLORES,
  PALETA_CAMISETAS,
  esSinColores,
  type CamisetaGrupo,
} from '@/lib/camisetasGrupo';
import { DIAS_SEMANA, PRESETS_CUPO, parseCupoTitulares } from '@/lib/crearGrupo';
import { ejemploSistemaPuntos, type SistemaPuntos } from '@/lib/sistemaPuntos';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import FormularioCampo, { valoresCampoVacios, type FormularioCampoValores } from '@/components/FormularioCampo';
import type { CampoGrupo } from '@/types/Campo';

const selectClassName = 'flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring';

type Miembro = {
  jugador_id: number;
  rol: string;
  jugadores: { id: number; nombre: string } | { id: number; nombre: string }[];
};

type Temporada = { id: number; nombre: string; fecha_inicio: string; fecha_fin: string };

function nombreMiembro(fila: Miembro): string {
  const jugador = Array.isArray(fila.jugadores) ? fila.jugadores[0] : fila.jugadores;
  return jugador?.nombre ?? `Jugador ${fila.jugador_id}`;
}

export default function ConfiguracionGrupo() {
  const router = useRouter();
  const { grupo, adminGrupo, recargar, listo } = useGrupo();
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [nombre, setNombre] = useState('');
  const [escudo, setEscudo] = useState('');
  const [dia, setDia] = useState('');
  const [hora, setHora] = useState('');
  const [cupo, setCupo] = useState(16);
  const [cupoCustom, setCupoCustom] = useState('16');
  const [puntos, setPuntos] = useState<SistemaPuntos>({ puntos_victoria: 3, puntos_empate: 1, puntos_derrota: 0 });
  const [confirmarPuntos, setConfirmarPuntos] = useState(false);
  const [camisetas, setCamisetas] = useState<CamisetaGrupo[]>([]);
  const [miembros, setMiembros] = useState<Miembro[]>([]);
  const [temporadas, setTemporadas] = useState<Temporada[]>([]);
  const [nombreTemporada, setNombreTemporada] = useState('');
  const [confirmarArchivo, setConfirmarArchivo] = useState('');
  const [nuevaCamiseta, setNuevaCamiseta] = useState('Nueva');
  const [modoColores, setModoColores] = useState<'con' | 'sin'>('con');
  const [camisetasPrevias, setCamisetasPrevias] = useState<CamisetaGrupo[] | null>(null);
  const [campos, setCampos] = useState<CampoGrupo[]>([]);
  const [campoDefectoId, setCampoDefectoId] = useState<number | null>(null);
  const [nuevoCampo, setNuevoCampo] = useState<FormularioCampoValores>(valoresCampoVacios);
  const [guardandoCampo, setGuardandoCampo] = useState(false);

  const cargar = useCallback(async () => {
    const response = await fetch('/api/grupos/configuracion', { cache: 'no-store' });
    if (response.status === 403) {
      router.replace('/mi-perfil');
      return;
    }
    if (!response.ok) {
      setError('No se pudo cargar la configuración');
      setCargando(false);
      return;
    }
    const payload = await response.json();
    const g = payload.grupo;
    setNombre(g.nombre ?? '');
    setEscudo(g.escudo_url ?? '');
    setDia(g.dia_semana ?? '');
    setHora(g.hora_habitual ? String(g.hora_habitual).slice(0, 5) : '');
    const cupoGrupo = Number(g.cupo_titulares ?? 16);
    setCupo(cupoGrupo);
    setCupoCustom(String(cupoGrupo));
    setPuntos({
      puntos_victoria: Number(g.puntos_victoria ?? 3),
      puntos_empate: Number(g.puntos_empate ?? 1),
      puntos_derrota: Number(g.puntos_derrota ?? 0),
    });
    const camisetasCargadas = Array.isArray(payload.camisetas) ? payload.camisetas as CamisetaGrupo[] : [];
    setCamisetas(camisetasCargadas);
    setModoColores(esSinColores(camisetasCargadas) ? 'sin' : 'con');
    setCamisetasPrevias(null);
    setMiembros(Array.isArray(payload.miembros) ? payload.miembros : []);
    setTemporadas(Array.isArray(payload.temporadas) ? payload.temporadas : []);
    setCampos(Array.isArray(payload.campos) ? payload.campos as CampoGrupo[] : []);
    setCampoDefectoId(g.campo_defecto_id != null ? Number(g.campo_defecto_id) : null);
    setCargando(false);
  }, [router]);

  useEffect(() => {
    if (!listo) return;
    if (!adminGrupo) {
      router.replace('/mi-perfil');
      return;
    }
    void cargar();
  }, [adminGrupo, cargar, listo, router]);

  const guardarGeneral = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    const cupoGuardar = PRESETS_CUPO.some((item) => item.cupo === cupo)
      ? cupo
      : parseCupoTitulares(Number(cupoCustom));
    if (cupoGuardar == null) {
      setError('El cupo de titulares tiene que ser un número par entre 4 y 22');
      return;
    }
    const response = await fetch('/api/grupos/configuracion', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        seccion: 'general',
        nombre,
        escudo_url: escudo,
        dia_semana: dia,
        hora_habitual: hora,
        cupo_titulares: cupoGuardar,
      }),
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) {
      setError(typeof payload.error === 'string' ? payload.error : 'No se pudo guardar');
      return;
    }
    await recargar();
  };

  const guardarPuntos = async (confirmar: boolean) => {
    setError(null);
    const response = await fetch('/api/grupos/configuracion', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ seccion: 'puntos', ...puntos, confirmar }),
    });
    const payload = await response.json().catch(() => ({}));
    if (response.status === 409 && payload.codigo === 'confirmar_recalculo') {
      setConfirmarPuntos(true);
      return;
    }
    if (!response.ok) {
      setError(typeof payload.error === 'string' ? payload.error : 'No se pudo guardar');
      return;
    }
    setConfirmarPuntos(false);
  };

  const guardarCamiseta = async (camiseta: CamisetaGrupo) => {
    setError(null);
    const response = await fetch('/api/camisetas', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: camiseta.id, nombre: camiseta.nombre, color: camiseta.color }),
    });
    if (!response.ok) {
      const payload = await response.json().catch(() => ({}));
      setError(typeof payload.error === 'string' ? payload.error : 'No se pudo guardar la camiseta');
      return false;
    }
    return true;
  };

  const cambiarModoCamisetas = async (siguiente: 'con' | 'sin') => {
    if (siguiente === modoColores) return;
    setError(null);
    if (siguiente === 'sin') {
      setCamisetasPrevias(camisetas);
      const siguientes = camisetas.map((fila, indice) => (
        indice < 2
          ? { ...fila, nombre: CAMISETAS_SIN_COLORES[indice].nombre, color: CAMISETAS_SIN_COLORES[indice].color }
          : fila
      ));
      setCamisetas(siguientes);
      setModoColores('sin');
      for (const camiseta of siguientes.slice(0, 2)) {
        const ok = await guardarCamiseta(camiseta);
        if (!ok) return;
      }
      return;
    }
    const restaurar = camisetasPrevias ?? camisetas;
    setCamisetas(restaurar);
    setCamisetasPrevias(null);
    setModoColores('con');
    if (camisetasPrevias) {
      for (const camiseta of camisetasPrevias.slice(0, 2)) {
        const ok = await guardarCamiseta(camiseta);
        if (!ok) return;
      }
    }
  };

  const ejemplo = ejemploSistemaPuntos(puntos);

  if (!listo || cargando) {
    return (
      <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-4 p-4" data-testid="paginaConfiguracion">
        <Skeleton className="h-40 w-full" />
      </main>
    );
  }

  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-4 overflow-y-auto p-4" data-testid="paginaConfiguracion">
      <h1 data-testid="tituloConfiguracion" className="font-poppins text-lg font-semibold">Configuración</h1>
      {error ? <p data-testid="configuracionError" className="text-sm text-destructive">{error}</p> : null}

      <Card>
        <CardHeader>
          <CardTitle data-testid="tituloConfigGeneral" className="text-base">General y horario habitual</CardTitle>
        </CardHeader>
        <CardContent>
          <form onSubmit={(event) => void guardarGeneral(event)} className="space-y-3" data-testid="formConfigGeneral">
            <div>
              <Label htmlFor="configNombre">Nombre</Label>
              <Input id="configNombre" data-testid="configNombre" value={nombre} onChange={(e) => setNombre(e.target.value)} />
            </div>
            <div>
              <Label htmlFor="configEscudo">Escudo</Label>
              <Input id="configEscudo" data-testid="configEscudo" value={escudo} onChange={(e) => setEscudo(e.target.value)} />
            </div>
            <div>
              <Label htmlFor="configDia">Día habitual</Label>
              <select id="configDia" data-testid="configDia" className={selectClassName} value={dia} onChange={(e) => setDia(e.target.value)}>
                <option value="">Sin indicar</option>
                {DIAS_SEMANA.map((item) => <option key={item} value={item}>{item}</option>)}
              </select>
            </div>
            <div>
              <Label htmlFor="configHora">Hora habitual</Label>
              <Input id="configHora" data-testid="configHora" type="time" value={hora} onChange={(e) => setHora(e.target.value)} />
            </div>
            <div>
              <Label htmlFor="configCupo">Cupo de titulares</Label>
              <select
                id="configCupo"
                data-testid="configCupo"
                className={selectClassName}
                value={PRESETS_CUPO.some((item) => item.cupo === cupo) ? cupo : 'custom'}
                onChange={(e) => {
                  if (e.target.value === 'custom') {
                    setCupo(-1);
                    return;
                  }
                  setCupo(Number(e.target.value));
                }}
              >
                {PRESETS_CUPO.map((item) => <option key={item.id} value={item.cupo}>{item.etiqueta} ({item.cupo})</option>)}
                <option value="custom">Número par personalizado</option>
              </select>
              {!PRESETS_CUPO.some((item) => item.cupo === cupo) ? (
                <Input
                  className="mt-2"
                  data-testid="configCupoCustom"
                  type="number"
                  min={4}
                  max={22}
                  step={2}
                  value={cupoCustom}
                  onChange={(e) => setCupoCustom(e.target.value)}
                />
              ) : null}
            </div>
            <Button type="submit" className="w-full" data-testid="guardarConfigGeneral">Guardar</Button>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle data-testid="tituloConfigCampo" className="text-base">Campo habitual</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <div>
            <Label htmlFor="configCampoDefecto">Campo por defecto</Label>
            <select
              id="configCampoDefecto"
              data-testid="configCampoDefecto"
              className={selectClassName}
              value={campoDefectoId ?? ''}
              onChange={(event) => setCampoDefectoId(event.target.value ? Number(event.target.value) : null)}
            >
              <option value="">Sin campo habitual</option>
              {campos.map((campo) => (
                <option key={campo.id} value={campo.id}>{campo.nombre}</option>
              ))}
            </select>
          </div>
          <Button
            type="button"
            className="w-full"
            data-testid="guardarCampoDefecto"
            onClick={() => {
              void fetch('/api/grupos/configuracion', {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ seccion: 'campo', campo_defecto_id: campoDefectoId }),
              }).then(async (response) => {
                if (!response.ok) {
                  const payload = await response.json().catch(() => ({}));
                  setError(typeof payload.error === 'string' ? payload.error : 'No se pudo guardar el campo habitual');
                  return;
                }
                await recargar();
              });
            }}
          >
            Guardar campo habitual
          </Button>
          {campos.length > 0 ? (
            <ul className="space-y-2" data-testid="listaCamposConfig">
              {campos.map((campo) => (
                <li key={campo.id} className="text-sm" data-testid={`campoConfig-${campo.id}`}>
                  {campo.nombre}
                </li>
              ))}
            </ul>
          ) : (
            <p data-testid="configSinCampos" className="text-sm text-muted-foreground">Todavía no hay campos en este grupo.</p>
          )}
          <FormularioCampo
            valores={nuevoCampo}
            onChange={setNuevoCampo}
            enviando={guardandoCampo}
            textoEnviar="Añadir campo"
            testIdPrefijo="configNuevoCampo"
            onSubmit={() => {
              setGuardandoCampo(true);
              void fetch('/api/campos', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(nuevoCampo),
              }).then(async (response) => {
                const payload = await response.json().catch(() => ({}));
                if (!response.ok) {
                  setError(typeof payload.error === 'string' ? payload.error : 'No se pudo crear el campo');
                  setGuardandoCampo(false);
                  return;
                }
                setNuevoCampo(valoresCampoVacios());
                setGuardandoCampo(false);
                await cargar();
              });
            }}
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle data-testid="tituloConfigCamisetas" className="text-base">Camisetas del grupo</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <ControlModoCamisetas modo={modoColores} onChange={(siguiente) => void cambiarModoCamisetas(siguiente)} />
          {modoColores === 'sin' ? (
            <p data-testid="notaSinColoresConfig" className="text-sm text-muted-foreground">
              Sin colores se usan negro y blanco.
            </p>
          ) : null}
          {camisetas.map((camiseta, indice) => (
            <div key={camiseta.id} className="space-y-2 rounded-lg border border-border p-3" data-testid={`camisetaGrupo-${camiseta.id}`}>
              <div className="flex items-center gap-3">
                <CamisetaEquipo nombre={camiseta.nombre} color={camiseta.color} camiseta={modoColores === 'sin' ? null : camiseta.camiseta} size={36} />
                <Input
                  data-testid={`camisetaNombre-${camiseta.id}`}
                  value={camiseta.nombre}
                  onChange={(event) => {
                    const nombreNuevo = event.target.value;
                    setCamisetas((actual) => actual.map((fila, i) => i === indice ? { ...fila, nombre: nombreNuevo } : fila));
                  }}
                />
              </div>
              {modoColores === 'con' ? (
                <>
                  <div className="flex flex-wrap gap-2">
                    {PALETA_CAMISETAS.map((color) => (
                      <button
                        key={color.color}
                        type="button"
                        data-testid={`paleta-${camiseta.id}-${color.nombre}`}
                        aria-label={color.nombre}
                        className="size-7 rounded-full border border-border"
                        style={{ backgroundColor: color.color }}
                        onClick={() => {
                          setCamisetas((actual) => actual.map((fila, i) => i === indice ? { ...fila, color: color.color } : fila));
                        }}
                      />
                    ))}
                  </div>
                  <Input
                    data-testid={`camisetaHex-${camiseta.id}`}
                    value={camiseta.color}
                    onChange={(event) => {
                      const color = event.target.value;
                      setCamisetas((actual) => actual.map((fila, i) => i === indice ? { ...fila, color } : fila));
                    }}
                  />
                </>
              ) : null}
              <Button type="button" variant="outline" className="w-full" data-testid={`guardarCamiseta-${camiseta.id}`} onClick={() => void guardarCamiseta(camiseta)}>
                Guardar camiseta
              </Button>
            </div>
          ))}
          <div className="flex gap-2">
            <Input data-testid="nuevaCamisetaNombre" value={nuevaCamiseta} onChange={(e) => setNuevaCamiseta(e.target.value)} />
            <Button
              type="button"
              data-testid="anadirCamiseta"
              onClick={() => {
                void fetch('/api/camisetas', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ nombre: nuevaCamiseta, color: '#2563EB' }),
                }).then(() => cargar());
              }}
            >
              Añadir
            </Button>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle data-testid="tituloConfigPuntos" className="text-base">Sistema de puntos</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <div>
            <Label htmlFor="puntosVictoria">Victoria</Label>
            <Input id="puntosVictoria" data-testid="puntosVictoria" type="number" min={0} max={20} value={puntos.puntos_victoria} onChange={(e) => setPuntos({ ...puntos, puntos_victoria: Number(e.target.value) })} />
          </div>
          <div>
            <Label htmlFor="puntosEmpate">Empate</Label>
            <Input id="puntosEmpate" data-testid="puntosEmpate" type="number" min={0} max={20} value={puntos.puntos_empate} onChange={(e) => setPuntos({ ...puntos, puntos_empate: Number(e.target.value) })} />
          </div>
          <div>
            <Label htmlFor="puntosDerrota">Derrota</Label>
            <Input id="puntosDerrota" data-testid="puntosDerrota" type="number" min={0} max={20} value={puntos.puntos_derrota} onChange={(e) => setPuntos({ ...puntos, puntos_derrota: Number(e.target.value) })} />
          </div>
          <div data-testid="ejemploPuntos" className="rounded-lg bg-muted p-3 text-sm">
            <p>{ejemplo.victoria}</p>
            <p>{ejemplo.empate}</p>
            <p>{ejemplo.derrota}</p>
          </div>
          {confirmarPuntos ? (
            <div data-testid="confirmarRecalculoPuntos" className="space-y-2 rounded-lg border border-border p-3">
              <p className="text-sm">Al guardar se recalculará la clasificación de la temporada activa de {grupo?.nombre ?? 'este grupo'}.</p>
              <Button type="button" className="w-full" data-testid="botonConfirmarRecalculo" onClick={() => void guardarPuntos(true)}>
                Confirmar y recalcular
              </Button>
            </div>
          ) : (
            <Button type="button" className="w-full" data-testid="guardarPuntos" onClick={() => void guardarPuntos(false)}>
              Guardar puntos
            </Button>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle data-testid="tituloConfigTemporadas" className="text-base">Temporadas y gestión</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <ul className="space-y-2" data-testid="listaTemporadasConfig">
            {temporadas.map((temporada) => (
              <li key={temporada.id} className="flex items-center justify-between gap-2 text-sm" data-testid={`temporadaConfig-${temporada.id}`}>
                <span>{temporada.nombre}</span>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  data-testid={`cerrarTemporada-${temporada.id}`}
                  onClick={() => {
                    void fetch('/api/grupos/configuracion', {
                      method: 'PATCH',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({ seccion: 'temporada', accion: 'cerrar', temporada_id: temporada.id }),
                    }).then(() => cargar());
                  }}
                >
                  Cerrar
                </Button>
              </li>
            ))}
          </ul>
          <Input data-testid="nombreNuevaTemporada" value={nombreTemporada} onChange={(e) => setNombreTemporada(e.target.value)} placeholder="Nombre de la nueva temporada" />
          <Button
            type="button"
            className="w-full"
            data-testid="abrirTemporada"
            onClick={() => {
              void fetch('/api/grupos/configuracion', {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ seccion: 'temporada', accion: 'abrir', nombre: nombreTemporada }),
              }).then(() => cargar());
            }}
          >
            Abrir temporada
          </Button>
          <ul className="space-y-2" data-testid="listaAdminsGrupo">
            {miembros.map((miembro) => (
              <li key={miembro.jugador_id} className="flex items-center justify-between gap-2 text-sm" data-testid={`miembroConfig-${miembro.jugador_id}`}>
                <span>{nombreMiembro(miembro)}</span>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  data-testid={`cambiarRol-${miembro.jugador_id}`}
                  onClick={() => {
                    void fetch('/api/grupos/configuracion', {
                      method: 'PATCH',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({
                        seccion: 'admin',
                        jugador_id: miembro.jugador_id,
                        rol: miembro.rol === 'admin' ? 'jugador' : 'admin',
                      }),
                    }).then(async (response) => {
                      if (!response.ok) {
                        const payload = await response.json().catch(() => ({}));
                        setError(typeof payload.error === 'string' ? payload.error : 'No se pudo cambiar el rol');
                        return;
                      }
                      await cargar();
                    });
                  }}
                >
                  {miembro.rol === 'admin' ? 'Quitar admin' : 'Hacer admin'}
                </Button>
              </li>
            ))}
          </ul>
          <Input
            data-testid="confirmarArchivarGrupo"
            value={confirmarArchivo}
            onChange={(e) => setConfirmarArchivo(e.target.value)}
            placeholder="Escribe el nombre del grupo para archivarlo"
          />
          <Button
            type="button"
            variant="destructive"
            className="w-full"
            data-testid="archivarGrupo"
            onClick={() => {
              void fetch('/api/grupos/configuracion', {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ seccion: 'archivar', confirmacion: confirmarArchivo }),
              }).then(async (response) => {
                if (!response.ok) {
                  const payload = await response.json().catch(() => ({}));
                  setError(typeof payload.error === 'string' ? payload.error : 'No se pudo archivar');
                  return;
                }
                router.push('/mis-grupos');
              });
            }}
          >
            Archivar grupo
          </Button>
        </CardContent>
      </Card>
    </main>
  );
}
