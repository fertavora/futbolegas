'use client';
import { use, useCallback, useEffect, useState } from "react";
import dayjs from 'dayjs';
import * as es from 'dayjs/locale/es';
import { UserGroupIcon } from '@heroicons/react/24/outline';

import CampoPartido from '@/components/CampoPartido';
import SkeletonPartidoDetalle from '@/components/SkeletonPartidoDetalle';

import { SupabasePartidoAlineacionesResponse } from "@/types/SupabasePartidoAlineacionesResponse";
import { Alineacion } from "@/types/Alineacion";
import MarcadorPartido from "@/components/MarcadorPartido";
import { tieneResultadoGuardado } from "@/lib/marcadorPartido";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import DialogGuardarResultado from "@/components/DialogGuardarResultado";
import ComentariosPartido from "@/components/ComentariosPartido";
import InscripcionPartido from "@/components/InscripcionPartido";
import { useRouter } from 'next/navigation';
import { useSesionCuenta } from '@/components/SesionCuenta';
import { useGrupoOpcional } from '@/components/GrupoContexto';
import { puedeEditarGrupo } from '@/lib/grupo';
import FilaCampoPartido from '@/components/FilaCampoPartido';
import { useHrefGrupo } from '@/hooks/useHrefGrupo';

dayjs.locale(es);

export default function PartidoDetalle({ params }: {params: Promise<{ id: string }>}) {
  const router = useRouter();
  const href = useHrefGrupo();
  const [apiResponse, setApiResponse] = useState<SupabasePartidoAlineacionesResponse | null>(null);
  const [alineacionBlanco, setAlineacionBlanco] = useState<Alineacion[]>([]);
  const [alineacionNaranja, setAlineacionNaranja] = useState<Alineacion[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [isDialogGuardarResultadoOpen, setIsDialogGuardarResultadoOpen] = useState(false);
  const { listo: authResuelta } = useSesionCuenta();
  const isAdmin = puedeEditarGrupo(useGrupoOpcional());

  const handleOpenDialogGuardarResultado = () => setIsDialogGuardarResultadoOpen(true);
  const handleCloseDialogGuardarResultado = () => {
    setIsDialogGuardarResultadoOpen(false);
    fetchData();
  };
  const { id } = use(params);

  const fetchData = useCallback(async () => {
    try {
      const response = await fetch(`/api/partidos/${id}/alineaciones`, { cache: 'no-store'});

      if (!response.ok) {
        throw new Error("Network response was not ok");
      }

      const responseData = await response.json()
      setApiResponse(responseData);

      if (!responseData?.data?.alineaciones || !Array.isArray(responseData.data.alineaciones)) {
        console.error('Invalid alineaciones data received from API');
        setAlineacionBlanco([]);
        setAlineacionNaranja([]);
        return;
      }

      const blancoPlayers = responseData.data.alineaciones
        .filter((alineacion: Alineacion) => alineacion.equipo?.id === responseData.data.partido.equipo1.id)
        .sort((a: Alineacion, b: Alineacion) => a.jugador.dorsal - b.jugador.dorsal);

      const naranjaPlayers = responseData.data.alineaciones
        .filter((alineacion: Alineacion) => alineacion.equipo?.id === responseData.data.partido.equipo2.id)
        .sort((a: Alineacion, b: Alineacion) => a.jugador.dorsal - b.jugador.dorsal);

      setAlineacionBlanco(blancoPlayers);
      setAlineacionNaranja(naranjaPlayers);
    } catch (error) {
      console.log(error);
    } finally {
      setLoading(false);
    }
  }, [id]);

  const goToArmar = (partidoId: number) => {
    router.push(href(`/armarEquipos/${partidoId}`));
  }

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const jugado = tieneResultadoGuardado(
    apiResponse?.data.partido.equipo1_goles,
    apiResponse?.data.partido.equipo2_goles,
  );
  const tieneEquipos = alineacionBlanco.length > 0 && alineacionNaranja.length > 0;

  return (
    <main
      data-testid="partido-detalle"
      data-jugado={jugado ? 'true' : 'false'}
      data-auth-resuelta={authResuelta ? 'true' : 'false'}
      className="mx-auto flex w-full max-w-md flex-1 flex-col gap-4 overflow-y-auto p-4"
    >
      { !loading && apiResponse ? (
        <MarcadorPartido
          fecha={apiResponse.data.partido.fecha}
          temporada={apiResponse.data.partido.temporada?.nombre}
          equipo1={apiResponse.data.partido.equipo1.nombre}
          equipo1Color={apiResponse.data.partido.equipo1.color}
          equipo1Camiseta={apiResponse.data.partido.equipo1.camiseta}
          equipo2={apiResponse.data.partido.equipo2.nombre}
          equipo2Color={apiResponse.data.partido.equipo2.color}
          equipo2Camiseta={apiResponse.data.partido.equipo2.camiseta}
          goles1={apiResponse.data.partido.equipo1_goles}
          goles2={apiResponse.data.partido.equipo2_goles}
        />
      ) : null}
      { !loading && apiResponse ? (
        <FilaCampoPartido campo={apiResponse.data.partido.campo} />
      ) : null}
      { !loading && apiResponse && !jugado && !tieneEquipos ? (
        <InscripcionPartido
          partidoId={apiResponse.data.partido.id}
          fecha={apiResponse.data.partido.fecha}
          temporadaNombre={apiResponse.data.partido.temporada?.nombre}
          alineaciones={apiResponse.data.alineaciones}
          onChanged={fetchData}
        />
      ) : null}
      { loading ? ( <SkeletonPartidoDetalle/> ) : apiResponse && tieneEquipos ? (
        <Card>
          <CardHeader className="items-center pb-2">
            <CardTitle className="font-poppins text-lg">Resumen Partido</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            { !jugado && isAdmin && (
              <div className="flex justify-center">
                <Button data-testid="abrir-guardar-resultado" onClick={handleOpenDialogGuardarResultado} variant="secondary">Guardar resultado</Button>
              </div>
            )}
            <CampoPartido
              equipo1Id={apiResponse.data.partido.equipo1.id}
              equipo2Id={apiResponse.data.partido.equipo2.id}
              equipo1Nombre={apiResponse.data.partido.equipo1.nombre}
              equipo2Nombre={apiResponse.data.partido.equipo2.nombre}
              equipo1Color={apiResponse.data.partido.equipo1.color}
              equipo1Camiseta={apiResponse.data.partido.equipo1.camiseta}
              equipo2Color={apiResponse.data.partido.equipo2.color}
              equipo2Camiseta={apiResponse.data.partido.equipo2.camiseta}
              jugadores1={alineacionBlanco.map((fila) => fila.jugador)}
              jugadores2={alineacionNaranja.map((fila) => fila.jugador)}
            />
          </CardContent>
        </Card>
        ) : (
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-center font-poppins text-lg">Resumen Partido</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col items-center gap-3">
            <p className="text-center text-sm text-muted-foreground">No hay equipos!</p>
            {isAdmin && (
              <Button
                data-testid="armar-equipos-button"
                onClick={() => goToArmar(apiResponse!.data.partido.id)}
                variant="secondary"
              >
                <UserGroupIcon className="size-5"/><span>Armar equipos</span>
              </Button>
            )}
          </CardContent>
        </Card>
        )
        }
      { !loading && apiResponse && jugado ? (
        <ComentariosPartido partidoId={apiResponse.data.partido.id} />
      ) : null}
      { isDialogGuardarResultadoOpen && (<DialogGuardarResultado partido={apiResponse!.data.partido} onClose={handleCloseDialogGuardarResultado}/>)}
    </main>
  );
}
