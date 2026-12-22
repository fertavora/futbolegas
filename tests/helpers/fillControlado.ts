import { expect, type Locator } from '@playwright/test';

// Un fill anterior a la hidratación deja el valor en el DOM y el primer
// render del input controlado lo vacía. Se reintenta hasta que el valor
// se queda, y solo entonces el test puede pulsar el botón.
export async function fillControlado(input: Locator, value: string) {
  await expect(async () => {
    await input.fill(value);
    await expect(input, 'El valor escrito debe quedarse en el input').toHaveValue(value, { timeout: 1000 });
  }, 'El input controlado debe conservar el valor antes de continuar').toPass({ timeout: 15000 });
}
