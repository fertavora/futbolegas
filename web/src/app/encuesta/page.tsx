import { EncuestaCliente } from '@/components/EncuestaCliente';
import { turnstileSiteKeyPublica } from '@/lib/turnstile';
import { urlDemoApp } from '@/lib/urls';

export const metadata = {
  title: 'Encuesta · Futbolegas',
  description: 'Cuéntanos cómo organizáis las pachangas. Dura 2 minutos.',
};

export default function EncuestaPage() {
  return (
    <EncuestaCliente
      urlDemo={urlDemoApp()}
      turnstileSiteKey={turnstileSiteKeyPublica()}
    />
  );
}
