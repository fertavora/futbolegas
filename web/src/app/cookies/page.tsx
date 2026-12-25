import { PaginaLegal } from '@/components/PaginaLegal';

export default function Cookies() {
  return (
    <PaginaLegal
      titulo="Cookies"
      testIdTitulo="tituloCookies"
      aviso="Texto pendiente. Esta política de cookies es provisional y se sustituirá por el texto definitivo."
      testIdAviso="cookiesPendiente"
      testIdVolver="volverInicioCookies"
    >
      <p>Esta web de presentación no usa cookies de sesión de la aplicación. La demo abre la app, que sí inicia sesión de ejemplo.</p>
    </PaginaLegal>
  );
}
