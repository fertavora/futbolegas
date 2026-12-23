import Link from 'next/link';

export function PaginaLegal({
  titulo,
  testIdTitulo,
  aviso,
  testIdAviso,
  children,
  testIdVolver,
}: {
  titulo: string;
  testIdTitulo: string;
  aviso: string;
  testIdAviso: string;
  children: React.ReactNode;
  testIdVolver: string;
}) {
  return (
    <div className="min-h-screen bg-fondo text-tinta">
      <header className="bg-verde-oscuro px-4 py-4 text-white">
        <div className="mx-auto flex max-w-sitio items-center justify-between">
          <Link href="/" className="font-poppins text-sm font-bold uppercase tracking-wide">
            Futbolegas
          </Link>
          <Link href="/" data-testid={testIdVolver} className="text-sm text-white/80 hover:text-white">
            Volver al inicio
          </Link>
        </div>
      </header>
      <main className="mx-auto flex max-w-2xl flex-col gap-4 px-4 py-10">
        <h1 data-testid={testIdTitulo} className="text-3xl">{titulo}</h1>
        <p data-testid={testIdAviso} className="rounded-[12px] border border-dorado/60 bg-[#fff8e1] p-3 text-sm text-verde-oscuro">
          {aviso}
        </p>
        <div className="text-sm text-secundario">{children}</div>
      </main>
    </div>
  );
}
