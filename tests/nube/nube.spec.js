import path from 'node:path';
import { test, expect, devices } from '@playwright/test';

// Las cuentas de las reglas de ejemplo (firestore.rules) + una no autorizada.
const PROJECT = 'demo-ajvc';
const FS = `http://127.0.0.1:8080/v1/projects/${PROJECT}/databases/(default)/documents`;
const AUTH = 'http://127.0.0.1:9099';
const PASS = 'secreto123';
const FOTO = path.resolve('tests/fixtures/foto.jpg');

const PRODUCTOS = [
  { id: 'SAM01', codigo: 'SAM01', marca: 'Sampar', producto: 'Masks', categoria: 'Skincare', cantInicial: 10, pVentaPEN: 20, pOfertaPEN: 18, costoPEN: 8 },
  { id: 'BOU04', codigo: 'BOU04', marca: 'Bourjois', producto: 'Labial rojo N° 4', categoria: 'Makeup', cantInicial: 3, pVentaPEN: 46, pOfertaPEN: 42, costoPEN: 20 },
];

const val = (v) => (typeof v === 'number' ? (Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v }) : { stringValue: String(v) });

async function reset(request) {
  await request.delete(`http://127.0.0.1:8080/emulator/v1/projects/${PROJECT}/databases/(default)/documents`);
  for (const p of PRODUCTOS) {
    const fields = Object.fromEntries(Object.entries({ entradas: 0, salidas: 0, ubicacion: '', foto: '', ...p }).filter(([k]) => k !== 'id').map(([k, v]) => [k, val(v)]));
    const r = await request.patch(`${FS}/productos/${p.id}`, { headers: { Authorization: 'Bearer owner' }, data: { fields } });
    expect(r.ok()).toBeTruthy();
  }
  for (const email of ['persona1@gmail.com', 'persona2@gmail.com', 'intrusa@gmail.com']) {
    await request.post(`${AUTH}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo`, { data: { email, password: PASS, returnSecureToken: true } });
  }
}

async function doc(request, col, id) {
  const r = await request.get(`${FS}/${col}/${id}`, { headers: { Authorization: 'Bearer owner' } });
  return r.ok() ? (await r.json()).fields : null;
}

async function phone(browser, email) {
  const ctx = await browser.newContext({ ...devices['iPhone 13'], baseURL: 'http://localhost:4175' });
  const page = await ctx.newPage();
  page.errors = [];
  page.on('pageerror', (e) => page.errors.push(e.message));
  page.on('dialog', (d) => d.accept());
  await page.goto('/');
  await page.locator('input[type=email]').fill(email);
  await page.locator('input[type=password]').fill(PASS);
  await page.getByRole('button', { name: 'Ingresar' }).click();
  return { ctx, page };
}

const stockDe = (page, id) => page.locator(`[data-product="${id}"] [data-stock]`).getAttribute('data-stock').then(Number);

async function vender(page, code, cliente) {
  await page.goto('/#/escaner');
  await page.getByLabel('Código').fill(code);
  await page.getByRole('button', { name: 'Buscar' }).click();
  await page.getByRole('button', { name: /Agregar a la venta/ }).click();
  await page.getByRole('button', { name: 'Cerrar cámara' }).click();
  await page.locator('[data-cart-bar] button').click();
  await page.getByRole('dialog').getByPlaceholder('Nombre').fill(cliente);
  await page.getByRole('dialog').getByRole('tab', { name: 'Crédito' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Confirmar venta' }).click();
  await page.goto('/#/inventario');
}

test.beforeEach(async ({ request }) => { await reset(request); });

test('dos celulares sincronizados: ventas, ventas simultáneas y venta sin internet', async ({ browser }) => {
  const A = await phone(browser, 'persona1@gmail.com');
  const B = await phone(browser, 'persona2@gmail.com');
  await expect(A.page.locator('[data-product="SAM01"]')).toBeVisible();
  await expect(B.page.locator('[data-product="SAM01"]')).toBeVisible();

  await vender(A.page, 'SAM01', 'Rosa');
  await expect.poll(() => stockDe(B.page, 'SAM01')).toBe(9);

  // Las dos venden la misma unidad al mismo tiempo: el stock baja 2, no 1.
  await Promise.all([vender(A.page, 'SAM01', 'Ana'), vender(B.page, 'SAM01', 'Luz')]);
  await expect.poll(() => stockDe(A.page, 'SAM01')).toBe(7);
  await expect.poll(() => stockDe(B.page, 'SAM01')).toBe(7);

  // B sin internet: vende igual y se sincroniza al volver.
  await B.ctx.setOffline(true);
  await vender(B.page, 'BOU04', 'Carla');
  await expect.poll(() => stockDe(B.page, 'BOU04')).toBe(2);
  await expect(B.page.locator('[data-sync]')).toHaveAttribute('data-sync', 'off');
  await A.page.waitForTimeout(1500);
  expect(await stockDe(A.page, 'BOU04')).toBe(3);
  await B.ctx.setOffline(false);
  await expect.poll(() => stockDe(A.page, 'BOU04'), { timeout: 20_000 }).toBe(2);

  // Abono desde A y borrado del pago desde B (arrayUnion / arrayRemove)
  await A.page.goto('/#/ventas');
  await A.page.getByRole('tab', { name: 'Por cobrar' }).click();
  await A.page.locator('[data-debtor="Carla"] [data-sale]').first().click();
  await A.page.getByRole('dialog').getByRole('button', { name: 'Todo' }).click();
  await A.page.getByRole('dialog').getByRole('button', { name: 'Registrar pago' }).click();
  await B.page.goto('/#/ventas');
  await expect(B.page.locator('[data-sale]').filter({ hasText: 'Carla' })).toContainText('Pagado');
  await B.page.locator('[data-sale]').filter({ hasText: 'Carla' }).click();
  await B.page.getByRole('dialog').getByRole('button', { name: 'Borrar pago' }).click();
  await A.page.keyboard.press('Escape');
  await expect(A.page.locator('[data-debtor="Carla"]')).toContainText('Crédito'); // volvió a deber

  expect([...A.page.errors, ...B.page.errors]).toEqual([]);
  await A.ctx.close(); await B.ctx.close();
});

test('foto grande: se guarda aparte, la otra usuaria la ve en grande y se borra con el producto', async ({ browser, request }) => {
  const A = await phone(browser, 'persona1@gmail.com');
  await A.page.locator('[data-product="BOU04"]').click();
  await A.page.getByRole('dialog').getByTestId('hero-sin-foto').click();
  await A.page.getByRole('dialog').getByTestId('foto-galeria').setInputFiles(FOTO);
  await expect(A.page.getByText('Foto guardada')).toBeVisible();
  await expect.poll(async () => (await doc(request, 'fotos', 'BOU04'))?.src?.stringValue?.length || 0).toBeGreaterThan(50_000);
  const thumb = (await doc(request, 'productos', 'BOU04')).foto.stringValue;
  expect(thumb.length).toBeLessThan(60_000);

  const B = await phone(browser, 'persona2@gmail.com');
  await B.page.locator('[data-product="BOU04"]').click();
  const hero = B.page.getByRole('dialog').getByTestId('hero-foto').locator('img');
  await expect.poll(() => hero.evaluate((i) => i.naturalWidth)).toBeGreaterThan(1000);
  await B.page.keyboard.press('Escape');

  await A.page.keyboard.press('Escape');
  await A.page.locator('[data-product="BOU04"]').click();
  await A.page.getByRole('dialog').getByRole('button', { name: 'Editar' }).click();
  await A.page.getByRole('dialog').getByRole('button', { name: 'Eliminar' }).click();
  await expect.poll(() => doc(request, 'fotos', 'BOU04')).toBeNull();
  await expect.poll(() => doc(request, 'productos', 'BOU04')).toBeNull();
  expect([...A.page.errors, ...B.page.errors]).toEqual([]);
  await A.ctx.close(); await B.ctx.close();
});

test('una cuenta que no está en las reglas no ve nada', async ({ browser }) => {
  const C = await phone(browser, 'intrusa@gmail.com');
  await expect(C.page.getByText(/no tiene acceso/)).toBeVisible();
  await expect(C.page.locator('[data-product]')).toHaveCount(0);
  await C.ctx.close();
});
