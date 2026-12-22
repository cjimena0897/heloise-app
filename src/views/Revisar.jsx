import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, ArrowRight, CircleCheck, FileSpreadsheet, LoaderCircle, TriangleAlert, Upload } from 'lucide-react';
import { applyReview, money, useProducts } from '../store.js';
import { detectColumns } from '../lib/importer.js';
import { compareWithSheet } from '../lib/compare.js';
import { bestSheet, readSpreadsheetFile } from '../lib/sheets.js';
import { Button } from '../components/ui/button.jsx';
import { Card, CardContent } from '../components/ui/card.jsx';
import { Badge } from '../components/ui/badge.jsx';
import { Chip, ChipRow } from '../components/ui/chips.jsx';
import { PageHeader } from '../components/Page.jsx';
import { useToast } from '../components/Toast.jsx';
import { cn } from '../lib/utils.js';

const TIPOS = {
  conflicto: { label: 'Código repetido', variant: 'destructive' },
  'otro-producto': { label: 'Otro producto', variant: 'destructive' },
  nombre: { label: 'Nombre distinto', variant: 'warning' },
  precio: { label: 'Precio distinto', variant: 'warning' },
  falta: { label: 'Falta en la app', variant: 'secondary' },
  ok: { label: 'Coincide', variant: 'success' },
};

const precio = (v) => (v == null ? '—' : money(v));

/** Marca por defecto lo que es seguro corregir; lo dudoso queda para que la persona decida. */
function defaults(items) {
  const sel = {};
  for (const it of items) {
    if (it.tipo === 'precio' || (it.tipo === 'nombre' && Object.keys(it.cambios).length)) sel[`${it.codigo}:precio`] = true;
    if (it.tipo === 'nombre') sel[`${it.codigo}:nombre`] = false;
    if (it.tipo === 'otro-producto') sel[`${it.codigo}:excel`] = false;
    if (it.tipo === 'falta') sel[`${it.codigo}:crear`] = true;
  }
  return sel;
}

export default function Revisar() {
  const navigate = useNavigate();
  const toast = useToast();
  const products = useProducts();
  const fileRef = useRef(null);
  const [sheets, setSheets] = useState(null);
  const [sheetIdx, setSheetIdx] = useState(0);
  const [fileName, setFileName] = useState('');
  const [loading, setLoading] = useState(false);
  const [alSol, setAlSol] = useState(true);
  const [filtro, setFiltro] = useState('revisar');
  const [sel, setSel] = useState({});
  const [hecho, setHecho] = useState(null);

  const rows = sheets?.[sheetIdx]?.data || [];
  const detected = useMemo(() => detectColumns(rows), [rows]);
  const result = useMemo(
    () => (rows.length && detected.mapping.codigo != null ? compareWithSheet(rows, detected.headerIdx, detected.mapping, products, { alSol }) : null),
    [rows, detected, products, alSol]
  );
  // Selecciones por defecto cada vez que cambia el archivo, la hoja o el redondeo (no al cambiar los productos).
  const resultKey = `${fileName}|${sheetIdx}|${alSol}|${result ? 'r' : ''}`;
  useEffect(() => { if (result) setSel(defaults(result.items)); }, [resultKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const counts = useMemo(() => {
    const c = { conflicto: 0, 'otro-producto': 0, nombre: 0, precio: 0, falta: 0, ok: 0 };
    for (const it of result?.items || []) c[it.tipo]++;
    return c;
  }, [result]);
  const pendientes = counts.conflicto + counts['otro-producto'] + counts.nombre + counts.precio + counts.falta;

  const shown = (result?.items || []).filter((it) => (filtro === 'revisar' ? it.tipo !== 'ok' : filtro === 'todos' ? true : it.tipo === filtro));

  async function onFile(e) {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    setLoading(true);
    setHecho(null);
    try {
      const all = await readSpreadsheetFile(f);
      setSheets(all);
      setSheetIdx(bestSheet(all, ['2026InventarioF']));
      setFileName(f.name);
    } catch (err) {
      alert(err.message || 'No se pudo leer el archivo');
    } finally {
      setLoading(false);
    }
  }

  function buildCambios() {
    const cambios = [];
    for (const it of result.items) {
      const data = {};
      if (sel[`${it.codigo}:precio`]) Object.assign(data, it.cambios);
      if (sel[`${it.codigo}:nombre`]) data.producto = it.producto;
      if (sel[`${it.codigo}:excel`]) {
        Object.assign(data, { producto: it.producto, pVentaPEN: it.venta ?? it.app.pVentaPEN });
        if (it.oferta != null) data.pOfertaPEN = it.oferta;
        if (it.costo != null) data.costoPEN = it.costo;
      }
      if (Object.keys(data).length && it.app) cambios.push({ tipo: 'actualizar', id: it.app.id, codigo: it.codigo, data });
      if (it.tipo === 'falta' && sel[`${it.codigo}:crear`]) {
        cambios.push({
          tipo: 'crear', codigo: it.codigo, producto: it.producto, marca: it.marca, categoria: it.categoria,
          stock: it.stock, pVentaPEN: it.venta ?? 0, pOfertaPEN: it.oferta ?? 0, costoPEN: it.costo ?? 0,
        });
      }
    }
    return cambios;
  }
  const cambios = result ? buildCambios() : [];

  function aplicar() {
    const act = cambios.filter((c) => c.tipo === 'actualizar').length;
    const cre = cambios.filter((c) => c.tipo === 'crear').length;
    if (!confirm(`¿Aplicar ${cambios.length} cambios? Se actualizan ${act} productos y se crean ${cre}. El stock de los productos que ya existen no cambia.`)) return;
    const r = applyReview(cambios);
    setHecho(r);
    toast(`Listo: ${r.actualizados} actualizados, ${r.creados} creados`);
    if (r.errores.length) alert(`No se pudieron aplicar ${r.errores.length}:\n${r.errores.join('\n')}`);
    window.scrollTo(0, 0);
  }

  const toggle = (k) => setSel((s) => ({ ...s, [k]: !s[k] }));

  return (
    <div className="flex flex-col gap-4">
      <div className="-mb-2">
        <Button variant="ghost" size="sm" className="-ml-2 text-muted-foreground" onClick={() => navigate('/inventario')}><ArrowLeft /> Inventario</Button>
      </div>
      <PageHeader title="Revisar con Excel" description="Compara tu Excel con la app, código por código: precios, productos y códigos que faltan." />

      <Card>
        <CardContent className="flex flex-col gap-3">
          <p className="text-sm text-muted-foreground">
            En Google Sheets: <b className="text-foreground">Archivo → Descargar → Microsoft Excel (.xlsx)</b> y súbelo aquí. No se cambia nada hasta que tú lo confirmes.
          </p>
          <Button variant="outline" size="lg" onClick={() => fileRef.current?.click()} disabled={loading}>
            {loading ? <LoaderCircle className="animate-spin" /> : <Upload />}
            {fileName || 'Elegir archivo'}
          </Button>
          <input ref={fileRef} type="file" accept=".xlsx,.csv,.tsv,.txt" className="hidden" onChange={onFile} data-testid="revisar-archivo" />
          {sheets && sheets.length > 1 && (
            <div className="flex flex-col gap-2">
              <span className="text-sm font-medium">Hoja</span>
              <ChipRow>
                {sheets.map((s, i) => (
                  <Chip key={s.sheet} active={i === sheetIdx} onClick={() => setSheetIdx(i)}>{s.sheet}</Chip>
                ))}
              </ChipRow>
            </div>
          )}
          {sheets && (
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={alSol} onChange={(e) => setAlSol(e.target.checked)} className="size-4 accent-[var(--primary)]" />
              Redondear precios al sol, como se ven en el Excel
            </label>
          )}
          {sheets && !result && (
            <p className="flex items-start gap-2 text-sm text-warning">
              <TriangleAlert className="mt-0.5 size-4 shrink-0" /> Esta hoja no tiene una columna de código. Elige otra hoja.
            </p>
          )}
        </CardContent>
      </Card>

      {hecho && (
        <Card className="border-success/30 bg-success-soft">
          <CardContent className="flex items-center gap-3 text-sm">
            <CircleCheck className="size-5 shrink-0 text-success" />
            Cambios aplicados: {hecho.actualizados} productos actualizados y {hecho.creados} creados. La lista de abajo ya muestra cómo quedó.
          </CardContent>
        </Card>
      )}

      {result && (
        <>
          <div className="grid grid-cols-3 gap-2 text-center">
            <Stat n={counts.ok} label="Coinciden" tone="success" />
            <Stat n={pendientes} label="Con diferencias" tone={pendientes ? 'warning' : 'success'} />
            <Stat n={result.soloApp.length} label="Solo en la app" />
          </div>

          <ChipRow>
            <Chip active={filtro === 'revisar'} onClick={() => setFiltro('revisar')} count={pendientes}>Por revisar</Chip>
            {Object.entries(TIPOS).map(([k, t]) => counts[k] > 0 && (
              <Chip key={k} active={filtro === k} onClick={() => setFiltro(k)} count={counts[k]}>{t.label}</Chip>
            ))}
          </ChipRow>

          {shown.length === 0 && (
            <Card><CardContent className="flex items-center gap-2 text-sm"><CircleCheck className="size-5 text-success" /> Todo coincide con el Excel.</CardContent></Card>
          )}

          <div className="flex flex-col gap-2">
            {shown.map((it) => <ItemCard key={it.codigo} it={it} sel={sel} toggle={toggle} />)}
          </div>

          {result.soloApp.length > 0 && filtro === 'revisar' && (
            <details className="rounded-xl border bg-card p-4 text-sm">
              <summary className="cursor-pointer font-medium">{result.soloApp.length} productos están en la app pero no en esta hoja</summary>
              <p className="mt-2 text-xs text-muted-foreground">No se borran. Puede que estén en otra hoja o que ya no los vendan.</p>
              <ul className="mt-2 flex flex-col gap-1">
                {result.soloApp.slice(0, 200).map((p) => (
                  <li key={p.id} className="truncate"><span className="font-mono text-xs">{p.codigo || p.id}</span> · {p.producto}</li>
                ))}
              </ul>
            </details>
          )}

          <div className="sticky bottom-[calc(4.75rem+env(safe-area-inset-bottom))] z-20">
            <Button size="lg" className="w-full shadow-lg" onClick={aplicar} disabled={!cambios.length}>
              <ArrowRight /> Aplicar {cambios.length} cambios
            </Button>
          </div>
        </>
      )}

      {!sheets && (
        <Card>
          <CardContent className="flex items-start gap-3 text-sm text-muted-foreground">
            <FileSpreadsheet className="mt-0.5 size-5 shrink-0" />
            Revisa con tu hoja principal (por ejemplo <b className="text-foreground">2026InventarioF</b>). Se compara por código: el código de la etiqueta tiene que llevar al mismo producto y precio que en el Excel.
          </CardContent>
        </Card>
      )}
    </div>
  );
}

function Stat({ n, label, tone }) {
  return (
    <div className={cn('rounded-xl border bg-card p-3', tone === 'success' && 'text-success', tone === 'warning' && 'text-warning')}>
      <div className="text-2xl font-semibold tabular-nums">{n}</div>
      <div className="text-xs text-muted-foreground">{label}</div>
    </div>
  );
}

function Check({ checked, onChange, children }) {
  return (
    <label className="flex cursor-pointer items-start gap-2 rounded-lg bg-muted/60 p-2.5 text-sm">
      <input type="checkbox" checked={!!checked} onChange={onChange} className="mt-0.5 size-4 shrink-0 accent-[var(--primary)]" />
      <span>{children}</span>
    </label>
  );
}

function Lado({ titulo, nombre, venta, oferta, extra }) {
  return (
    <div className="min-w-0 rounded-lg border p-2.5">
      <div className="text-[11px] font-medium tracking-wide text-muted-foreground uppercase">{titulo}</div>
      <div className="mt-0.5 text-sm leading-snug font-medium">{nombre}</div>
      <div className="mt-1 text-xs text-muted-foreground tabular-nums">Venta {precio(venta)} · Oferta {precio(oferta)}</div>
      {extra && <div className="mt-0.5 text-xs text-muted-foreground">{extra}</div>}
    </div>
  );
}

function ItemCard({ it, sel, toggle }) {
  const t = TIPOS[it.tipo];
  return (
    <Card data-revisar={it.tipo} data-codigo={it.codigo} className="overflow-hidden">
      <CardContent className="flex flex-col gap-3 p-4">
        <div className="flex items-center justify-between gap-2">
          <span className="font-mono text-sm font-semibold">{it.codigo}</span>
          <Badge variant={t.variant}>{t.label}</Badge>
        </div>

        {it.tipo === 'conflicto' && (
          <>
            <p className="text-sm">En el Excel este código se usa para {it.variantes.length} cosas distintas. Al escanear la etiqueta solo puede salir una.</p>
            <ul className="flex flex-col gap-1.5">
              {it.variantes.map((v) => (
                <li key={v.fila} className="rounded-lg border p-2.5 text-sm">
                  <div className="font-medium">{v.producto}</div>
                  <div className="text-xs text-muted-foreground">Fila {v.fila} · Venta {precio(v.venta)} · Oferta {precio(v.oferta)}</div>
                </li>
              ))}
            </ul>
            <p className="text-xs text-muted-foreground">Dale un código distinto a uno de ellos en el Excel y en su etiqueta, y vuelve a revisar.</p>
          </>
        )}

        {(it.tipo === 'otro-producto' || it.tipo === 'nombre' || it.tipo === 'precio') && (
          <div className="grid grid-cols-2 gap-2">
            <Lado titulo="En la app" nombre={it.app.producto} venta={it.app.pVentaPEN} oferta={it.app.pOfertaPEN} extra={`Stock ${it.app.stockActual}`} />
            <Lado titulo="En el Excel" nombre={it.producto} venta={it.venta} oferta={it.oferta} extra={`Fila ${it.filas.join(', ')}`} />
          </div>
        )}

        {it.tipo === 'otro-producto' && (
          <>
            <p className="text-sm">El mismo código lleva a <b>otro producto</b>. Revisa qué producto tiene pegada la etiqueta <span className="font-mono">{it.codigo}</span>.</p>
            <Check checked={sel[`${it.codigo}:excel`]} onChange={() => toggle(`${it.codigo}:excel`)}>
              La etiqueta es de <b>{it.producto}</b>: usar el nombre y los precios del Excel
            </Check>
          </>
        )}

        {it.tipo === 'nombre' && (
          <Check checked={sel[`${it.codigo}:nombre`]} onChange={() => toggle(`${it.codigo}:nombre`)}>Usar el nombre del Excel</Check>
        )}

        {(it.tipo === 'precio' || (it.tipo === 'nombre' && Object.keys(it.cambios).length > 0)) && (
          <Check checked={sel[`${it.codigo}:precio`]} onChange={() => toggle(`${it.codigo}:precio`)}>
            Actualizar {Object.keys(it.cambios).map((k) => ({ pVentaPEN: 'venta', pOfertaPEN: 'oferta', costoPEN: 'costo' })[k]).join(', ')} con el Excel
          </Check>
        )}

        {it.tipo === 'falta' && (
          <>
            <div className="rounded-lg border p-2.5 text-sm">
              <div className="font-medium">{it.producto}</div>
              <div className="text-xs text-muted-foreground">
                {it.marca} · Venta {precio(it.venta)} · Oferta {precio(it.oferta)} · Stock {it.stock}{it.vendidas ? ` (${it.vendidas} vendidas)` : ''} · Fila {it.filas.join(', ')}
              </div>
              {it.venta == null && <div className="mt-1 text-xs text-warning">Sin precio en el Excel</div>}
            </div>
            <Check checked={sel[`${it.codigo}:crear`]} onChange={() => toggle(`${it.codigo}:crear`)}>Crear en la app con {it.stock} en stock</Check>
          </>
        )}

        {it.tipo === 'ok' && <p className="text-sm text-muted-foreground">{it.producto} · {precio(it.venta)}</p>}
      </CardContent>
    </Card>
  );
}
