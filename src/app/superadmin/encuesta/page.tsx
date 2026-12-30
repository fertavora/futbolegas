'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useSesionCuenta } from '@/components/SesionCuenta';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import type { PreguntaConteo } from '@/lib/encuestaResultados';

type TextoLibre = { id: string; texto: string; cuando: string };
type EmailFila = { id: string; email: string; cuando: string };

type Resumen = {
  total: number;
  porRol: PreguntaConteo;
  frecuencia: PreguntaConteo;
  tamano: PreguntaConteo;
  organizacion: PreguntaConteo;
  util: PreguntaConteo;
  precioBarato: PreguntaConteo;
  precioCaro: PreguntaConteo;
  precioDemasiadoCaro: PreguntaConteo;
  creariaGrupo: PreguntaConteo;
  organizadorPagaria: PreguntaConteo;
  organizacionOtra: TextoLibre[];
  creariaPorque: TextoLibre[];
  pagariaPorque: TextoLibre[];
  mejoras: TextoLibre[];
  emails: EmailFila[];
  emailsConConsentimiento: number;
};

function Barras({
  titulo,
  testId,
  pregunta,
}: {
  titulo: string;
  testId: string;
  pregunta: PreguntaConteo;
}) {
  return (
    <Card data-testid={testId}>
      <CardHeader>
        <CardTitle className="text-base">{titulo}</CardTitle>
        <p className="text-sm text-muted-foreground" data-testid={`${testId}-n`}>
          {pregunta.n} {pregunta.n === 1 ? 'respuesta' : 'respuestas'}
        </p>
      </CardHeader>
      <CardContent className="flex flex-col gap-2">
        {pregunta.opciones.map((opcion) => (
          <div key={opcion.id} data-testid={`${testId}-${opcion.id}`} className="flex flex-col gap-1">
            <div className="flex items-center justify-between gap-2 text-sm">
              <span>{opcion.etiqueta}</span>
              <span>{opcion.n} · {opcion.pct}%</span>
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-muted">
              <div className="h-full rounded-full bg-[#125C30]" style={{ width: `${Math.min(opcion.pct, 100)}%` }} />
            </div>
          </div>
        ))}
      </CardContent>
    </Card>
  );
}

function ListaTextos({
  titulo,
  testId,
  items,
}: {
  titulo: string;
  testId: string;
  items: TextoLibre[];
}) {
  return (
    <Card data-testid={testId}>
      <CardHeader>
        <CardTitle className="text-base">{titulo}</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-2">
        {items.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nadie ha escrito nada.</p>
        ) : items.map((item) => (
          <p key={item.id} data-testid={`${testId}-item`} className="rounded-lg border border-border p-3 text-sm">
            {item.texto}
          </p>
        ))}
      </CardContent>
    </Card>
  );
}

export default function SuperadminEncuestaPage() {
  const router = useRouter();
  const { listo, session, isSuperAdmin } = useSesionCuenta();
  const [resumen, setResumen] = useState<Resumen | null>(null);
  const [error, setError] = useState<string | null>(null);

  const cargar = useCallback(async () => {
    const response = await fetch('/api/superadmin/encuesta', { cache: 'no-store' });
    if (response.status === 401 || response.status === 403) {
      router.replace('/');
      return;
    }
    if (!response.ok) {
      setError('No se pudieron cargar los resultados');
      return;
    }
    const payload = await response.json();
    setResumen(payload.resumen ?? null);
  }, [router]);

  useEffect(() => {
    if (!listo) return;
    if (!session) {
      router.replace('/login');
      return;
    }
    if (!isSuperAdmin) {
      router.replace('/');
      return;
    }
    void cargar();
  }, [listo, session, isSuperAdmin, router, cargar]);

  const exportar = async () => {
    const response = await fetch('/api/superadmin/encuesta?formato=csv', { cache: 'no-store' });
    if (!response.ok) {
      setError('No se pudo exportar el CSV');
      return;
    }
    const blob = await response.blob();
    const url = URL.createObjectURL(blob);
    const enlace = document.createElement('a');
    enlace.href = url;
    enlace.download = 'encuesta-futbolegas.csv';
    enlace.click();
    URL.revokeObjectURL(url);
  };

  if (!listo || !isSuperAdmin) {
    return <Skeleton className="m-4 h-40" data-testid="superadminEncuestaCargando" />;
  }

  return (
    <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-4 overflow-y-auto p-4" data-testid="paginaSuperadminEncuesta">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 data-testid="tituloSuperadminEncuesta" className="font-poppins text-xl font-semibold">Resultados de la encuesta</h1>
        <div className="flex gap-2">
          <Button type="button" variant="outline" asChild>
            <Link href="/superadmin" data-testid="volverSuperadmin">Volver al panel</Link>
          </Button>
          <Button type="button" data-testid="botonExportarCsvEncuesta" onClick={() => void exportar()}>
            Exportar CSV
          </Button>
        </div>
      </div>
      {error ? <p data-testid="superadminEncuestaError" className="text-sm text-destructive">{error}</p> : null}
      <div className="grid gap-3 sm:grid-cols-2">
        <Card>
          <CardHeader><CardTitle data-testid="metricaEncuestaTotal">Respuestas</CardTitle></CardHeader>
          <CardContent data-testid="valorEncuestaTotal">{resumen?.total ?? '—'}</CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle data-testid="metricaEncuestaEmails">Emails con consentimiento</CardTitle></CardHeader>
          <CardContent data-testid="valorEncuestaEmails">{resumen?.emailsConConsentimiento ?? '—'}</CardContent>
        </Card>
      </div>

      {resumen ? (
        <>
          <Barras titulo="Rol" testId="barrasRol" pregunta={resumen.porRol} />
          <Barras titulo="¿Cada cuánto juegas pachangas con amigos?" testId="barrasFrecuencia" pregunta={resumen.frecuencia} />
          <Barras titulo="¿Cuántos sois normalmente?" testId="barrasTamano" pregunta={resumen.tamano} />
          <Barras titulo="¿Cómo os organizáis hoy?" testId="barrasOrganizacion" pregunta={resumen.organizacion} />
          <Barras titulo="¿Qué te resultaría más útil?" testId="barrasUtil" pregunta={resumen.util} />
          <Barras titulo="Precio barato" testId="barrasPrecioBarato" pregunta={resumen.precioBarato} />
          <Barras titulo="Precio caro" testId="barrasPrecioCaro" pregunta={resumen.precioCaro} />
          <Barras titulo="Precio demasiado caro" testId="barrasPrecioDemasiado" pregunta={resumen.precioDemasiadoCaro} />
          <Barras titulo="¿Crearías tu grupo?" testId="barrasCrearia" pregunta={resumen.creariaGrupo} />
          <Barras titulo="¿Tu organizador pagaría 30 €/año?" testId="barrasPagaria" pregunta={resumen.organizadorPagaria} />
          <ListaTextos titulo="Otra app" testId="listaOtraApp" items={resumen.organizacionOtra} />
          <ListaTextos titulo="¿Por qué crearías el grupo?" testId="listaPorqueCrearia" items={resumen.creariaPorque} />
          <ListaTextos titulo="¿Por qué pagaría el organizador?" testId="listaPorquePagaria" items={resumen.pagariaPorque} />
          <ListaTextos titulo="Qué echas en falta o mejorarías" testId="listaMejoras" items={resumen.mejoras} />
          <Card data-testid="tablaEmailsEncuesta">
            <CardHeader><CardTitle className="text-base">Emails con consentimiento</CardTitle></CardHeader>
            <CardContent>
              {resumen.emails.length === 0 ? (
                <p className="text-sm text-muted-foreground">No hay emails.</p>
              ) : (
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr>
                      <th className="py-2">Email</th>
                      <th className="py-2">Fecha</th>
                    </tr>
                  </thead>
                  <tbody>
                    {resumen.emails.map((fila) => (
                      <tr key={fila.id} data-testid="filaEmailEncuesta">
                        <td className="py-2" data-testid="emailEncuesta">{fila.email}</td>
                        <td className="py-2">{fila.cuando}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </CardContent>
          </Card>
        </>
      ) : null}
    </main>
  );
}
