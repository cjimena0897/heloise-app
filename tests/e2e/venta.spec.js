import { test, expect } from './helpers.js';

async function agregar(app, page, code, chip, cantidad = 1) {
  await app.buscarCodigo(code);
  if (chip != null) await page.locator(`[data-chip="${chip}"]`).click();
  for (let i = 1; i < cantidad; i++) await page.getByRole('button', { name: 'Más' }).click();
  await page.getByRole('button', { name: /Agregar a la venta/ }).click();
  await page.getByRole('button', { name: 'Cerrar cámara' }).click(); // el escáner se reabre para el siguiente
}

async function cobrar(page, { cliente, telefono, evento, pago, monto, metodo }) {
  await page.locator('[data-cart-bar] button').click();
  const d = page.getByRole('dialog');
  if (cliente) await d.getByPlaceholder('Nombre').fill(cliente);
  if (telefono) await d.getByLabel('Celular').fill(telefono);
  if (evento) await d.getByLabel('Evento / showroom').fill(evento);
  if (pago) await d.getByRole('tab', { name: pago }).click();
  if (monto) await d.getByLabel('Monto que paga ahora (S/)').fill(String(monto));
  if (metodo) await d.getByRole('radio', { name: metodo }).click();
  await d.getByRole('button', { name: 'Confirmar venta' }).click();
}

test.describe('Venta', () => {
  test.beforeEach(async ({ app }) => { await app.seed(); });

  test('los descuentos calculan bien el precio', async ({ app, page }) => {
    await app.buscarCodigo('alt345');
    const precio = page.getByTestId('precio-final');
    await expect(precio).toHaveText('S/ 122.00');
    for (const [chip, txt] of [['10', '109.80'], ['15', '103.70'], ['20', '97.60'], ['25', '91.50'], ['30', '85.40'], ['oferta', '97.00']]) {
      await page.locator(`[data-chip="${chip}"]`).click();
      await expect(precio).toHaveText(`S/ ${txt}`);
    }
    await page.locator('[data-chip="otro"]').click();
    await page.getByLabel('Descuento personalizado (%)').fill('12.5');
    await expect(precio).toHaveText('S/ 106.75');
    await page.getByLabel('Precio final (S/)').fill('100');
    await expect(precio).toHaveText('S/ 100.00');
  });

  test('venta con varios productos, pago a la mitad, abono y queda pagada', async ({ app, page }) => {
    await agregar(app, page, 'SAM01', '20', 3); // 3 × 16.00
    await agregar(app, page, 'KMHC04', 'oferta'); // 49.00
    await expect(page.locator('[data-cart-bar]')).toContainText('S/ 97.00');
    await cobrar(page, { cliente: 'María López', telefono: '987654321', evento: 'Showroom Diciembre', pago: 'Mitad', metodo: 'Yape' });
    await expect(page.getByText(/Venta registrada · debe S\/ 48.50/)).toBeVisible();

    let data = await app.data();
    expect(data.stock.SAM01).toBe(7);
    expect(data.stock.KMHC04).toBe(4);
    expect(data.ventas).toHaveLength(1);
    expect(data.ventas[0]).toMatchObject({ cliente: 'María López', total: 97, evento: 'Showroom Diciembre' });
    expect(data.ventas[0].pagos).toEqual([expect.objectContaining({ monto: 48.5, metodo: 'Yape' })]);
    expect(data.carrito).toEqual([]);
    expect(data.movimientos.filter((m) => m.saleId)).toHaveLength(2);

    await app.go('/ventas');
    await expect(page.getByText('S/ 48.50').first()).toBeVisible();
    await page.getByRole('tab', { name: 'Por cobrar' }).click();
    await expect(page.locator('[data-debtor="María López"]')).toContainText('S/ 48.50');
    await expect(page.locator('[data-debtor="María López"]')).toContainText('Recordar por WhatsApp');
    await page.locator('[data-sale]').first().click();
    const d = page.getByRole('dialog');
    await d.getByLabel('Monto').fill('100');
    await d.getByRole('button', { name: 'Registrar pago' }).click();
    expect(app.dialogs.at(-1)).toMatch(/saldo pendiente es S\/ 48.50/);
    await d.getByRole('button', { name: 'Todo' }).click();
    await d.getByRole('radio', { name: 'Efectivo' }).click();
    await d.getByRole('button', { name: 'Registrar pago' }).click();
    await expect(d.getByRole('button', { name: 'Registrar pago' })).toBeHidden();
    data = await app.data();
    expect(data.ventas[0].pagos.map((p) => p.monto)).toEqual([48.5, 48.5]);
    await page.keyboard.press('Escape');
    await expect(page.getByText('Nadie debe nada')).toBeVisible();
  });

  test('crédito, otro monto y validaciones del cobro', async ({ app, page }) => {
    await agregar(app, page, 'BOU04', null, 2);
    await page.locator('[data-cart-bar] button').click();
    const d = page.getByRole('dialog');
    await d.getByRole('button', { name: 'Confirmar venta' }).click();
    expect(app.dialogs.at(-1)).toMatch(/nombre del cliente/);
    await d.getByPlaceholder('Nombre').fill('Rosa');
    await d.getByRole('tab', { name: 'Otro' }).click();
    await d.getByLabel('Monto que paga ahora (S/)').fill('500');
    await d.getByRole('button', { name: 'Confirmar venta' }).click();
    expect(app.dialogs.at(-1)).toMatch(/mayor que el total/);
    await d.getByRole('tab', { name: 'Crédito' }).click();
    await d.getByRole('button', { name: 'Confirmar venta' }).click();
    const data = await app.data();
    expect(data.ventas[0]).toMatchObject({ cliente: 'Rosa', total: 92, pagos: [] });
    expect(data.stock.BOU04).toBe(0);
  });

  test('no deja vender más de lo que hay en stock', async ({ app, page }) => {
    await app.buscarCodigo('BOU04');
    await page.getByRole('button', { name: 'Más' }).click();
    await page.getByRole('button', { name: 'Más' }).click(); // tope: 2
    await page.getByRole('button', { name: /Agregar a la venta · S\/ 92.00/ }).click();
    await page.getByRole('button', { name: 'Cerrar cámara' }).click();
    await app.buscarCodigo('BOU04');
    await page.getByRole('button', { name: /Agregar a la venta/ }).click();
    expect(app.dialogs.at(-1)).toMatch(/Stock insuficiente/);
  });

  test('anular una venta devuelve el stock y borra sus movimientos', async ({ app, page }) => {
    await agregar(app, page, 'SAM01', null, 2);
    await cobrar(page, { cliente: 'Ana' });
    expect((await app.data()).stock.SAM01).toBe(8);
    await app.go('/ventas');
    await page.locator('[data-sale]').first().click();
    await page.getByRole('dialog').getByRole('button', { name: 'Anular venta' }).click();
    const data = await app.data();
    expect(data.stock.SAM01).toBe(10);
    expect(data.ventas).toEqual([]);
    expect(data.movimientos.filter((m) => m.saleId)).toEqual([]);
  });

  test('código desconocido: asignar a un producto existente o crear uno', async ({ app, page }) => {
    await app.buscarCodigo('xy-777');
    await expect(page.getByText('Código no registrado')).toBeVisible();
    await page.getByRole('button', { name: 'Asignar a un producto existente' }).click();
    await page.locator('[data-assign="06"]').click();
    await expect(page.getByText('Código asignado')).toBeVisible();
    expect((await app.data()).productos.find((p) => p.id === '06').codigo).toBe('XY-777');

    await app.buscarCodigo('NUEVO9');
    await page.getByRole('button', { name: 'Crear producto con este código' }).click();
    const d = page.getByRole('dialog');
    await expect(d.getByLabel('Código de etiqueta')).toHaveValue('NUEVO9');
    await d.getByLabel('Producto').fill('Producto nuevo');
    await d.getByLabel('Cant. inicial').fill('2');
    await d.getByLabel('Venta S/').fill('30');
    await d.getByRole('button', { name: 'Crear producto' }).click();
    await expect(page.getByTestId('precio-final')).toHaveText('S/ 30.00');
  });
});
