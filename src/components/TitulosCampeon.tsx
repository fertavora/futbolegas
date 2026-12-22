'use client';

import { useId } from 'react';
import { estrellasSobreAvatar, pillsCampeon, type TituloCampeon } from '@/lib/titulosCampeon';

const TRAZO_ESTRELLA =
  'M12 1.6 14.9 8.1 21.8 8.7 16.5 13.4 18.1 20.2 12 16.6 5.9 20.2 7.5 13.4 2.2 8.7 9.1 8.1Z';

const pillClass =
  'inline-flex items-center rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-900 dark:bg-amber-500/15 dark:text-amber-300';

function EstrellaCampeon({ delayMs }: { delayMs: number }) {
  const uid = useId().replace(/:/g, '');
  const relleno = `estrella-relleno-${uid}`;
  const brillo = `estrella-brillo-${uid}`;
  const recorte = `estrella-recorte-${uid}`;

  return (
    <svg
      data-testid="jugador-estrella"
      width={18}
      height={18}
      viewBox="0 0 24 24"
      aria-hidden="true"
      className="shrink-0 dark:drop-shadow-[0_0_6px_rgb(251_191_36/0.55)]"
    >
      <defs>
        <linearGradient id={relleno} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#FDE68A" />
          <stop offset="50%" stopColor="#F59E0B" />
          <stop offset="100%" stopColor="#B45309" />
        </linearGradient>
        <linearGradient id={brillo} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#ffffff" stopOpacity="0" />
          <stop offset="50%" stopColor="#ffffff" stopOpacity="0.7" />
          <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
        </linearGradient>
        <clipPath id={recorte}>
          <path d={TRAZO_ESTRELLA} />
        </clipPath>
      </defs>
      <path
        d={TRAZO_ESTRELLA}
        fill={`url(#${relleno})`}
        stroke="#92400E"
        strokeWidth="1"
        strokeLinejoin="round"
        vectorEffect="non-scaling-stroke"
      />
      <g clipPath={`url(#${recorte})`}>
        <rect
          className="estrella-destello motion-reduce:hidden"
          x="-12"
          y="-6"
          width="10"
          height="36"
          fill={`url(#${brillo})`}
          style={{ animationDelay: `${delayMs}ms` }}
        />
      </g>
    </svg>
  );
}

export function EstrellasCampeon({ total }: { total: number }) {
  const presentación = estrellasSobreAvatar(total);
  if (presentación.estrellas === 0) return null;

  return (
    <div
      data-testid="jugador-estrellas"
      aria-label={presentación.etiqueta}
      className="mb-1 flex items-center justify-center gap-[2px]"
    >
      {Array.from({ length: presentación.estrellas }, (_, indice) => (
        <EstrellaCampeon key={indice} delayMs={400 + indice * 120} />
      ))}
      {presentación.marca ? (
        <span
          data-testid="jugador-estrellas-cuenta"
          aria-hidden="true"
          className="text-xs font-semibold leading-none text-amber-800 dark:text-amber-200"
        >
          {presentación.marca}
        </span>
      ) : null}
    </div>
  );
}

export function TitulosCampeon({ titulos }: { titulos: readonly TituloCampeon[] }) {
  const pills = pillsCampeon(titulos);
  if (pills.length === 0) return null;

  return (
    <ul
      data-testid="jugador-titulos"
      className="mt-2 flex w-full flex-wrap justify-center gap-1.5"
      aria-label="Títulos de campeón"
    >
      {pills.map((pill, index) => (
        <li key={`${pill.ariaLabel}-${index}`}>
          <span data-testid="jugador-titulo" aria-label={pill.ariaLabel} className={pillClass}>
            {pill.texto}
          </span>
        </li>
      ))}
    </ul>
  );
}
