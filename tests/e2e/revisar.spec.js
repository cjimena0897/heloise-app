import path from 'node:path';
import { test, expect } from './helpers.js';

test.describe('Revisar con Excel', () => {
  test.beforeEach(async ({ app, page }) => {
    await app.seed();
    await page.getByRole('button', { name: 'Excel' }).click();
    await page.getByRole('button', { name: /Revisar con Excel/ }).click();
    await page.getByTestId('revisar-archivo').setInputFiles(path.resolve('tests/fixtures/revisar.xlsx'));
  });

  test('detecta cada tipo de diferencia y elige la hoja correcta', async ({ page }) => {
    await expect(page.getByRole('button', { name: '2026InventarioF' })).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('[data-revisar="precio"][data-codigo="SAM01"]')).toContainText('S/ 22.00');
    await expect(page.locator('[data-revisar="otro-producto"][data-codigo="KMHC04"]')).toContainText('Huge Couture 05');
    await expect(page.locator('[data-revisar="conflicto"][data-codigo="ALT345"]')).toContainText('Fila 6');
    await expect(page.locator('[data-revisar="nombre"][data-codigo="BJ01"]')).toBeVisible();
    await expect(page.locator('[data-revisar="falta"][data-codigo="NEW01"]')).toContainText('Stock 2 (1 vendidas)');
    await expect(page.locator('[data-codigo="BOU04"]')).toHaveCount(0); // coincide (46.38 → 46)
    // Sin redondear, BOU04 ya no coincide
    await page.getByText('Redondear precios al sol').click();
    await expect(page.locator('[data-revisar="precio"][data-codigo="BOU04"]')).toBeVisible();
  });

  test('aplica solo lo marcado y nunca cambia el stock existente', async ({ app, page }) => {
    // Por defecto: precio de SAM01 y crear NEW01. Además marcamos que la etiqueta KMHC04 es del producto del Excel.
    await page.locator('[data-codigo="KMHC04"]').getByText(/usar el nombre y los precios del Excel/).click();
    await expect(page.getByRole('button', { name: 'Aplicar 3 cambios' })).toBeVisible();
    await page.getByRole('button', { name: 'Aplicar 3 cambios' }).click();
    expect(app.dialogs.at(-1)).toMatch(/El stock de los productos que ya existen no cambia/);
    await expect(page.getByText(/2 productos actualizados y 1 creados/)).toBeVisible();

    const data = await app.data();
    const by = (c) => data.productos.find((p) => p.codigo === c);
    expect(by('SAM01').pVentaPEN).toBe(22);
    expect(data.stock.SAM01).toBe(10);
    expect(by('KMHC04')).toMatchObject({ producto: 'Huge Couture 05 blurring lip liner', pVentaPEN: 64, pOfertaPEN: 49 });
    expect(data.stock.KMHC04).toBe(5);
    expect(by('NEW01')).toMatchObject({ producto: 'Retinal Shot', marca: 'Celimax', pVentaPEN: 71, pOfertaPEN: 64 });
    expect(data.stock.NEW01).toBe(2);
    expect(by('BJ01').producto).toBe('Bloqueador en barra'); // nombre distinto: no marcado, no cambia
    expect(by('ALT345').pVentaPEN).toBe(122); // conflicto: no se toca

    // Lo corregido ya aparece como coincidente; quedan solo los que requieren decisión
    await expect(page.locator('[data-revisar="precio"]')).toHaveCount(0);
    await expect(page.locator('[data-revisar="falta"]')).toHaveCount(0);
    await expect(page.locator('[data-revisar="conflicto"]')).toHaveCount(1);
  });
});
