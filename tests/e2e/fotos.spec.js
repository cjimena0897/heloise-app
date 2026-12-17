import path from 'node:path';
import { test, expect } from './helpers.js';

const FOTO = path.resolve('tests/fixtures/foto.jpg');

test.describe('Fotos', () => {
  test.beforeEach(async ({ app }) => { await app.seed(); });

  test('subir una foto guarda miniatura y foto grande, y se ve nítida en grande', async ({ app, page }) => {
    await page.locator('[data-product="04"]').click();
    const sheet = page.getByRole('dialog');
    await sheet.getByTestId('hero-sin-foto').click();
    await sheet.getByTestId('foto-galeria').setInputFiles(FOTO);
    await expect(page.getByText('Foto guardada')).toBeVisible();

    const data = await app.data();
    const thumb = data.productos.find((p) => p.id === '04').foto;
    expect(thumb).toMatch(/^data:image\/jpeg/);
    expect(thumb.length).toBeLessThan(60_000); // miniatura liviana para las listas
    expect(data.fotos['04']).toMatch(/^data:image\/jpeg/);
    expect(data.fotos['04'].length).toBeGreaterThan(thumb.length);

    // La ficha muestra la foto grande (no la miniatura de 320 px)
    const hero = sheet.getByTestId('hero-foto').locator('img');
    await expect.poll(() => hero.evaluate((i) => i.naturalWidth)).toBeGreaterThan(1000);

    // Visor a pantalla completa con zoom
    await sheet.getByTestId('hero-foto').click();
    const visor = page.getByTestId('visor-foto');
    await expect(visor).toBeVisible();
    await expect(visor).toContainText('345 relief cream');
    const img = visor.locator('img');
    await expect(img).toHaveAttribute('data-scale', '1.00');
    await img.dblclick();
    await expect.poll(async () => Number(await img.getAttribute('data-scale'))).toBeGreaterThan(2);
    await img.dblclick();
    await expect(img).toHaveAttribute('data-scale', '1.00');
    await page.mouse.move(195, 420);
    await page.mouse.wheel(0, -400);
    await expect.poll(async () => Number(await img.getAttribute('data-scale'))).toBeGreaterThan(1.1);

    // Cerrar el visor no cierra la ficha del producto
    await visor.getByRole('button', { name: 'Cerrar foto' }).click();
    await expect(visor).toBeHidden();
    await expect(sheet).toBeVisible();
    await page.keyboard.press('Escape');

    // La lista muestra la miniatura
    await expect(page.locator('[data-product="04"] img')).toHaveCount(1);
  });

  test('quitar la foto la borra en ambos tamaños', async ({ app, page }) => {
    await page.locator('[data-product="04"]').click();
    const sheet = page.getByRole('dialog');
    await sheet.getByTestId('hero-sin-foto').click();
    await sheet.getByTestId('foto-galeria').setInputFiles(FOTO);
    await expect(sheet.getByTestId('hero-foto')).toBeVisible();
    await sheet.getByRole('button', { name: 'Cambiar foto' }).click();
    await sheet.getByRole('button', { name: 'Quitar foto' }).click();
    await expect(sheet.getByTestId('hero-sin-foto')).toBeVisible();
    const data = await app.data();
    expect(data.productos.find((p) => p.id === '04').foto).toBe('');
    expect(data.fotos['04']).toBeUndefined();
  });

  test('foto al crear producto desde el formulario', async ({ app, page }) => {
    await page.getByRole('button', { name: 'Nuevo' }).click();
    const d = page.getByRole('dialog');
    await d.getByLabel('Producto').fill('Con foto');
    await d.getByLabel('Código de etiqueta').fill('FOTO1');
    await d.getByLabel('Cant. inicial').fill('1');
    await d.getByTestId('foto-galeria').setInputFiles(FOTO);
    await expect(d.locator('img').first()).toBeVisible();
    await d.getByRole('button', { name: 'Crear producto' }).click();
    const data = await app.data();
    const p = data.productos.find((x) => x.codigo === 'FOTO1');
    expect(p.foto).toMatch(/^data:image/);
    expect(data.fotos[p.id]).toMatch(/^data:image/);
  });

  test('en el escáner, la foto se puede ampliar', async ({ app, page }) => {
    await page.locator('[data-product="01"]').click();
    await page.getByRole('dialog').getByTestId('hero-sin-foto').click();
    await page.getByRole('dialog').getByTestId('foto-galeria').setInputFiles(FOTO);
    await expect(page.getByText('Foto guardada')).toBeVisible();
    await page.keyboard.press('Escape');
    await app.buscarCodigo('sam01');
    await page.getByRole('button', { name: 'Ver foto en grande' }).click();
    const img = page.getByTestId('visor-foto').locator('img');
    await expect.poll(() => img.evaluate((i) => i.naturalWidth)).toBeGreaterThan(1000);
  });
});
