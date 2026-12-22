import type { Page } from '@playwright/test';

// page.goto compite con el router de Next: una navegación aún abierta cancela la salida.
export async function irA(page: Page, url: string) {
  for (let intento = 0; intento < 3; intento += 1) {
    try {
      await page.goto(url, { waitUntil: 'domcontentloaded' });
      return;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (!message.includes('interrupted by another navigation') || intento === 2) throw error;
      await page.waitForLoadState('domcontentloaded').catch(() => undefined);
    }
  }
}
