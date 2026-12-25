import { PaginaLegal } from '@/components/PaginaLegal';

export default function AvisoLegal() {
  return (
    <PaginaLegal
      titulo="Aviso legal"
      testIdTitulo="tituloAvisoLegal"
      aviso="Texto pendiente. Este aviso legal es provisional y se sustituirá por el texto definitivo."
      testIdAviso="avisoLegalPendiente"
      testIdVolver="volverInicioLegal"
    >
      <p>Futbolegas es la aplicación para organizar grupos de fútbol. El dominio futbolegas.app todavía no está publicado.</p>
    </PaginaLegal>
  );
}
