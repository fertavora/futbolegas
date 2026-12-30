import Link from 'next/link';
import { Clock } from 'lucide-react';
import {
  TEXTOS_REGISTRO_CERRADO,
  URL_DEMO_PUBLICA,
  rutaLoginConNext,
} from '@/lib/registroCerrado';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';

export function AvisoRegistroCerrado({
  next,
  mostrarLogin = true,
}: {
  next?: string | null;
  mostrarLogin?: boolean;
}) {
  return (
    <Card data-testid="avisoRegistroCerrado">
      <CardContent className="flex flex-col items-center gap-4 pt-6 text-center">
        <Clock
          aria-hidden="true"
          data-testid="iconoRegistroCerrado"
          className="size-12 text-[#125C30]"
        />
        <h1
          data-testid="tituloRegistroCerrado"
          className="font-poppins text-lg font-semibold text-foreground"
        >
          {TEXTOS_REGISTRO_CERRADO.titulo}
        </h1>
        <p data-testid="textoRegistroCerrado" className="text-sm text-muted-foreground">
          {TEXTOS_REGISTRO_CERRADO.cuerpo}
        </p>
        <Button asChild className="w-full">
          <a href={URL_DEMO_PUBLICA} data-testid="botonProbarDemo">
            {TEXTOS_REGISTRO_CERRADO.botonDemo}
          </a>
        </Button>
        {mostrarLogin ? (
          <Link
            href={rutaLoginConNext(next)}
            data-testid="linkIniciarSesionRegistroCerrado"
            className="text-sm text-muted-foreground underline"
          >
            {TEXTOS_REGISTRO_CERRADO.enlaceLogin}
          </Link>
        ) : null}
      </CardContent>
    </Card>
  );
}
