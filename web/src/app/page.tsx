import Image from 'next/image';
import Link from 'next/link';
import { Acciones } from '@/components/Acciones';
import { Captura } from '@/components/Captura';
import { urlInicioApp } from '@/lib/urls';

const FUNCIONES = [
  {
    titulo: 'Crea el grupo',
    texto: 'Configura el día, la hora y las camisetas. El grupo queda listo para convocar.',
    captura: '/capturas/crear-grupo.svg',
    alt: 'Pantalla para crear un grupo y configurar día, hora y camisetas',
    testId: 'capturaCrearGrupo',
  },
  {
    titulo: 'Invita jugadores',
    texto: 'Comparte el enlace del grupo. Cada persona entra con su cuenta y se une.',
    captura: '/capturas/invitar.png',
    alt: 'Pantalla para invitar jugadores al grupo',
    testId: 'capturaInvitar',
  },
  {
    titulo: 'Partidos y equipos',
    texto: 'Los jugadores se apuntan y el grupo arma los equipos del próximo partido.',
    captura: '/capturas/proximo-partido.png',
    alt: 'Pantalla del próximo partido con inscripción y equipos',
    testId: 'capturaPartidos',
  },
  {
    titulo: 'Clasificación y temporadas',
    texto: 'Consulta resultados, clasificación y temporadas. Una persona puede estar en varios grupos.',
    captura: '/capturas/clasificacion.png',
    alt: 'Pantalla de clasificación de una temporada',
    testId: 'capturaClasificacion',
  },
] as const;

const PASOS = [
  { titulo: 'Crea tu grupo', texto: 'Ponle nombre y deja el día, la hora y las camisetas.' },
  { titulo: 'Invita a tus jugadores', texto: 'Envía el enlace. Cada uno se une desde el móvil.' },
  { titulo: 'Organizad los partidos', texto: 'Inscripciones, equipos y clasificación en el mismo sitio.' },
] as const;

const PREGUNTAS = [
  {
    pregunta: '¿Hace falta instalarla?',
    respuesta: 'No. Futbolegas se usa en el navegador del móvil. También puedes añadirla a la pantalla de inicio.',
  },
  {
    pregunta: '¿Cómo se invita a jugadores?',
    respuesta: 'El administrador comparte el enlace del grupo. Quien lo abre entra o se registra y se une.',
  },
  {
    pregunta: '¿Se puede usar desde el ordenador?',
    respuesta: 'Sí. Está pensada para el móvil y también funciona en el navegador del ordenador.',
  },
  {
    pregunta: '¿Puedo estar en varios grupos?',
    respuesta: 'Sí. Una misma cuenta puede pertenecer a varios grupos y cambiar de uno a otro.',
  },
  {
    pregunta: '¿La demo usa datos reales?',
    respuesta: 'No. La demo abre un grupo de ejemplo. Los datos son de prueba.',
  },
] as const;

export default function InicioComercial() {
  const inicio = urlInicioApp();

  return (
    <div className="min-h-screen bg-background">
      <header className="sticky top-0 z-20 border-b border-border bg-background/95 backdrop-blur">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 px-4 py-3">
          <a href="#inicio" data-testid="logoWeb" className="flex min-w-0 items-center gap-2">
            <Image src="/futbolegas-logo.png" alt="Futbolegas" width={36} height={36} className="rounded-full" priority />
            <span className="truncate font-poppins text-sm font-bold uppercase tracking-wide">Futbolegas</span>
          </a>
          <nav className="flex flex-wrap items-center gap-3 text-sm" aria-label="Secciones">
            <a href="#funciones" data-testid="enlaceFunciones" className="text-muted-foreground hover:text-foreground">Funciones</a>
            <a href="#como-funciona" data-testid="enlaceComoFunciona" className="text-muted-foreground hover:text-foreground">Cómo funciona</a>
            <a href="#preguntas" data-testid="enlacePreguntas" className="text-muted-foreground hover:text-foreground">Preguntas</a>
          </nav>
          <Acciones compacta />
        </div>
      </header>

      <main>
        <section id="inicio" data-testid="seccionPortada" className="mx-auto grid max-w-5xl gap-8 px-4 py-10 md:grid-cols-2 md:items-center">
          <div className="flex flex-col gap-5">
            <h1 data-testid="tituloPortada" className="text-3xl leading-tight md:text-5xl">
              Organiza tu grupo de fútbol
            </h1>
            <p data-testid="subtituloPortada" className="text-base text-muted-foreground md:text-lg">
              Partidos, inscripciones, equipos y clasificación en un solo sitio.
            </p>
            <Acciones />
          </div>
          <Captura
            src="/capturas/proximo-partido.png"
            alt="Captura del próximo partido en el móvil"
            testId="capturaPortada"
          />
        </section>

        <section id="funciones" data-testid="seccionFunciones" className="border-t border-border bg-muted/40">
          <div className="mx-auto flex max-w-5xl flex-col gap-8 px-4 py-12">
            <h2 className="text-2xl">Funciones</h2>
            <div className="grid gap-8 md:grid-cols-2">
              {FUNCIONES.map((funcion) => (
                <article key={funcion.titulo} className="flex flex-col gap-4 rounded-lg border border-border bg-card p-4">
                  <h3 className="text-lg">{funcion.titulo}</h3>
                  <p className="text-sm text-muted-foreground">{funcion.texto}</p>
                  <Captura src={funcion.captura} alt={funcion.alt} testId={funcion.testId} />
                </article>
              ))}
            </div>
          </div>
        </section>

        <section id="como-funciona" data-testid="seccionComoFunciona" className="mx-auto max-w-5xl px-4 py-12">
          <h2 className="text-2xl">Cómo funciona</h2>
          <ol className="mt-6 grid gap-4 md:grid-cols-3">
            {PASOS.map((paso, indice) => (
              <li key={paso.titulo} className="rounded-lg border border-border p-4">
                <p className="text-sm font-medium text-muted-foreground">Paso {indice + 1}</p>
                <h3 className="mt-1 text-lg">{paso.titulo}</h3>
                <p className="mt-2 text-sm text-muted-foreground">{paso.texto}</p>
              </li>
            ))}
          </ol>
        </section>

        <section id="demo" data-testid="seccionDemo" className="border-t border-border bg-muted/40">
          <div className="mx-auto grid max-w-5xl gap-8 px-4 py-12 md:grid-cols-2 md:items-center">
            <div className="flex flex-col gap-4">
              <h2 className="text-2xl">Demo</h2>
              <p className="text-sm text-muted-foreground">
                Entra en un grupo de ejemplo y recorre partidos, plantilla y clasificación. Los datos son de prueba.
              </p>
              <a
                href="/demo"
                data-testid="botonVerDemoSeccion"
                className="inline-flex min-h-12 w-fit items-center justify-center rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground"
              >
                Ver la demo
              </a>
            </div>
            <Captura
              src="/capturas/proximo-partido.png"
              alt="Vista previa de la demo en el móvil"
              testId="capturaDemo"
            />
          </div>
        </section>

        <section id="preguntas" data-testid="seccionPreguntas" className="mx-auto max-w-5xl px-4 py-12">
          <h2 className="text-2xl">Preguntas</h2>
          <div className="mt-6 flex flex-col gap-3">
            {PREGUNTAS.map((item) => (
              <details key={item.pregunta} className="rounded-lg border border-border p-4">
                <summary className="cursor-pointer font-medium">{item.pregunta}</summary>
                <p className="mt-2 text-sm text-muted-foreground">{item.respuesta}</p>
              </details>
            ))}
          </div>
        </section>

        <section data-testid="seccionCierre" className="border-t border-border bg-primary px-4 py-12 text-primary-foreground">
          <div className="mx-auto flex max-w-5xl flex-col gap-5">
            <h2 className="text-2xl">Empieza con tu grupo</h2>
            <p className="text-sm text-primary-foreground/80">Crea el grupo o mira primero la demo.</p>
            <div className="flex w-full flex-col gap-3 sm:flex-row">
              <a
                href="/demo"
                data-testid="botonVerDemoCierre"
                className="inline-flex min-h-12 items-center justify-center rounded-lg border border-primary-foreground/30 px-4 text-sm font-medium"
              >
                Ver la demo
              </a>
              <a
                href={inicio}
                data-testid="botonEmpezarCierre"
                className="inline-flex min-h-12 items-center justify-center rounded-lg bg-primary-foreground px-4 text-sm font-medium text-primary"
              >
                Empezar
              </a>
            </div>
          </div>
        </section>
      </main>

      <footer data-testid="pieWeb" className="border-t border-border px-4 py-6">
        <div className="mx-auto flex max-w-5xl flex-col gap-3 text-sm text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
          <p>Futbolegas</p>
          <nav className="flex flex-wrap gap-4" aria-label="Legal">
            <Link href="/aviso-legal" data-testid="enlaceAvisoLegal">Aviso legal</Link>
            <Link href="/privacidad" data-testid="enlacePrivacidad">Privacidad</Link>
            <Link href="/cookies" data-testid="enlaceCookies">Cookies</Link>
          </nav>
        </div>
      </footer>
    </div>
  );
}
