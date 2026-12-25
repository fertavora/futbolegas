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
    </PaginaLegal>
  );
}
