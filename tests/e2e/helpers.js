import { test as base, expect } from '@playwright/test';

export const PRODUCTOS = [
  { id: '01', codigo: 'SAM01', categoria: 'Skincare', marca: 'Sampar', producto: 'Masks', cantInicial: 10, entradas: 0, salidas: 0, ubicacion: 'A1', costoPEN: 8, pVentaPEN: 20, pOfertaPEN: 18, foto: '' },
  { id: '02', codigo: 'KMHC04', categoria: 'Makeup', marca: 'Kiko Milano', producto: 'Huge Couture 04 blurring lip liner', cantInicial: 5, entradas: 0, salidas: 0, ubicacion: '', costoPEN: 30, pVentaPEN: 64, pOfertaPEN: 49, foto: '' },
  { id: '03', codigo: 'BOU04', categoria: 'Makeup', marca: 'Bourjois', producto: 'Labial rojo N° 4 Hiphip Pink', cantInicial: 2, entradas: 0, salidas: 0, ubicacion: '', costoPEN: 20, pVentaPEN: 46, pOfertaPEN: 42, foto: '' },
  { id: '04', codigo: 'ALT345', categoria: 'Skincare', marca: 'Dr. Althea', producto: '345 relief cream', cantInicial: 5, entradas: 0, salidas: 0, ubicacion: 'B2', costoPEN: 67, pVentaPEN: 122, pOfertaPEN: 97, foto: '' },
  { id: '05', codigo: 'BJ01', categoria: 'Skincare', marca: 'Beauty of Joseon', producto: 'Bloqueador en barra', cantInicial: 1, entradas: 0, salidas: 1, ubicacion: '', costoPEN: 40, pVentaPEN: 80, pOfertaPEN: 72, foto: '' },
  { id: '06', codigo: 'APL01', categoria: 'Skincare', marca: 'APLB', producto: 'Glutathione Niacinamide Beauty tablet', cantInicial: 3, entradas: 0, salidas: 0, ubicacion: '', costoPEN: 0, pVentaPEN: 0, pOfertaPEN: 0, foto: '' },
];

/** Página con datos de prueba cargados y diálogos (confirm/alert) aceptados y registrados. */
export const test = base.extend({
  app: async ({ page }, use) => {
    const dialogs = [];
    const errors = [];
    page.on('dialog', (d) => { dialogs.push(d.message()); d.accept(); });
    page.on('pageerror', (e) => errors.push(e.message));
    const app = {
      page, dialogs, errors,
      async seed({ productos = PRODUCTOS, ventas = [], movimientos = [] } = {}) {
        await page.goto('/');
        await page.evaluate(({ productos, ventas, movimientos }) => {
          localStorage.clear();
          localStorage.setItem('ajvc.products.v1', JSON.stringify(productos));
          localStorage.setItem('ajvc.sales.v1', JSON.stringify(ventas));
          localStorage.setItem('ajvc.transactions.v1', JSON.stringify(movimientos));
        }, { productos, ventas, movimientos });
        await page.reload();
      },
      go: (hash) => page.goto(`/#${hash}`),
      /** Lee el estado guardado en el celular. */
      async data() {
        return page.evaluate(() => {
          const ps = JSON.parse(localStorage.getItem('ajvc.products.v1') || '[]');
          return {
            productos: ps,
            stock: Object.fromEntries(ps.map((p) => [p.codigo || p.id, p.cantInicial + p.entradas - p.salidas])),
            ventas: JSON.parse(localStorage.getItem('ajvc.sales.v1') || '[]'),
            movimientos: JSON.parse(localStorage.getItem('ajvc.transactions.v1') || '[]'),
            carrito: JSON.parse(localStorage.getItem('ajvc.cart.v1') || '[]'),
            fotos: JSON.parse(localStorage.getItem('ajvc.fotos.v1') || '{}'),
          };
        });
      },
      /** Busca por código en el escáner (sin cámara). */
      async buscarCodigo(code) {
        await app.go('/escaner');
        await page.getByLabel('Código').fill(code);
        await page.getByRole('button', { name: 'Buscar' }).click();
      },
    };
    await use(app);
    expect(errors, 'errores de JavaScript en la página').toEqual([]);
  },
});

export { expect };
