import Image from 'next/image';
import Link from 'next/link';
import { BotonCrearGrupo, BotonProbarDemo, BotonVerDemo } from '@/components/Botones';
import { Movil } from '@/components/Movil';
import { registroCerrado } from '@/lib/registroCerrado';

const FUNCIONES = [
  {
    titulo: 'Crea el grupo',
    texto: 'Configura el día, la hora y las camisetas. El grupo queda listo para convocar.',
    captura: '/capturas/crear-grupo.png',
    alt: 'Pantalla para crear un grupo y configurar día, hora y camisetas',
    testId: 'capturaCrearGrupo',
  },
  {
    titulo: 'Invita a tus jugadores',
    texto: 'Comparte el enlace reutilizable del grupo. Cada persona entra con su cuenta y se une.',
    captura: '/capturas/invitar.png',
    alt: 'Pantalla con el enlace reutilizable para invitar jugadores',
    testId: 'capturaInvitar',
  },
  {
    titulo: 'Partidos y equipos',
    texto: 'Los jugadores se apuntan y el grupo arma los equipos del próximo partido.',
    captura: '/capturas/proximo-partido.png',
    alt: 'Pantalla del próximo partido con jugadores apuntados',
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
  const cerrado = registroCerrado();

  return (
    <div className="min-h-screen bg-fondo text-tinta">
      <header className="sticky top-0 z-20 bg-verde-oscuro text-white">
        <div className="mx-auto flex h-[72px] max-w-sitio items-center justify-between gap-4 px-4">
          <a href="#inicio" data-testid="logoWeb" className="flex min-w-0 items-center gap-2">
            <Image src="/futbolegas-logo.png" alt="Futbolegas" width={36} height={36} className="rounded-full" priority />
            <span className="truncate font-poppins text-sm font-bold uppercase tracking-wide">Futbolegas</span>
          </a>
          <nav className="hidden items-center gap-6 text-sm md:flex" aria-label="Secciones">
            <a href="#funciones" data-testid="enlaceFunciones" className="text-white/80 hover:text-white">Funciones</a>
            <a href="#como-funciona" data-testid="enlaceComoFunciona" className="text-white/80 hover:text-white">Cómo funciona</a>
            <a href="#preguntas" data-testid="enlacePreguntas" className="text-white/80 hover:text-white">Preguntas</a>
          </nav>
          <div className="flex items-center gap-2">
            {cerrado ? (
              <BotonProbarDemo testId="botonProbarDemoCabecera" />
            ) : (
              <>
                <BotonVerDemo testId="botonVerDemoCabecera" className="hidden md:inline-flex" />
                <BotonCrearGrupo testId="botonCrearGrupoCabecera" />
              </>
            )}
          </div>
        </div>
      </header>

      <main>
        <section id="inicio" data-testid="seccionPortada" className="bg-verde-oscuro text-white">
          <div className="mx-auto grid max-w-sitio gap-10 px-4 py-12 md:grid-cols-2 md:items-center md:py-16">
            <div className="flex flex-col gap-5">
              <p data-testid="etiquetaPortada" className="w-fit rounded-full bg-white/10 px-3 py-1 text-sm text-dorado">
                Para grupos de fútbol
              </p>
              <h1 data-testid="tituloPortada" className="text-4xl leading-tight md:text-5xl">
                Organiza tu grupo de fútbol
              </h1>
              <p data-testid="subtituloPortada" className="max-w-xl text-base text-white/80 md:text-lg">
                Partidos, inscripciones, equipos y clasificación en un solo sitio. Desde el móvil, sin instalar nada.
              </p>
              <div className="flex flex-col gap-3 sm:flex-row">
                {cerrado ? (
                  <BotonProbarDemo testId="botonProbarDemo" />
                ) : (
                  <>
                    <BotonVerDemo testId="botonVerDemo" />
                    <BotonCrearGrupo testId="botonCrearGrupo" />
                  </>
                )}
              </div>
              <p data-testid="notaDemoPortada" className="text-sm text-white/70">
                La demo abre un grupo de ejemplo. No hace falta cuenta.
              </p>
              {cerrado ? (
                <p data-testid="notaCuentasPronto" className="text-sm text-white/70">
                  Las cuentas nuevas abren pronto.
                </p>
              ) : null}
            </div>
            <div className="relative mx-auto hidden h-[540px] w-full max-w-[460px] md:block" data-testid="portadaMoviles">
              <Movil
                src="/capturas/proximo-partido.png"
                alt="Captura del próximo partido en el móvil"
                testId="capturaPortada"
                className="absolute left-0 top-10"
              />
              <Movil
                src="/capturas/clasificacion.png"
                alt="Captura de la clasificación en el móvil"
                testId="capturaPortadaClasificacion"
                className="absolute right-0 top-0"
              />
            </div>
            <div className="md:hidden">
              <Movil
                src="/capturas/proximo-partido.png"
                alt="Captura del próximo partido en el móvil"
                testId="capturaPortadaMovil"
              />
            </div>
          </div>
        </section>

        <section id="funciones" data-testid="seccionFunciones" className="bg-white">
          <div className="mx-auto flex max-w-sitio flex-col gap-12 px-4 py-16">
            <h2 className="text-3xl">Todo el grupo, en el mismo sitio</h2>
            {FUNCIONES.map((funcion, indice) => {
              const invertida = indice % 2 === 1;
              return (
                <article
                  key={funcion.titulo}
                  className={`grid items-center gap-8 md:grid-cols-2 ${invertida ? 'md:[&>*:first-child]:order-2' : ''}`}
                >
                  <div className="flex flex-col gap-3">
                    <h3 className="text-2xl">{funcion.titulo}</h3>
                    <p className="text-secundario">{funcion.texto}</p>
                  </div>
                  <div className="rounded-[24px] bg-panel px-6 py-8">
                    <Movil src={funcion.captura} alt={funcion.alt} testId={funcion.testId} />
                  </div>
                </article>
              );
            })}
          </div>
        </section>

        <section id="como-funciona" data-testid="seccionComoFunciona" className="bg-fondo">
          <div className="mx-auto max-w-sitio px-4 py-16">
            <h2 className="text-3xl">En tres pasos estáis jugando</h2>
            <ol className="mt-8 grid gap-4 md:grid-cols-3">
              {PASOS.map((paso, indice) => (
                <li key={paso.titulo} className="rounded-[16px] bg-white p-6 shadow-sm">
                  <span className="inline-flex h-10 w-10 items-center justify-center rounded-full bg-verde text-sm font-bold text-white">
                    {indice + 1}
                  </span>
                  <h3 className="mt-4 text-xl">{paso.titulo}</h3>
                  <p className="mt-2 text-sm text-secundario">{paso.texto}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section id="demo" data-testid="seccionDemo" className="bg-verde-oscuro text-white">
          <div className="mx-auto flex max-w-sitio flex-col items-start gap-5 px-4 py-16">
            <h2 className="text-3xl">
              {cerrado ? 'Míralo en un grupo de ejemplo' : 'Míralo antes de crear tu grupo'}
            </h2>
            <p className="max-w-2xl text-white/80">
              Entra en un grupo de ejemplo y recorre partidos, plantilla y clasificación.
            </p>
            <BotonVerDemo
              testId="botonVerDemoSeccion"
              etiqueta={cerrado ? 'Probar la demo' : 'Ver la demo'}
            />
          </div>
        </section>

        <section id="preguntas" data-testid="seccionPreguntas" className="bg-white">
          <div className="mx-auto max-w-sitio px-4 py-16">
            <h2 className="text-3xl">Antes de empezar</h2>
            <div className="mt-8 flex flex-col gap-3">
              {PREGUNTAS.map((item) => (
                <details key={item.pregunta} className="rounded-[12px] border border-[#E4E4E7] bg-fondo p-4">
                  <summary className="cursor-pointer font-medium">{item.pregunta}</summary>
                  <p className="mt-2 text-sm text-secundario">{item.respuesta}</p>
                </details>
              ))}
            </div>
          </div>
        </section>

        <section data-testid="seccionCierre" className="bg-verde px-4 py-16 text-white">
          <div className="mx-auto flex max-w-sitio flex-col gap-5">
            <h2 className="text-3xl">Empieza con tu grupo</h2>
            <p className="text-white/80">
              {cerrado ? 'Mira primero la demo.' : 'Crea el grupo o mira primero la demo.'}
            </p>
            <div className="flex flex-col gap-3 sm:flex-row">
              {cerrado ? (
                <BotonProbarDemo testId="botonProbarDemoCierre" />
              ) : (
                <>
                  <BotonVerDemo testId="botonVerDemoCierre" />
                  <BotonCrearGrupo testId="botonCrearGrupoCierre" />
                </>
              )}
            </div>
          </div>
        </section>
      </main>

      <footer data-testid="pieWeb" className="bg-verde-oscuro px-4 py-8 text-white">
        <div className="mx-auto flex max-w-sitio flex-col gap-3 text-sm text-white/80 sm:flex-row sm:items-center sm:justify-between">
          <p>Futbolegas</p>
          <nav className="flex flex-wrap gap-4" aria-label="Legal">
            <Link href="/aviso-legal" data-testid="enlaceAvisoLegal" className="hover:text-white">Aviso legal</Link>
            <Link href="/privacidad" data-testid="enlacePrivacidad" className="hover:text-white">Privacidad</Link>
            <Link href="/cookies" data-testid="enlaceCookies" className="hover:text-white">Cookies</Link>
          </nav>
        </div>
      </footer>
    </div>
  );
}
