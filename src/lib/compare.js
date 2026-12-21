// Compara el Excel con lo que hay en la app, código por código.
import { norm, parseNumber } from './importer.js';

const cleanCode = (s) => {
  // Google Sheets a veces convierte códigos numéricos en número (46267.0)
  if (typeof s === 'number' && Number.isFinite(s)) return String(Math.trunc(s));
  return String(s ?? '').trim().toUpperCase().replace(/\//g, '-').replace(/\s+/g, '');
};

const round = (v, alSol) => (v == null ? null : alSol ? Math.round(v) : Math.round(v * 100) / 100);
const same = (a, b) => Math.abs((Number(a) || 0) - (Number(b) || 0)) < 0.005;

// Palabras que no ayudan a distinguir productos.
const STOP = new Set(['de', 'la', 'el', 'y', 'en', 'con', 'the', 'by', 'n', 'no', 'mini', 'set', 'limited', 'edition', 'holiday']);
function tokens(s, marca) {
  const skip = new Set(norm(marca).split(' '));
  return norm(s).replace(/n\s*°/g, ' ').split(' ').filter((t) => t && !STOP.has(t) && !skip.has(t));
}

/**
 * Compara dos nombres de producto:
 *  'igual'    → mismas palabras;
 *  'parecido' → cambia alguna palabra (puede ser un cambio de nombre o un error de tipeo);
 *  'distinto' → cambia el número (tono, tamaño) o casi no comparten palabras.
 */
export function nameMatch(a, b, marca = '') {
  const ta = tokens(a, marca), tb = tokens(b, marca);
  if (!ta.length || !tb.length) return 'igual';
  const nums = (t) => t.filter((x) => /^\d+$/.test(x)).map(Number).sort((x, y) => x - y).join(',');
  if (nums(ta) !== nums(tb) && nums(ta) && nums(tb)) return 'distinto';
  const A = new Set(ta), B = new Set(tb);
  const inter = [...A].filter((x) => B.has(x)).length;
  if (inter === A.size && inter === B.size) return 'igual';
  return inter / Math.min(A.size, B.size) >= 0.5 ? 'parecido' : 'distinto';
}

/** Busca la columna de "Compradora" (filas ya vendidas en hojas tipo 2026InventarioF). */
function compradoraCol(rows, headerIdx) {
  if (headerIdx < 0) return -1;
  return (rows[headerIdx] || []).findIndex((h) => ['compradora', 'comprador', 'vendido a', 'cliente'].includes(norm(h)));
}

/**
 * rows/headerIdx/mapping: como en el importador. products: los de la app.
 * Devuelve { items, soloApp } donde cada item tiene { codigo, tipo, ... }.
 *   tipo: 'ok' | 'precio' | 'otro-producto' | 'falta' | 'conflicto'
 */
export function compareWithSheet(rows, headerIdx, mapping, products, { alSol = true } = {}) {
  const get = (r, k) => (mapping[k] != null ? r[mapping[k]] : undefined);
  const compCol = compradoraCol(rows, headerIdx);
  const byCode = new Map();

  rows.forEach((r, i) => {
    if (i <= headerIdx || !r) return;
    const codigo = cleanCode(get(r, 'codigo'));
    const producto = String(get(r, 'producto') ?? '').trim();
    if (!codigo || !producto) return;
    const g = byCode.get(codigo) || { codigo, filas: [], variantes: [], cantidad: 0, vendidas: 0, marca: '', categoria: '' };
    const venta = round(parseNumber(get(r, 'venta')), alSol);
    const oferta = round(parseNumber(get(r, 'oferta')), alSol);
    const costo = mapping.costo != null ? Math.round((parseNumber(get(r, 'costo')) ?? 0) * 100) / 100 || null : null;
    const cant = mapping.cantidad != null ? Math.round(parseNumber(get(r, 'cantidad')) || 0) : 0;
    g.filas.push(i + 1);
    g.cantidad += cant;
    if (compCol >= 0 && String(r[compCol] ?? '').trim()) g.vendidas += cant;
    g.marca ||= String(get(r, 'marca') ?? '').trim();
    g.categoria ||= String(get(r, 'categoria') ?? '').trim();
    // Variantes distintas del mismo código (otro nombre u otro precio)
    // (un error de tipeo con el mismo precio no cuenta como otra variante)
    if (!g.variantes.some((v) => nameMatch(v.producto, producto, g.marca) !== 'distinto' && same(v.venta, venta) && same(v.oferta, oferta))) {
      g.variantes.push({ producto, venta, oferta, costo, fila: i + 1 });
    }
    byCode.set(codigo, g);
  });

  const index = new Map();
  for (const p of products) {
    if (p.codigo) index.set(String(p.codigo).toUpperCase(), p);
    if (!index.has(String(p.id).toUpperCase())) index.set(String(p.id).toUpperCase(), p);
  }

  const items = [];
  const vistos = new Set();
  for (const g of byCode.values()) {
    const p = index.get(g.codigo);
    if (p) vistos.add(p.id);
    // El mismo código con otro producto u otro precio en otra fila: hay que decidir a mano.
    if (g.variantes.length > 1) {
      items.push({ ...g, tipo: 'conflicto', producto: p });
      continue;
    }
    const v = g.variantes[0];
    if (!p) {
      items.push({ ...g, ...v, tipo: 'falta', stock: Math.max(0, g.cantidad - g.vendidas) });
      continue;
    }
    const cambios = {};
    if (v.venta != null && !same(v.venta, p.pVentaPEN)) cambios.pVentaPEN = v.venta;
    if (mapping.oferta != null && v.oferta != null && !same(v.oferta, p.pOfertaPEN)) cambios.pOfertaPEN = v.oferta;
    if (v.costo != null && !same(v.costo, p.costoPEN)) cambios.costoPEN = v.costo;
    const nombre = nameMatch(p.producto, v.producto, p.marca || g.marca);
    const stockExcel = mapping.cantidad != null ? Math.max(0, g.cantidad - g.vendidas) : null;
    items.push({
      ...g, ...v, producto: v.producto, app: p, cambios, stockExcel,
      // Nombre algo distinto y además otro precio: casi seguro es otro producto con el mismo código.
      tipo: nombre === 'distinto' || (nombre === 'parecido' && cambios.pVentaPEN != null) ? 'otro-producto'
        : nombre === 'parecido' ? 'nombre' : Object.keys(cambios).length ? 'precio' : 'ok',
    });
  }
  const soloApp = products.filter((p) => !vistos.has(p.id));
  const orden = { conflicto: 0, 'otro-producto': 1, nombre: 2, precio: 3, falta: 4, ok: 5 };
  items.sort((a, b) => orden[a.tipo] - orden[b.tipo] || a.codigo.localeCompare(b.codigo));
  return { items, soloApp };
}
