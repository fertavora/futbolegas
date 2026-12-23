import Link from 'next/link';

export default function Privacidad() {
  return (
    <main className="mx-auto flex min-h-screen max-w-2xl flex-col gap-4 px-4 py-10">
      <p className="text-sm text-muted-foreground">
        <Link href="/" data-testid="volverInicioPrivacidad">Volver al inicio</Link>
      </p>
      <h1 data-testid="tituloPrivacidad" className="text-3xl">Privacidad</h1>
      <p data-testid="privacidadPendiente" className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950">
        Texto pendiente. Esta política de privacidad es provisional y se sustituirá por el texto definitivo.
      </p>
      <p className="text-sm text-muted-foreground">
        La web comercial no pide claves de la aplicación. El acceso a los grupos ocurre en la app, con sesión.
      </p>
    </main>
  );
}
