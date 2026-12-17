import path from 'node:path';
import fs from 'node:fs';
import { test, expect } from './helpers.js';

const fx = (f) => path.resolve('tests/fixtures', f);

test.describe('Importar pedido', () => {
  test.beforeEach(async ({ app }) => { await app.seed(); await app.go('/importar'); });

  test('Excel de bolsos sin códigos: junta repetidos, agrega color, ignora subtotal y crea códigos', async ({ app, page }) => {
    await page.locator('input[type=file]').setInputFiles(fx('bolsos.xlsx'));
    await expect(page.locator('[data-import-row]')).toHaveCount(3);
    await expect(page.getByRole('button', { name: 'Bolsos', exact: true })).toHaveAttribute('aria-pressed', 'true');
    await page.getByLabel('Categoría para estos productos').fill('Bolsos');
    await page.getByLabel('Nombre del pedido').fill('Bolsos diciembre');
    await page.getByRole('button', { name: /^Importar 3 productos/ }).click();
    await expect(page.getByText('Pedido importado').first()).toBeVisible();
    await expect(page.getByText('BOL001')).toBeVisible();

    const data = await app.data();
    const bol = data.productos.filter((p) => p.codigo.startsWith('BOL')).sort((a, b) => a.codigo.localeCompare(b.codigo));
    expect(bol.map((p) => [p.codigo, p.producto, p.cantInicial + p.entradas, p.costoPEN, p.pVentaPEN, p.categoria])).toEqual([
      ['BOL001', 'Tabby Shoulder Bag 26 · Negro', 3, 180, 1150, 'Bolsos'],
      ['BOL002', 'Jet Set Tote · Beige', 3, 95.5, 420, 'Bolsos'],
      ['BOL003', 'Knott Crossbody · Rosa', 1, 88.9, 390, 'Bolsos'],
    ]);
    expect(data.movimientos.filter((m) => m.lote === 'Bolsos diciembre')).toHaveLength(3);

    // Importar otro pedido no arrastra los datos del anterior
    await page.getByRole('button', { name: 'Importar otro pedido' }).click();
    await expect(page.getByLabel('Nombre del pedido')).toHaveCount(0);
  });

  test('CSV con ";" y coma decimal suma unidades a productos existentes', async ({ app, page }) => {
    await page.locator('input[type=file]').setInputFiles(fx('existentes.csv'));
    await expect(page.locator('[data-import-row="existe"]')).toHaveCount(2);
    await page.getByText('Actualizar precios de los que ya existen').click();
    await page.getByRole('button', { name: /^Importar 2 productos · 7 u\./ }).click();
    const data = await app.data();
    expect(data.stock.SAM01).toBe(15);
    expect(data.stock.KMHC04).toBe(7);
    expect(data.productos.find((p) => p.codigo === 'SAM01').costoPEN).toBe(8.5);
  });

  test('pegar celdas copiadas de Google Sheets', async ({ app, page }) => {
    await page.getByRole('tab', { name: /Pegar celdas/ }).click();
    await page.locator('textarea').fill('Código\tMarca\tProducto\tCantidad\tP. Venta\nPEG1\tTest\tProducto pegado\t4\t50');
    await expect(page.locator('[data-import-row="nuevo"]')).toHaveCount(1);
    await page.getByRole('button', { name: /^Importar 1 productos/ }).click();
    expect((await app.data()).stock.PEG1).toBe(4);
  });

  test('archivo solo con fotos: carga fotos sin sumar unidades', async ({ app, page }) => {
    const foto = 'data:image/jpeg;base64,' + fs.readFileSync(fx('foto.jpg')).toString('base64');
    const csv = `Código,Foto\nALT345,${foto}\n`;
    await page.getByRole('tab', { name: /Pegar celdas/ }).click();
    await page.locator('textarea').fill(csv);
    await expect(page.getByText(/no se sumarán unidades/)).toBeVisible();
    await page.getByRole('button', { name: /^Importar 1 productos · 0 u\./ }).click();
    const data = await app.data();
    expect(data.stock.ALT345).toBe(5);
    expect(data.productos.find((p) => p.codigo === 'ALT345').foto).toMatch(/^data:image/);
  });
});
