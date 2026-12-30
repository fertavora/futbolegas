import { urlMapaEmbebido } from '@/lib/camposGrupo';

export default function MapaCampo({
  lat,
  lng,
  titulo,
  altura = 200,
  testId,
  iframeTestId,
}: {
  lat: number;
  lng: number;
  titulo: string;
  altura?: number;
  testId: string;
  iframeTestId: string;
}) {
  const src = urlMapaEmbebido({ lat, lng });
  if (!src) return null;

  return (
    <div
      className="w-full overflow-hidden rounded-xl border border-border"
      style={{ height: altura }}
      data-testid={testId}
    >
      <iframe
        title={titulo}
        src={src}
        className="block h-full w-full border-0"
        loading="lazy"
        referrerPolicy="no-referrer-when-downgrade"
        data-testid={iframeTestId}
      />
    </div>
  );
}
