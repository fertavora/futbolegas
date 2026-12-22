import type { NextConfig } from "next";
import 'dotenv/config';
import { patronAlmacenSupabase } from './src/lib/imagenesRemotas';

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
  },
  images: {
    remotePatterns: [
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
