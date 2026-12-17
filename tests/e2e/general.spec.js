import { test, expect } from './helpers.js';

const VENTA = {
  id: 'v1', fecha: '2026-12-10T15:00:00.000Z', cliente: '=HYPERLINK("x")', telefono: '', evento: 'Showroom', nota: '', vendedor: '',
  items: [{ key: 'k1', productId: '01', codigo: 'SAM01', productoNombre: 'Masks', marca: 'Sampar', cantidad: 2, precioLista: 20, descuentoPct: 0, precioUnit: 20, costoUnit: 8 }],
  total: 40, pagos: [],
};

test.describe('Navegación y pantallas', () => {
  test('todas las pantallas cargan sin errores, en claro y oscuro', async ({ app, page }) => {
    for (const scheme of ['light', 'dark']) {
      await page.emulateMedia({ colorScheme: scheme });
      await app.seed({ ventas: [VENTA] });
      for (const [tab, texto] of [['Inventario', 'unidades disponibles'], ['Escáner', 'Iniciar cámara'], ['Ventas', 'Por cobrar'], ['Movimientos', 'Entradas'], ['QR', 'Códigos QR']]) {
        await page.getByRole('link', { name: tab }).click();
        await expect(page.getByText(texto).first()).toBeVisible();
      }
    }
  });

  test('exportar a Excel: archivos CSV correctos y a salvo de fórmulas', async ({ app, page }) => {
    await app.seed({ ventas: [VENTA] });
    await app.go('/ventas');
    const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Excel' }).click()]);
    expect(dl.suggestedFilename()).toMatch(/^ventas-ajvc-\d{4}-\d{2}-\d{2}\.csv$/);
    const text = (await (await dl.createReadStream()).toArray()).join('');
    expect(text).toContain('Masks');
    expect(text).toContain(`"'=HYPERLINK(""x"")"`); // no se ejecuta como fórmula en Excel
    await page.getByRole('tab', { name: 'Por cobrar' }).click();
    const [dl2] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Excel' }).click()]);
    expect(dl2.suggestedFilename()).toMatch(/^por-cobrar-ajvc/);
    await app.go('/transacciones');
    await expect(page.getByRole('button', { name: 'CSV' })).toBeDisabled(); // sin movimientos no hay nada que exportar
  });

  test('códigos QR para imprimir', async ({ app, page }) => {
    await app.seed();
    await app.go('/qr');
    await expect(page.locator('.qr-grid svg')).toHaveCount(6);
    await page.getByPlaceholder('Buscar para imprimir…').fill('masks');
    await page.getByRole('checkbox').first().check();
    await expect(page.getByText('Se imprimirán los 1 productos seleccionados.')).toBeVisible();
    await expect(page.locator('.qr-grid svg')).toHaveCount(1);
  });

  test('la venta en curso sobrevive a recargar la página', async ({ app, page }) => {
    await app.seed();
    await app.buscarCodigo('SAM01');
    await page.getByRole('button', { name: /Agregar a la venta/ }).click();
    await page.getByRole('button', { name: 'Cerrar cámara' }).click();
    await page.reload();
    await expect(page.locator('[data-cart-bar]')).toContainText('S/ 20.00');
  });
});

test('listas largas se muestran de a 100', async ({ app, page }) => {
  const movimientos = Array.from({ length: 250 }, (_, i) => ({
    id: `m${i}`, fecha: new Date(Date.UTC(2026, 10, 1, 0, i)).toISOString(), productId: '01',
    productoNombre: `Movimiento ${i}`, marca: 'Sampar', tipo: i % 2 ? 'entrada' : 'salida', cantidad: 1, precio: null,
  }));
  await app.seed({ movimientos });
  await app.go('/transacciones');
  await expect(page.getByText(/^Movimiento \d+$/)).toHaveCount(100);
  await page.getByRole('button', { name: 'Mostrar más (150 restantes)' }).click();
  await expect(page.getByText(/^Movimiento \d+$/)).toHaveCount(200);
  await page.getByRole('tab', { name: 'Entradas' }).click(); // al filtrar vuelve a 100
  await expect(page.getByText(/^Movimiento \d+$/)).toHaveCount(100);
});
