import CamisetaEquipo from '@/components/CamisetaEquipo';
import JugadorIcon from '@/components/JugadorIcon';
import { lineasDelCampo } from '@/lib/campoPartido';
import { colorTexto } from '@/lib/colorEquipo';
import type { Jugador } from '@/types/Jugador';

function MitadCampo({
  mitad,
  lineas,
  destacadoId,
  anillo,
}: {
  mitad: '1' | '2';
  lineas: Jugador[][];
  destacadoId: number | null;
  anillo: string | null;
}) {
  return (
    <div
      data-testid="campo-mitad"
      data-mitad={mitad}
      className="flex min-h-0 flex-col justify-evenly px-3 py-2"
    >
      {lineas.map((linea) => (
        <div
          key={linea.map((jugador) => jugador.id).join('-')}
          data-testid="linea-campo"
          className="flex min-w-0 items-center justify-evenly"
        >
          {linea.map((jugador) => (
            <JugadorIcon
              key={jugador.id}
              jugador={jugador}
              destacado={jugador.id === destacadoId}
              anillo={jugador.id === destacadoId ? anillo : null}
            />
          ))}
        </div>
      ))}
    </div>
  );
}

export default function CampoPartido({
  equipo1Id,
  equipo2Id,
  equipo1Nombre,
  equipo2Nombre,
  equipo1Color,
  equipo1Camiseta,
  equipo2Color,
  equipo2Camiseta,
  jugadores1,
  jugadores2,
  destacadoId = null,
  anillo = null,
}: {
  equipo1Id: number;
  equipo2Id: number;
  equipo1Nombre: string;
  equipo2Nombre: string;
  equipo1Color?: string | null;
  equipo1Camiseta?: string | null;
  equipo2Color?: string | null;
  equipo2Camiseta?: string | null;
  jugadores1: Jugador[];
  jugadores2: Jugador[];
  destacadoId?: number | null;
  anillo?: string | null;
}) {
  const lineas1 = lineasDelCampo(jugadores1, false);
  const lineas2 = lineasDelCampo(jugadores2, true);

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-1.5" data-testid="campo-equipo" data-equipo-id={equipo1Id}>
        <CamisetaEquipo nombre={equipo1Nombre} color={equipo1Color} camiseta={equipo1Camiseta} size={16} />
        <p className="text-xs font-semibold" style={{ color: colorTexto(equipo1Color) }}>{equipo1Nombre}</p>
      </div>
      <div
        data-testid="campo"
        className="relative mx-auto aspect-[7/11] min-h-[560px] w-full max-w-md overflow-hidden rounded-lg"
        style={{
          background: 'linear-gradient(180deg, #1a5f3a 0%, #2d7a4f 50%, #1a5f3a 100%)',
          boxShadow: 'inset 0 0 50px rgba(0,0,0,0.3)',
        }}
      >
        <div className="absolute inset-0">
          <div className="absolute inset-2 border-2 border-white/70"></div>
          <div className="absolute top-1/2 left-2 right-2 h-0.5 -translate-y-1/2 bg-white/70"></div>
          <div className="absolute top-1/2 left-1/2 h-20 w-20 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white/70"></div>
          <div className="absolute top-1/2 left-1/2 h-2 w-2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white/70"></div>
          <div className="absolute top-2 left-1/2 h-16 w-24 -translate-x-1/2 border-2 border-t-0 border-white/70"></div>
          <div className="absolute top-2 left-1/2 h-8 w-12 -translate-x-1/2 border-2 border-t-0 border-white/70"></div>
          <div className="absolute bottom-2 left-1/2 h-16 w-24 -translate-x-1/2 border-2 border-b-0 border-white/70"></div>
          <div className="absolute bottom-2 left-1/2 h-8 w-12 -translate-x-1/2 border-2 border-b-0 border-white/70"></div>
        </div>
        <div className="absolute inset-0 grid grid-rows-2">
          <MitadCampo mitad="1" lineas={lineas1} destacadoId={destacadoId} anillo={anillo} />
          <MitadCampo mitad="2" lineas={lineas2} destacadoId={destacadoId} anillo={anillo} />
        </div>
      </div>
      <div className="flex items-center justify-end gap-1.5" data-testid="campo-equipo" data-equipo-id={equipo2Id}>
        <p className="text-xs font-semibold" style={{ color: colorTexto(equipo2Color) }}>{equipo2Nombre}</p>
        <CamisetaEquipo nombre={equipo2Nombre} color={equipo2Color} camiseta={equipo2Camiseta} size={16} />
      </div>
    </div>
  );
}
