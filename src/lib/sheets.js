import { detectColumns, parseText } from './importer.js';

/** Lee un .xlsx (todas sus hojas) o un .csv/.tsv. Devuelve [{ sheet, data }]. */
export async function readSpreadsheetFile(file) {
  if (/\.xlsx$/i.test(file.name)) {
    const { default: readXlsxFile } = await import('read-excel-file/browser');
    const all = await readXlsxFile(file);
    return all.map((s) => ({ sheet: s.sheet, data: s.data }));
  }
  if (/\.(csv|tsv|txt)$/i.test(file.name)) return [{ sheet: file.name, data: parseText(await file.text()) }];
  throw new Error('Usa un archivo .xlsx o .csv (en Google Sheets: Archivo → Descargar).');
}

/** La hoja que más parece un inventario (la que tiene más columnas reconocidas y más filas). */
export function bestSheet(sheets, prefer = []) {
  const byName = sheets.findIndex((s) => prefer.some((p) => s.sheet.toLowerCase() === p.toLowerCase()));
  if (byName >= 0) return byName;
  let best = 0, score = -1;
  sheets.forEach((s, i) => {
    const d = detectColumns(s.data);
    const sc = (d.mapping.codigo != null ? 10000 : 0) + Object.keys(d.mapping).length * 1000 + s.data.length;
    if (sc > score) { score = sc; best = i; }
  });
  return best;
}
