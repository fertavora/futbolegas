'use client';

import { useState } from 'react';
import Image from 'next/image';
import { bordeCamiseta, colorEquipo, rutaCamiseta } from '@/lib/colorEquipo';

// Misma caja que los PNG (327×401) y el mismo encaje: arriba y centrada.
const VIEWBOX = '0 0 327 401';
// Silueta medida sobre public/naranja.png, un poco metida para que el trazo no se recorte.
const SILUETA =
  'M145 14 L193 14 C230 22 262 36 284 52 C298 72 308 110 311 148 C312 160 290 166 256 166 L250 280 C248 340 258 370 266 378 C250 388 200 390 164 390 C110 390 78 386 67 378 C74 360 80 340 80 280 L77 166 C48 166 22 162 16 150 C12 130 20 90 36 64 C52 42 90 24 121 18 C130 14 138 14 145 14 Z';

export default function CamisetaEquipo({
  nombre,
  color,
  camiseta,
  size = 18,
}: {
  nombre: string;
  color?: string | null;
  camiseta?: string | null;
  size?: number;
}) {
  const png = rutaCamiseta(camiseta);
  const [roto, setRoto] = useState(false);
  if (png && !roto) {
    return (
      <Image
        src={png}
        alt=""
        width={size}
        height={size}
        data-testid="camiseta-equipo"
        data-src={png}
        data-equipo={nombre}
        aria-hidden
        onError={() => setRoto(true)}
        className="object-contain object-top"
        style={{ width: size, height: size }}
      />
    );
  }

  const relleno = colorEquipo(color);
  const trazo = bordeCamiseta(color);
  return (
    <svg
      data-testid="camiseta-equipo"
      data-color={relleno}
      data-borde={trazo}
      data-equipo={nombre}
      width={size}
      height={size}
      viewBox={VIEWBOX}
      preserveAspectRatio="xMidYMin meet"
      aria-hidden
      focusable="false"
    >
      <path
        fill={relleno}
        stroke={trazo}
        strokeWidth="1.5"
        vectorEffect="non-scaling-stroke"
        strokeLinejoin="round"
        d={SILUETA}
      />
    </svg>
  );
}
