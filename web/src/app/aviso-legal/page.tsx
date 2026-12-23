import Link from 'next/link';

export default function AvisoLegal() {
  return (
    <main className="mx-auto flex min-h-screen max-w-2xl flex-col gap-4 px-4 py-10">
      <p className="text-sm text-muted-foreground">
        <Link href="/" data-testid="volverInicioLegal">Volver al inicio</Link>
      </p>
      <h1 data-testid="tituloAvisoLegal" className="text-3xl">Aviso legal</h1>
      <p data-testid="avisoLegalPendiente" className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950">
        Texto pendiente. Este aviso legal es provisional y se sustituirá por el texto definitivo.
      </p>
      <p className="text-sm text-muted-foreground">
        Futbolegas es la aplicación para organizar grupos de fútbol. El dominio futbolegas.app todavía no está publicado.
      </p>
    </main>
  );
}
