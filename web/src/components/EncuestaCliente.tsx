'use client';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { TurnstileWidget } from '@/components/TurnstileWidget';
import {
  ERROR_CAPTCHA_PERSONA,
  FRECUENCIAS,
  ORGANIZACION,
  PRECIOS,
  RESPUESTAS_VACIAS,
  ROLES,
  SI_QUIZA_NO,
  SUBPASOS_PRECIO,
  TAMANOS,
  UTILES,
  avanceAutomatico,
  captchaPendiente,
  conPrecioBarato,
  conPrecioCaro,
  pasosDe,
  pasoOpcional,
  payloadDesdeRespuestas,
  precioPorDebajo,
  progresoRestaurado,
  puedeAvanzar,
  type OrganizacionId,
  type PasoId,
  type PrecioId,
  type RespuestasEncuesta,
  type UtilId,
} from '@/lib/encuesta';

const FRASE =
  'Futbolegas: organiza tus pachangas sin equipos fijos. Te apuntas a cada partido, los equipos cambian y compites tú, con temporadas y campeón individual.';

const BOTON =
  'flex min-h-12 w-full items-center justify-center rounded-[12px] px-4 text-base font-medium';
const OPCION =
  'flex min-h-14 w-full items-center rounded-[12px] border px-4 text-left text-base';
const CAMPO =
  'w-full rounded-[12px] border border-[#D4D4D8] bg-white px-3 py-3 text-base text-tinta';

const CLAVE_PROGRESO = 'futbolegas-encuesta-progreso';
const AVISO_LIMITE =
  'Desde esta conexión ya se ha respondido varias veces hoy. Si compartís wifi, prueba con los datos del móvil';

type ProgresoGuardado = {
  fase: 'preguntas';
  indice: number;
  subpasoPrecio?: number;
  respuestas: RespuestasEncuesta;
};

function leerProgreso(): ProgresoGuardado | null {
  try {
    const bruto = sessionStorage.getItem(CLAVE_PROGRESO);
    if (!bruto) return null;
    const dato = JSON.parse(bruto) as ProgresoGuardado;
    if (dato?.fase !== 'preguntas' || typeof dato.indice !== 'number' || !dato.respuestas) return null;
    return dato;
  } catch {
    return null;
  }
}

function borrarProgreso() {
  try {
    sessionStorage.removeItem(CLAVE_PROGRESO);
  } catch {
    // El almacenamiento puede estar bloqueado; el envío no depende de él.
  }
}

function toggle<T extends string>(lista: T[], id: T): T[] {
  return lista.includes(id) ? lista.filter((item) => item !== id) : [...lista, id];
}

export function EncuestaCliente({
  urlDemo,
  turnstileSiteKey,
}: {
  urlDemo: string;
  turnstileSiteKey: string;
}) {
  const [fase, setFase] = useState<'portada' | 'preguntas' | 'gracias' | 'limite'>('portada');
  const [indice, setIndice] = useState(0);
  const [subpasoPrecio, setSubpasoPrecio] = useState(1);
  const [respuestas, setRespuestas] = useState<RespuestasEncuesta>(RESPUESTAS_VACIAS);
  const [comprobando, setComprobando] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [avisoCopia, setAvisoCopia] = useState(false);
  const [turnstileToken, setTurnstileToken] = useState('');
  const [turnstileReset, setTurnstileReset] = useState(0);
  const [captchaFallido, setCaptchaFallido] = useState(false);
  const enviandoRef = useRef(false);
  const avanceTimer = useRef<number | null>(null);
  const captchaActivo = Boolean(turnstileSiteKey);

  useEffect(() => {
    const guardado = leerProgreso();
    if (!guardado) return;
    const restaurado = progresoRestaurado(guardado);
    setRespuestas(restaurado.respuestas);
    setIndice(restaurado.indice);
    setSubpasoPrecio(restaurado.subpasoPrecio);
    setFase('preguntas');
  }, []);

  useEffect(() => {
    if (fase !== 'preguntas') return;
    try {
      sessionStorage.setItem(CLAVE_PROGRESO, JSON.stringify({ fase, indice, subpasoPrecio, respuestas }));
    } catch {
      // Sin almacenamiento se puede seguir; solo se pierde el reintento tras recargar.
    }
  }, [fase, indice, subpasoPrecio, respuestas]);

  const pasos = useMemo(() => pasosDe(respuestas.rol), [respuestas.rol]);
  const paso = pasos[indice] ?? 'frecuencia';
  const total = pasos.length;
  const numero = Math.min(indice + 1, total);
  const esperandoCaptcha = paso === 'email' && captchaPendiente(turnstileSiteKey, turnstileToken);

  useEffect(() => {
    if (paso === 'email') return;
    setTurnstileToken('');
    setCaptchaFallido(false);
  }, [paso]);

  const pedirCaptchaDeNuevo = useCallback(() => {
    setTurnstileToken('');
    setTurnstileReset((n) => n + 1);
  }, []);

  const onTurnstile = useCallback((token: string) => {
    setTurnstileToken(token);
    setCaptchaFallido(false);
    setError((actual) => {
      if (!actual) return actual;
      if (actual === ERROR_CAPTCHA_PERSONA || actual.toLowerCase().includes('captcha')) return null;
      return actual;
    });
  }, []);

  const onTurnstileExpire = useCallback(() => {
    pedirCaptchaDeNuevo();
  }, [pedirCaptchaDeNuevo]);

  const onTurnstileError = useCallback(() => {
    setTurnstileToken('');
    setCaptchaFallido(true);
    setError(ERROR_CAPTCHA_PERSONA);
  }, []);

  const reintentarCaptcha = () => {
    setCaptchaFallido(false);
    setError(null);
    pedirCaptchaDeNuevo();
  };

  const cancelarAvance = () => {
    if (avanceTimer.current != null) {
      window.clearTimeout(avanceTimer.current);
      avanceTimer.current = null;
    }
  };

  const irA = (siguiente: number, subpaso = 1) => {
    cancelarAvance();
    setError(null);
    setIndice(siguiente);
    setSubpasoPrecio(subpaso);
  };

  const enviar = async (datos: RespuestasEncuesta) => {
    if (enviandoRef.current) return;
    if (captchaPendiente(turnstileSiteKey, turnstileToken)) return;
    enviandoRef.current = true;
    setEnviando(true);
    setError(null);
    try {
      const respuesta = await fetch('/api/encuesta', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...payloadDesdeRespuestas(datos) as object,
          turnstileToken,
        }),
      });
      const json = await respuesta.json().catch(() => ({})) as { error?: string };
      if (!respuesta.ok) {
        const mensaje = json.error || 'No se pudo enviar la encuesta';
        setError(mensaje);
        if (captchaActivo) {
          setCaptchaFallido(mensaje.toLowerCase().includes('captcha'));
          pedirCaptchaDeNuevo();
        }
        return;
      }
      borrarProgreso();
      setFase('gracias');
    } catch {
      setError('No se pudo enviar la encuesta');
      if (captchaActivo) pedirCaptchaDeNuevo();
    } finally {
      enviandoRef.current = false;
      setEnviando(false);
    }
  };

  const avanzar = (datos = respuestas) => {
    if (!puedeAvanzar(paso, datos, subpasoPrecio)) {
      setError('Completa esta pregunta para seguir');
      return;
    }
    if (paso === 'precios' && subpasoPrecio < SUBPASOS_PRECIO) {
      cancelarAvance();
      setError(null);
      setSubpasoPrecio((actual) => actual + 1);
      return;
    }
    if (indice >= pasos.length - 1) {
      void enviar(datos);
      return;
    }
    irA(indice + 1);
  };

  const programarAvance = (siguientes: RespuestasEncuesta, desdeSubpaso: number) => {
    cancelarAvance();
    avanceTimer.current = window.setTimeout(() => {
      avanceTimer.current = null;
      if (paso === 'precios' && desdeSubpaso < SUBPASOS_PRECIO) {
        setSubpasoPrecio(desdeSubpaso + 1);
        return;
      }
      if (indice >= pasosDe(siguientes.rol).length - 1) return;
      setIndice((actual) => actual + 1);
      setSubpasoPrecio(1);
    }, 120);
  };

  const elegirUnica = (cambio: Partial<RespuestasEncuesta>) => {
    const siguientes = { ...respuestas, ...cambio };
    setRespuestas(siguientes);
    setError(null);
    if (avanceAutomatico(paso)) programarAvance(siguientes, subpasoPrecio);
  };

  const elegirPrecio = (siguientes: RespuestasEncuesta) => {
    setRespuestas(siguientes);
    setError(null);
    programarAvance(siguientes, subpasoPrecio);
  };

  const empezar = async () => {
    setComprobando(true);
    setError(null);
    try {
      const respuesta = await fetch('/api/encuesta', { cache: 'no-store' });
      const json = await respuesta.json().catch(() => ({})) as { bloqueado?: boolean };
      if (respuesta.ok && json.bloqueado) {
        setFase('limite');
        return;
      }
      setFase('preguntas');
    } catch {
      setFase('preguntas');
    } finally {
      setComprobando(false);
    }
  };

  const compartir = async () => {
    const url = `${window.location.origin}/encuesta`;
    const texto = `Encuesta de Futbolegas (2 minutos): ${url}`;
    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({ title: 'Encuesta Futbolegas', text: texto, url });
        return;
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      setAvisoCopia(true);
    } catch {
      setError('No se pudo copiar el enlace');
    }
  };

  if (fase === 'portada') {
    return (
      <div className="flex min-h-screen flex-col bg-[#F6F5F1] text-tinta">
        <header className="bg-verde-oscuro px-4 py-4 text-white">
          <p className="font-poppins text-base font-bold uppercase tracking-wide">Futbolegas</p>
        </header>
        <main className="mx-auto flex w-full max-w-lg flex-1 flex-col gap-6 px-4 py-8">
          <h1 data-testid="tituloEncuesta" className="text-3xl leading-tight">Encuesta</h1>
          <p data-testid="fraseEncuesta" className="text-base leading-relaxed">{FRASE}</p>
          <p data-testid="duracionEncuesta" className="text-base font-medium text-verde">2 minutos · 9 preguntas</p>
          <button
            type="button"
            data-testid="botonEmpezarEncuesta"
            className={`${BOTON} bg-[#125C30] text-white`}
            disabled={comprobando}
            onClick={() => void empezar()}
          >
            {comprobando ? 'Comprobando…' : 'Empezar'}
          </button>
        </main>
      </div>
    );
  }

  if (fase === 'limite') {
    return (
      <div className="flex min-h-screen flex-col bg-[#F6F5F1] text-tinta">
        <header className="bg-verde-oscuro px-4 py-4 text-white">
          <p className="font-poppins text-base font-bold uppercase tracking-wide">Futbolegas</p>
        </header>
        <main className="mx-auto flex w-full max-w-lg flex-1 flex-col gap-6 px-4 py-8">
          <h1 data-testid="tituloLimiteEncuesta" className="text-3xl leading-tight">Encuesta</h1>
          <p data-testid="avisoLimiteEncuesta" className="text-base leading-relaxed">{AVISO_LIMITE}</p>
        </main>
      </div>
    );
  }

  if (fase === 'gracias') {
    return (
      <div className="flex min-h-screen flex-col bg-[#F6F5F1] text-tinta">
        <header className="bg-verde-oscuro px-4 py-4 text-white">
          <p className="font-poppins text-base font-bold uppercase tracking-wide">Futbolegas</p>
        </header>
        <main className="mx-auto flex w-full max-w-lg flex-1 flex-col gap-5 px-4 py-10">
          <h1 data-testid="tituloGraciasEncuesta" className="text-3xl">¡Gracias!</h1>
          <p className="text-base text-secundario">Tus respuestas nos ayudan a preparar Futbolegas.</p>
          <a
            href={urlDemo}
            data-testid="botonProbarDemoEncuesta"
            className={`${BOTON} bg-[#125C30] text-white`}
          >
            Probar la demo
          </a>
          <button
            type="button"
            data-testid="botonCompartirEncuesta"
            className={`${BOTON} border border-[#125C30] bg-white text-[#125C30]`}
            onClick={() => void compartir()}
          >
            Compartir la encuesta
          </button>
          {avisoCopia ? (
            <p data-testid="avisoEnlaceCopiado" className="text-base text-verde">Enlace copiado</p>
          ) : null}
        </main>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen flex-col bg-[#F6F5F1] text-tinta">
      <header className="sticky top-0 z-10 bg-[#F6F5F1] px-4 pb-3 pt-4">
        <div className="mx-auto flex w-full max-w-lg flex-col gap-2">
          <p data-testid="progresoEncuesta" className="text-base font-medium text-[#125C30]">
            {numero} de {total}
          </p>
          {paso === 'precios' ? (
            <p data-testid="subpasoPrecios" className="text-base text-secundario">
              {subpasoPrecio}/{SUBPASOS_PRECIO}
            </p>
          ) : null}
          <div className="h-2 overflow-hidden rounded-full bg-[#D9E5DC]" aria-hidden>
            <div
              data-testid="barraProgresoEncuesta"
              className="h-full rounded-full bg-[#125C30]"
              style={{ width: `${(numero / total) * 100}%` }}
            />
          </div>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-lg flex-1 flex-col gap-4 px-4 pb-36 pt-2">
        <Pregunta
          paso={paso}
          subpasoPrecio={subpasoPrecio}
          respuestas={respuestas}
          setRespuestas={setRespuestas}
          elegirUnica={elegirUnica}
          elegirPrecio={elegirPrecio}
        />
        {paso === 'email' && turnstileSiteKey ? (
          <TurnstileWidget
            key={turnstileReset}
            siteKey={turnstileSiteKey}
            onToken={onTurnstile}
            onExpire={onTurnstileExpire}
            onError={onTurnstileError}
          />
        ) : null}
        {error ? <p data-testid="errorEncuesta" className="text-base text-red-700">{error}</p> : null}
        {paso === 'email' && captchaFallido ? (
          <button
            type="button"
            data-testid="botonReintentarCaptcha"
            className={`${BOTON} border border-[#125C30] bg-white text-[#125C30]`}
            onClick={reintentarCaptcha}
          >
            Reintentar
          </button>
        ) : null}
      </main>

      <footer className="fixed inset-x-0 bottom-0 z-10 border-t border-[#E4E4E7] bg-[#F6F5F1] px-4 py-3">
        <div className="mx-auto flex w-full max-w-lg gap-3">
          <button
            type="button"
            data-testid="botonAtrasEncuesta"
            className={`${BOTON} border border-[#125C30] bg-white text-[#125C30]`}
            onClick={() => {
              cancelarAvance();
              if (paso === 'precios' && subpasoPrecio > 1) {
                setError(null);
                setSubpasoPrecio((actual) => actual - 1);
                return;
              }
              if (indice === 0) {
                borrarProgreso();
                setFase('portada');
                return;
              }
              const anterior = pasos[indice - 1];
              irA(indice - 1, anterior === 'precios' ? SUBPASOS_PRECIO : 1);
            }}
          >
            Atrás
          </button>
          {pasoOpcional(paso) ? (
            <button
              type="button"
              data-testid="botonSaltarEncuesta"
              className={`${BOTON} border border-[#125C30] bg-white text-[#125C30] disabled:opacity-50`}
              disabled={enviando || esperandoCaptcha}
              onClick={() => {
                if (paso === 'mejoras') {
                  const siguientes = { ...respuestas, mejoras: '' };
                  setRespuestas(siguientes);
                  irA(indice + 1);
                  return;
                }
                const siguientes = { ...respuestas, email: '', consentimiento: false };
                setRespuestas(siguientes);
                void enviar(siguientes);
              }}
            >
              {esperandoCaptcha && !enviando ? 'Verificando…' : 'Saltar'}
            </button>
          ) : null}
          <button
            type="button"
            data-testid="botonSiguienteEncuesta"
            className={`${BOTON} bg-[#125C30] text-white disabled:opacity-50`}
            disabled={enviando || esperandoCaptcha || !puedeAvanzar(paso, respuestas, subpasoPrecio)}
            onClick={() => avanzar()}
          >
            {indice >= pasos.length - 1
              ? (enviando ? 'Enviando…' : esperandoCaptcha ? 'Verificando…' : 'Enviar')
              : 'Siguiente'}
          </button>
        </div>
      </footer>
    </div>
  );
}

function Pregunta({
  paso,
  subpasoPrecio,
  respuestas,
  setRespuestas,
  elegirUnica,
  elegirPrecio,
}: {
  paso: PasoId;
  subpasoPrecio: number;
  respuestas: RespuestasEncuesta;
  setRespuestas: (valor: RespuestasEncuesta | ((prev: RespuestasEncuesta) => RespuestasEncuesta)) => void;
  elegirUnica: (cambio: Partial<RespuestasEncuesta>) => void;
  elegirPrecio: (siguientes: RespuestasEncuesta) => void;
}) {
  if (paso === 'frecuencia') {
    return (
      <Bloque titulo="¿Cada cuánto juegas pachangas con amigos?" testId="preguntaFrecuencia">
        {FRECUENCIAS.map((opcion) => (
          <BotonOpcion
            key={opcion.id}
            testId={`opcionFrecuencia-${opcion.id}`}
            activa={respuestas.frecuencia === opcion.id}
            onClick={() => elegirUnica({ frecuencia: opcion.id })}
          >
            {opcion.etiqueta}
          </BotonOpcion>
        ))}
      </Bloque>
    );
  }

  if (paso === 'rol') {
    return (
      <Bloque titulo="¿Qué haces en el grupo?" testId="preguntaRol">
        {ROLES.map((opcion) => (
          <BotonOpcion
            key={opcion.id}
            testId={`opcionRol-${opcion.id}`}
            activa={respuestas.rol === opcion.id}
            onClick={() => elegirUnica({ rol: opcion.id })}
          >
            {opcion.etiqueta}
          </BotonOpcion>
        ))}
      </Bloque>
    );
  }

  if (paso === 'tamano') {
    return (
      <Bloque titulo="¿Cuántos sois normalmente?" testId="preguntaTamano">
        {TAMANOS.map((opcion) => (
          <BotonOpcion
            key={opcion.id}
            testId={`opcionTamano-${opcion.id}`}
            activa={respuestas.tamano === opcion.id}
            onClick={() => elegirUnica({ tamano: opcion.id })}
          >
            {opcion.etiqueta}
          </BotonOpcion>
        ))}
      </Bloque>
    );
  }

  if (paso === 'organizacion') {
    return (
      <Bloque titulo="¿Cómo os organizáis hoy?" testId="preguntaOrganizacion" ayuda="Puedes marcar varias.">
        <div className="flex flex-wrap gap-2">
          {ORGANIZACION.map((opcion) => {
            const activa = respuestas.organizacion.includes(opcion.id);
            return (
              <button
                key={opcion.id}
                type="button"
                data-testid={`chipOrganizacion-${opcion.id}`}
                className={`min-h-12 rounded-full border px-4 text-base ${
                  activa ? 'border-[#125C30] bg-[#125C30] text-white' : 'border-[#125C30] bg-white text-tinta'
                }`}
                onClick={() => setRespuestas((prev) => ({
                  ...prev,
                  organizacion: toggle(prev.organizacion, opcion.id as OrganizacionId),
                }))}
              >
                {opcion.etiqueta}
              </button>
            );
          })}
        </div>
        {respuestas.organizacion.includes('otra') ? (
          <label className="flex flex-col gap-2 text-base">
            ¿Cuál?
            <input
              data-testid="inputOtraApp"
              className={CAMPO}
              value={respuestas.organizacionOtra}
              onChange={(event) => setRespuestas((prev) => ({ ...prev, organizacionOtra: event.target.value }))}
              maxLength={200}
            />
          </label>
        ) : null}
      </Bloque>
    );
  }

  if (paso === 'util') {
    return (
      <Bloque titulo="¿Qué te resultaría más útil?" testId="preguntaUtil" ayuda="Puedes marcar varias.">
        <div className="flex flex-wrap gap-2">
          {UTILES.map((opcion) => {
            const activa = respuestas.util.includes(opcion.id);
            return (
              <button
                key={opcion.id}
                type="button"
                data-testid={`chipUtil-${opcion.id}`}
                className={`min-h-12 rounded-full border px-4 text-base ${
                  activa ? 'border-[#125C30] bg-[#125C30] text-white' : 'border-[#125C30] bg-white text-tinta'
                }`}
                onClick={() => setRespuestas((prev) => ({
                  ...prev,
                  util: toggle(prev.util, opcion.id as UtilId),
                }))}
              >
                {opcion.etiqueta}
              </button>
            );
          })}
        </div>
      </Bloque>
    );
  }

  if (paso === 'precios') {
    if (subpasoPrecio <= 1) {
      return (
        <Bloque
          titulo={<>¿A partir de qué precio al año te parecería <strong>barato</strong> para un grupo?</>}
          testId="preguntaPrecioBarato"
        >
          <OpcionesPrecio
            testId="precioBarato"
            valor={respuestas.precioBarato}
            minimo={null}
            onChange={(id) => elegirPrecio(conPrecioBarato(respuestas, id))}
          />
        </Bloque>
      );
    }
    if (subpasoPrecio === 2) {
      return (
        <Bloque
          titulo={<>¿Y <strong>caro</strong>, aunque lo pagarías?</>}
          testId="preguntaPrecioCaro"
        >
          <OpcionesPrecio
            testId="precioCaro"
            valor={respuestas.precioCaro}
            minimo={respuestas.precioBarato}
            onChange={(id) => elegirPrecio(conPrecioCaro(respuestas, id))}
          />
        </Bloque>
      );
    }
    return (
      <Bloque
        titulo={<>¿Y <strong>demasiado caro</strong>, tanto que no lo pagarías?</>}
        testId="preguntaPrecioDemasiadoCaro"
      >
        <OpcionesPrecio
          testId="precioDemasiadoCaro"
          valor={respuestas.precioDemasiadoCaro}
          minimo={respuestas.precioCaro}
          onChange={(id) => elegirPrecio({ ...respuestas, precioDemasiadoCaro: id })}
        />
      </Bloque>
    );
  }

  if (paso === 'crearia') {
    return (
      <Bloque
        titulo="Con 30 € al año por grupo y 30 días gratis para probar, ¿crearías tu grupo?"
        testId="preguntaCrearia"
      >
        {SI_QUIZA_NO.map((opcion) => (
          <BotonOpcion
            key={opcion.id}
            testId={`opcionCrearia-${opcion.id}`}
            activa={respuestas.creariaGrupo === opcion.id}
            onClick={() => setRespuestas((prev) => ({ ...prev, creariaGrupo: opcion.id }))}
          >
            {opcion.etiqueta}
          </BotonOpcion>
        ))}
        <label className="flex flex-col gap-2 text-base">
          ¿Por qué? (opcional)
          <textarea
            data-testid="inputPorqueCrearia"
            className={`${CAMPO} min-h-24`}
            value={respuestas.creariaGrupoPorque}
            onChange={(event) => setRespuestas((prev) => ({ ...prev, creariaGrupoPorque: event.target.value }))}
            maxLength={1000}
          />
        </label>
      </Bloque>
    );
  }

  if (paso === 'pagaria') {
    return (
      <Bloque
        titulo="¿Crees que tu organizador pagaría 30 €/año por el grupo?"
        testId="preguntaPagaria"
      >
        {SI_QUIZA_NO.map((opcion) => (
          <BotonOpcion
            key={opcion.id}
            testId={`opcionPagaria-${opcion.id}`}
            activa={respuestas.organizadorPagaria === opcion.id}
            onClick={() => setRespuestas((prev) => ({ ...prev, organizadorPagaria: opcion.id }))}
          >
            {opcion.etiqueta}
          </BotonOpcion>
        ))}
        <label className="flex flex-col gap-2 text-base">
          ¿Por qué? (opcional)
          <textarea
            data-testid="inputPorquePagaria"
            className={`${CAMPO} min-h-24`}
            value={respuestas.organizadorPagariaPorque}
            onChange={(event) => setRespuestas((prev) => ({ ...prev, organizadorPagariaPorque: event.target.value }))}
            maxLength={1000}
          />
        </label>
      </Bloque>
    );
  }

  if (paso === 'mejoras') {
    return (
      <Bloque titulo="¿Qué echas en falta o qué mejorarías?" testId="preguntaMejoras" ayuda="Opcional.">
        <textarea
          data-testid="inputMejoras"
          className={`${CAMPO} min-h-32`}
          value={respuestas.mejoras}
          onChange={(event) => setRespuestas((prev) => ({ ...prev, mejoras: event.target.value }))}
          maxLength={2000}
        />
      </Bloque>
    );
  }

  return (
    <Bloque
      titulo="¿Quieres que te avisemos cuando abramos?"
      testId="preguntaEmail"
      ayuda="Opcional. El email solo se usa para avisar del lanzamiento. Puedes pedir la baja cuando quieras."
    >
      <label className="flex flex-col gap-2 text-base">
        Email
        <input
          data-testid="inputEmailEncuesta"
          type="email"
          inputMode="email"
          autoComplete="email"
          className={CAMPO}
          value={respuestas.email}
          onChange={(event) => setRespuestas((prev) => ({ ...prev, email: event.target.value }))}
        />
      </label>
      <p data-testid="avisoEmailRepetido" className="text-base text-secundario">
        Si ya respondiste con este email, nos quedamos con tu primera respuesta
      </p>
      {respuestas.email.trim() ? (
        <label className="flex items-start gap-3 text-base">
          <input
            data-testid="checkConsentimientoEncuesta"
            type="checkbox"
            className="mt-1 h-5 w-5"
            checked={respuestas.consentimiento}
            onChange={(event) => setRespuestas((prev) => ({ ...prev, consentimiento: event.target.checked }))}
          />
          <span>
            Acepto que uséis este email solo para avisarme del lanzamiento. Puedo pedir la baja.
            {' '}
            <Link href="/privacidad" data-testid="enlacePrivacidadEncuesta" className="underline">
              Política de privacidad
            </Link>
          </span>
        </label>
      ) : (
        <p className="text-base text-secundario">
          Si dejas el email, te pediremos consentimiento.{' '}
          <Link href="/privacidad" data-testid="enlacePrivacidadEncuesta" className="underline">
            Política de privacidad
          </Link>
        </p>
      )}
    </Bloque>
  );
}

function Bloque({
  titulo,
  testId,
  ayuda,
  children,
}: {
  titulo: React.ReactNode;
  testId: string;
  ayuda?: string;
  children: React.ReactNode;
}) {
  return (
    <section className="flex flex-col gap-4">
      <h1 data-testid={testId} className="text-2xl leading-snug">{titulo}</h1>
      {ayuda ? <p className="text-base text-secundario">{ayuda}</p> : null}
      {children}
    </section>
  );
}

function BotonOpcion({
  testId,
  activa,
  desactivada,
  onClick,
  children,
}: {
  testId: string;
  activa: boolean;
  desactivada?: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      data-testid={testId}
      disabled={desactivada}
      className={`${OPCION} ${
        desactivada
          ? 'cursor-not-allowed border-[#D4D4D8] bg-[#F4F4F5] text-[#A1A1AA]'
          : activa
            ? 'border-[#125C30] bg-[#125C30] text-white'
            : 'border-[#125C30] bg-white text-tinta'
      }`}
      onClick={onClick}
    >
      {children}
    </button>
  );
}

function OpcionesPrecio({
  testId,
  valor,
  minimo,
  onChange,
}: {
  testId: string;
  valor: PrecioId | null;
  minimo: PrecioId | null;
  onChange: (id: PrecioId) => void;
}) {
  return (
    <>
      {PRECIOS.map((opcion) => {
        const desactivada = precioPorDebajo(opcion.id, minimo);
        return (
          <BotonOpcion
            key={opcion.id}
            testId={`${testId}-${opcion.id}`}
            activa={valor === opcion.id}
            desactivada={desactivada}
            onClick={() => {
              if (desactivada) return;
              onChange(opcion.id);
            }}
          >
            {opcion.etiqueta}
          </BotonOpcion>
        );
      })}
    </>
  );
}
