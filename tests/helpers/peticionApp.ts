import type { Page } from '@playwright/test';
import { cabecerasDeApp, peticionUnaVez, urlDeApp, type RespuestaHttp } from './peticionUnaVez';

export async function peticionApp(
  page: Page,
  method: 'GET' | 'POST',
  path: string,
  data?: unknown,
): Promise<RespuestaHttp> {
  const url = urlDeApp(path);
  const cookies = await page.context().cookies(url.toString());
  const headers = cabecerasDeApp(url, cookies, data !== undefined);
  return peticionUnaVez(url, {
    method,
    headers,
    body: data !== undefined ? JSON.stringify(data) : undefined,
  });
}
