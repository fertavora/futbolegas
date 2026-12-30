import { defineConfig, devices, type HTTPCredentials } from '@playwright/test';
import { webkit, type BrowserType } from 'playwright-core';
import * as dotenv from 'dotenv';

dotenv.config({ path: '.env.local' });
dotenv.config();

// Basic auth solo para la app de QA. Si el header Authorization: Basic llega
// a la API de Supabase, choca con el Bearer / apikey que Caddy deja pasar.
const QA_APP_ORIGIN = 'https://qa.example.com';

const qaBasicAuthUser = process.env.QA_BASIC_AUTH_USER;
const qaBasicAuthPassword = process.env.QA_BASIC_AUTH_PASSWORD;
const qaHttpCredentials: HTTPCredentials | undefined =
  qaBasicAuthUser && qaBasicAuthPassword
    ? {
        username: qaBasicAuthUser,
        password: qaBasicAuthPassword,
        origin: QA_APP_ORIGIN,
      }
    : undefined;

// httpCredentials con origin sí llega a context.request: el cliente HTTP de
// Node compara url.origin. En el navegador no. WebKit 26 (Playwright 1.54.2,
// build 2191) solo responde al 401 si protectionSpace.port() coincide con
// URL::port().value_or(0). Un origin https sin puerto deja ese valor en 0 y
// el challenge real va por el 443, así que la navegación se queda en 401.
// Poner :443 en el origin no lo arregla: WebKit descarta el puerto por defecto.
// TODO(playwright-webkit): quitar el route cuando esa comparación acepte el
// puerto por defecto.
//
// Solo se envuelve webkit.launch y browser.newContext: es el camino del
// fixture por defecto, y browser.newPage() llama a newContext. No cubre
// launchPersistentContext, connect, connectOverCDP ni el contexto reutilizado.
// El route solo ve QA_APP_ORIGIN. Ahí Authorization es siempre Basic, porque
// Caddy responde 401 si no lo es. Un Bearer hacia Supabase es otro origin y
// no entra. Un page.route registrado después tiene prioridad sobre este.
const qaBasicAuthHeader = qaHttpCredentials
  ? `Basic ${Buffer.from(`${qaHttpCredentials.username}:${qaHttpCredentials.password}`).toString('base64')}`
  : undefined;

const patchedBrowsers = new WeakSet<BrowserType>();

function attachQaBasicAuthRoute(browserType: BrowserType): void {
  if (!qaBasicAuthHeader || patchedBrowsers.has(browserType))
    return;
  patchedBrowsers.add(browserType);
  const authorization = qaBasicAuthHeader;

  const launch = browserType.launch.bind(browserType);
  browserType.launch = async (options) => {
    const browser = await launch(options);
    const newContext = browser.newContext.bind(browser);
    browser.newContext = async (contextOptions) => {
      const context = await newContext(contextOptions);
      await context.route(
        (url) => url.origin === QA_APP_ORIGIN,
        async (route) => {
          await route.continue({
            headers: {
              ...route.request().headers(),
              authorization,
            },
          });
        },
      );
      return context;
    };
    return browser;
  };
}

attachQaBasicAuthRoute(webkit);

const baseURL = process.env.BASE_URL;
const targetsQa = (baseURL || '').replace(/\/$/, '') === QA_APP_ORIGIN;

export default defineConfig({
  testDir: './tests',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  workers: process.env.CI ? 1 : undefined,
  reporter: [['list'], ['html', { open: 'never' }]],
  // Next.js dev-mode compiles each route on first visit. In CI (single worker,
  // cold dev server) that alone has taken 20-27s for a single route in existing
  // tests; a test that's first to hit two never-compiled routes needs more than
  // the 30s default to avoid flaking on compile time rather than real behavior.
  timeout: 60000,
  expect: {
    timeout: 10000,
  },
  use: {
    baseURL,
    // sw.js hace skipWaiting y clients.claim. En WebKit, cuando ese worker
    // controla la página, las peticiones siguientes dejan de llevar las
    // credenciales de QA. Caddy responde 401 (API, prefetch RSC, estáticos)
    // y la home no se hidrata. En el CI del PR no hay basic auth y no se ve.
    // El bloqueo vale en todos los entornos. Los tests de push simulan
    // navigator.serviceWorker; ninguno necesita el worker real.
    serviceWorkers: 'block',
    ...(qaHttpCredentials ? { httpCredentials: qaHttpCredentials } : {}),
    extraHTTPHeaders: {
      'x-vercel-protection-bypass': process.env.VERCEL_AUTOMATION_BYPASS_SECRET || '',
      'x-vercel-set-bypass-cookie': 'true'
    },
    screenshot: 'on',
    trace: 'retain-on-failure',
  },
  // CI installs only Chromium (yarn playwright install chromium, no
  // --with-deps). The iPhone 14 descriptor is WebKit: in CI reuse its
  // viewport, touch and user agent, and force Chromium. The local iPhone
  // 14 project stays on WebKit and is omitted when CI is set, so Firefox
  // and WebKit never launch on the runner. run-playwright.sh passes
  // --project=chromium and --project=desktop. The mobile project keeps
  // the current specs. The desktop specs carry @smoke so that pass runs them.
  projects: [
    process.env.CI
      ? {
          name: 'chromium',
          testIgnore: '**/dashboard-*.spec.ts',
          use: {
            ...devices['iPhone 14'],
            browserName: 'chromium' as const,
            defaultBrowserType: 'chromium' as const,
          },
        }
      : {
          name: 'iPhone 14',
          testIgnore: '**/dashboard-*.spec.ts',
          use: { ...devices['iPhone 14'] },
        },
    {
      name: 'desktop',
      testMatch: '**/dashboard-*.spec.ts',
      use: {
        browserName: 'chromium' as const,
        viewport: { width: 1280, height: 800 },
      },
    },
  ],
  // Servidor de dev solo para las pruebas de PR (PR_TEST). Contra el QA no
  // hay que arrancarlo: la app ya está en el VPS. Si BASE_URL es el origen
  // de QA, tampoco se arranca aunque PR_TEST se haya colado.
  webServer: process.env.PR_TEST && !targetsQa ? {
    command: 'yarn dev',
    port: 6300,
    timeout: 120000,
    reuseExistingServer: true,
  } : undefined,
});
