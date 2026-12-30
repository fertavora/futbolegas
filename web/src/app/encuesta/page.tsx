import { EncuestaCliente } from '@/components/EncuestaCliente';
import { urlDemoApp } from '@/lib/urls';

export const metadata = {
  title: 'Encuesta · Futbolegas',
  description: 'Cuéntanos cómo organizáis las pachangas. Dura 2 minutos.',
};

export default function EncuestaPage() {
  const siteKey = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY?.trim() || '';
  const secret = process.env.TURNSTILE_SECRET_KEY?.trim() || '';
  return (
    <EncuestaCliente
      urlDemo={urlDemoApp()}
      turnstileSiteKey={siteKey && secret ? siteKey : ''}
    />
  );
}
