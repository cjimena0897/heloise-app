import { devices } from '@playwright/test';
import { test, expect, PRODUCTOS } from './helpers.js';
import { videoPath } from './camera.js';

// Cada video necesita su propio navegador con la "cámara falsa" apuntando a ese archivo.
const casos = [
  ['qr', 'Masks'],
  ['qr-chico', 'Huge Couture 04'],
  ['barras', 'Hiphip Pink'],
];

for (const [video, producto] of casos) {
  test(`cámara: lee ${video} y abre el producto`, async ({ playwright, baseURL }) => {
    const browser = await playwright.chromium.launch({
      args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-video-capture=${videoPath(video)}`],
    });
    const errors = [];
    try {
      const ctx = await browser.newContext({ ...devices['iPhone 13'], baseURL, permissions: ['camera'] });
      const page = await ctx.newPage();
      page.on('pageerror', (e) => errors.push(e.message));
      await page.goto('/');
      await page.evaluate((p) => { localStorage.clear(); localStorage.setItem('ajvc.products.v1', JSON.stringify(p)); }, PRODUCTOS);
      await page.goto('/#/escaner');
      await page.reload();
      await page.getByRole('button', { name: 'Iniciar cámara' }).click();
      await expect(page.getByTestId('producto-nombre')).toContainText(producto, { timeout: 10_000 });
      await expect(page.locator('[data-scanner]')).toHaveCount(0); // la cámara se apaga al leer
    } finally {
      await browser.close();
    }
    expect(errors).toEqual([]);
  });
}
