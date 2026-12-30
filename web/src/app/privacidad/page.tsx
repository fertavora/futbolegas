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
        La encuesta pública de /encuesta guarda temporalmente las respuestas en el
        navegador para poder reintentar el envío. Ese borrador se borra cuando el
        envío sale bien. No usamos cookies ni una marca de «ya respondiste».
      </p>
      <p>
        Usamos Cloudflare Turnstile como medida de seguridad frente a envíos
        automáticos. La IP no se guarda en claro: solo un hash, para limitar
        envíos repetidos desde la misma conexión.
      </p>
      <p>
        El email es opcional. Si lo dejas y marcas el consentimiento, solo se usa
        para avisarte del lanzamiento. Puedes pedir la baja escribiendo a quien
        gestione Futbolegas. Si el email ya estaba, nos quedamos con la primera
        respuesta.
      </p>
    </PaginaLegal>
  );
}
