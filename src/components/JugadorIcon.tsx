import { Jugador } from '@/types/Jugador';
import Link from 'next/link';
import JugadorImage from './JugadorImage';
import { useHrefGrupo } from '@/hooks/useHrefGrupo';

export default function JugadorIcon({
  jugador,
  destacado = false,
  anillo = null,
}: {
  jugador: Jugador;
  destacado?: boolean;
  anillo?: string | null;
}) {
  const ring = destacado && anillo ? undefined : 'ring-2 ring-white/80';
  const href = useHrefGrupo();
  return (
      <Link
        href={href(`/jugadorDetalle/${jugador.id}`)}
        data-testid="jugador-campo"
        data-jugador-id={jugador.id}
        data-destacado={destacado ? 'true' : 'false'}
        className="flex min-w-0 w-full max-w-[64px] flex-col items-center"
      >
        <div
          className={`mb-1 size-8 min-[380px]:size-9 overflow-hidden rounded-full bg-white shadow-md ${ring ?? ''}`}
          style={destacado && anillo ? { boxShadow: `0 0 0 3px ${anillo}` } : undefined}
        >
          <JugadorImage
            avatarImage={jugador.avatar_image}
            alt={`Jugador ${jugador.nombre}`}
            width={36}
            height={36}
            className="size-full object-cover"
          />
        </div>
        <div className="max-w-[64px] truncate rounded bg-black/45 px-1.5 py-0.5 text-[10px] leading-tight text-white w-full min-w-0">
          {jugador.nombre}
        </div>
      </Link>
  )
}
