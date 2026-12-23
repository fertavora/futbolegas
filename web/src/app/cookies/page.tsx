import Link from 'next/link';

export default function Cookies() {
  return (
    <main className="mx-auto flex min-h-screen max-w-2xl flex-col gap-4 px-4 py-10">
      <p className="text-sm text-muted-foreground">
        <Link href="/" data-testid="volverInicioCookies">Volver al inicio</Link>
      </p>
      <h1 data-testid="tituloCookies" className="text-3xl">Cookies</h1>
      <p data-testid="cookiesPendiente" className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950">
        Texto pendiente. Esta política de cookies es provisional y se sustituirá por el texto definitivo.
      </p>
      <p className="text-sm text-muted-foreground">
        Esta web de presentación no usa cookies de sesión de la aplicación. La demo abre la app, que sí inicia sesión de ejemplo.
      </p>
    </main>
  );
}
