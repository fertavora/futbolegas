import { PaginaLegal } from '@/components/PaginaLegal';

export default function Privacidad() {
  return (
    <PaginaLegal
      titulo="Privacidad"
      testIdTitulo="tituloPrivacidad"
      aviso="Texto pendiente. Esta política de privacidad es provisional y se sustituirá por el texto definitivo."
      testIdAviso="privacidadPendiente"
      testIdVolver="volverInicioPrivacidad"
    >
      <p>La web comercial no pide claves de la aplicación. El acceso a los grupos ocurre en la app, con sesión.</p>
      <p>
        La encuesta pública de /encuesta guarda las respuestas de forma anónima.
        Si dejas un email y marcas el consentimiento, lo usamos solo para avisarte
        cuando abramos. Puedes pedir la baja escribiendo a quien gestione Futbolegas.
        No guardamos la IP en claro: solo un hash para limitar envíos repetidos.
      </p>
    </PaginaLegal>
  );
}
