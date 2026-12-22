import type { NextConfig } from "next";
import 'dotenv/config';
import { patronAlmacenSupabase } from './src/lib/imagenesRemotas';

// Fotos de public/jugadores solo en el build de producción de Vercel.
// VERCEL_ENV lo define Vercel. Local, la imagen de QA y los previews quedan en '0'.
// Opt-in: cualquier otro valor sigue sirviendo el retrato dummy.
const fotosReales = process.env.VERCEL_ENV === 'production' ? '1' : '0';
// El job de Playwright del PR lo pone a '1' para no llamar a randomuser.me.
// QA, el dev local y producción no lo definen: queda en '0'.
const avatarEnLogo = process.env.NEXT_PUBLIC_AVATAR_LOGO === '1' ? '1' : '0';

const nextConfig: NextConfig = {
  // Imagen autocontenida para el contenedor de QA (`node server.js`).
  // `next dev` no usa este modo. SUPABASE_INTERNAL_URL no va aquí: la clave
  // `env` la incrustaría en el bundle del cliente y en el build.
  output: 'standalone',
  // web-push es ESM sin default. Si el bundler lo mete en el grafo de la ruta,
  // Next avisa y el envío no llega a ejecutarse. Se carga desde node_modules.
  serverExternalPackages: ['web-push'],
  env: {
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_ANON_KEY: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    // No es un secreto. El cliente lo necesita para no pedir /jugadores/{id}.png
    // fuera de producción. Next lo incrusta en el bundle en el build.
    NEXT_PUBLIC_FOTOS_REALES: fotosReales,
    // Mismo trato: el cliente tiene que ver el valor con el que arrancó el servidor.
    NEXT_PUBLIC_AVATAR_LOGO: avatarEnLogo,
  },
  images: {
    remotePatterns: [
      {
        protocol: 'https',
        hostname: 'randomuser.me',
        pathname: '/api/portraits/**',
      },
      ...patronAlmacenSupabase(process.env.NEXT_PUBLIC_SUPABASE_URL),
    ],
  },
  async headers() {
    return [
      {
        source: '/sw.js',
        headers: [
          { key: 'Cache-Control', value: 'no-cache, no-store, must-revalidate' },
          { key: 'Service-Worker-Allowed', value: '/' },
        ],
      },
      {
        source: '/manifest.webmanifest',
        headers: [
          { key: 'Content-Type', value: 'application/manifest+json; charset=utf-8' },
          { key: 'Cache-Control', value: 'no-cache' },
        ],
      },
    ];
  },
};

export default nextConfig;
