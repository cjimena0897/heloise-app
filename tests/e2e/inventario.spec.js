import { test, expect } from './helpers.js';

test.describe('Inventario', () => {
  test.beforeEach(async ({ app }) => { await app.seed(); });

  test('muestra disponibles por defecto y separa los agotados', async ({ app, page }) => {
    await expect(page.getByRole('tab', { name: /Disponibles\s*5/ })).toBeVisible();
    await expect(page.locator('[data-product]')).toHaveCount(5);
    await page.getByRole('tab', { name: /Agotados/ }).click();
    await expect(page.locator('[data-product]')).toHaveCount(1);
    await expect(page.locator('[data-product="05"]')).toContainText('Bloqueador');
    await page.getByRole('tab', { name: /Todos/ }).click();
    await expect(page.locator('[data-product]')).toHaveCount(6);
  });

  test('busca por código, nombre y marca, y filtra por marca y categoría', async ({ page }) => {
    const search = page.getByPlaceholder('Buscar producto, marca o código');
    await search.fill('kmhc');
    await expect(page.locator('[data-product]')).toHaveCount(1);
    await search.fill('masks');
    await expect(page.locator('[data-product="01"]')).toBeVisible();
    await search.fill('');
    await page.getByRole('button', { name: 'Makeup' }).click();
    await expect(page.locator('[data-product]')).toHaveCount(2);
    await page.getByRole('button', { name: 'Todas' }).click();
    await page.getByRole('button', { name: /^Marca/ }).click();
    await page.getByRole('dialog').getByRole('button', { name: /Dr\. Althea/ }).click();
    await expect(page.locator('[data-product]')).toHaveCount(1);
  });

  test('producto sin precio lo indica y avisa al vender', async ({ page }) => {
    await expect(page.locator('[data-product="06"]')).toContainText('Sin precio');
    await page.locator('[data-product="06"]').click();
    await expect(page.getByRole('dialog')).toContainText('no tiene precio de venta');
  });

  test('crear, editar y eliminar un producto', async ({ app, page }) => {
    await page.getByRole('button', { name: 'Nuevo' }).click();
    const d = page.getByRole('dialog');
    await d.getByLabel('Código de etiqueta').fill('tst01');
    await d.getByLabel('Producto').fill('Producto de prueba');
    await d.getByLabel('Marca').fill('Marca X');
    await d.getByLabel('Cant. inicial').fill('4');
    await d.getByLabel('Venta S/').fill('55.5');
    await d.getByRole('button', { name: 'Crear producto' }).click();
    await expect(page.getByText('Producto agregado')).toBeVisible();
    let data = await app.data();
    expect(data.stock.TST01).toBe(4);

    // Código repetido → error claro
    await page.getByRole('button', { name: 'Nuevo' }).click();
    await d.getByLabel('Código de etiqueta').fill('SAM01');
    await d.getByLabel('Producto').fill('Otro');
    await d.getByRole('button', { name: 'Crear producto' }).click();
    expect(app.dialogs.at(-1)).toMatch(/ya pertenece/);
    await page.keyboard.press('Escape');

    await page.getByPlaceholder('Buscar producto, marca o código').fill('prueba');
    await page.locator('[data-product]').first().click();
    await page.getByRole('dialog').getByRole('button', { name: 'Editar' }).click();
    await page.getByRole('dialog').getByLabel('Venta S/').fill('60');
    await page.getByRole('dialog').getByRole('button', { name: 'Guardar cambios' }).click();
    data = await app.data();
    expect(data.productos.find((p) => p.codigo === 'TST01').pVentaPEN).toBe(60);

    await page.locator('[data-product]').first().click();
    await page.getByRole('dialog').getByRole('button', { name: 'Editar' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Eliminar' }).click();
    expect(app.dialogs.at(-1)).toMatch(/4 unidades en stock/);
    data = await app.data();
    expect(data.productos.find((p) => p.codigo === 'TST01')).toBeUndefined();
  });

  test('entradas y salidas actualizan el stock y quedan en Movimientos', async ({ app, page }) => {
    await page.locator('[data-product="02"]').click();
    await page.getByRole('dialog').getByRole('button', { name: 'Entrada' }).click();
    await page.getByRole('dialog').getByLabel('Cantidad').fill('3');
    await page.getByRole('dialog').getByRole('button', { name: /Confirmar entrada/ }).click();
    await page.locator('[data-product="02"]').click();
    await page.getByRole('dialog').getByRole('button', { name: 'Salida' }).click();
    await page.getByRole('dialog').getByLabel('Cantidad').fill('99');
    await page.getByRole('dialog').getByRole('button', { name: /Confirmar salida/ }).click();
    expect(app.dialogs.at(-1)).toMatch(/Stock insuficiente/);
    await page.getByRole('dialog').getByLabel('Cantidad').fill('1');
    await page.getByRole('dialog').getByRole('button', { name: /Confirmar salida/ }).click();
    const data = await app.data();
    expect(data.stock.KMHC04).toBe(7);
    await app.go('/transacciones');
    await expect(page.getByText('Huge Couture 04 blurring lip liner')).toHaveCount(2);
  });
});
