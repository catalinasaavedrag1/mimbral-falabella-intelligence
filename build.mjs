// Genera:
//   dist/web/index.html  → versión publicable (GitHub Pages), SIN datos: cada persona carga su Excel.
//   dist/mimbral-falabella-intelligence.html → versión local con los datos del Excel de data/ incrustados
//     (sólo columnas no personales). No se publica ni se sube a git.
import { build } from 'esbuild';
import { readFileSync, writeFileSync, mkdirSync, readdirSync, existsSync, statSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as XLSX from 'xlsx';
import { parseOrders, sheetToMatrices, mergeRows, fileSummary, combinedAudit } from './src/engine/index.js';
import { encodeRows } from './src/web/store.js';

const ROOT = dirname(fileURLToPath(import.meta.url));
const out = await build({ entryPoints: [join(ROOT, 'src/web/main.js')], bundle: true, format: 'iife', minify: true, write: false, target: ['es2020'], charset: 'utf8', legalComments: 'none' });
const appJs = out.outputFiles[0].text;
const css = readFileSync(join(ROOT, 'src/web/styles.css'), 'utf8');
const xlsxJs = readFileSync(join(ROOT, 'node_modules/xlsx/dist/xlsx.full.min.js'), 'utf8');
const tpl = readFileSync(join(ROOT, 'src/web/index.html'), 'utf8');
const safe = (s) => s.replace(/<\/script/gi, '<\\/script');
const page = (dataTag) => tpl
  .replace('/*CSS*/', () => css)
  .replace('<!--DATA-->', () => dataTag)
  .replace('/*XLSX*/', () => safe(xlsxJs))
  .replace('/*APP*/', () => safe(appJs));

mkdirSync(join(ROOT, 'dist/web'), { recursive: true });
writeFileSync(join(ROOT, 'dist/web/index.html'), page(''));
writeFileSync(join(ROOT, 'dist/web/.nojekyll'), '');
console.log(`Web (sin datos): dist/web/index.html (${(Buffer.byteLength(page('')) / 1e6).toFixed(2)} MB)`);

// Versión local con datos (si hay un Excel en data/).
const dataDir = join(ROOT, 'data');
// Todos los Excel de data/ se combinan como en la app: del más antiguo al más nuevo, por Item id gana el más nuevo.
const files = existsSync(dataDir) ? readdirSync(dataDir).filter((f) => /\.(xlsx|xls|csv)$/i.test(f)).sort((a, b) => statSync(join(dataDir, a)).mtimeMs - statSync(join(dataDir, b)).mtimeMs || a.localeCompare(b)) : [];
if (files.length) {
  let rows = [], porArchivo = [], ultima = null;
  const archivos = [];
  for (const f of files) {
    const wb = XLSX.read(readFileSync(join(dataDir, f)), { cellNF: true, dense: true });
    const m = sheetToMatrices(XLSX, wb);
    const p = parseOrders(m.raw, m.text, { archivo: f, hoja: m.name });
    const r = mergeRows(rows, p.rows);
    rows = r.rows;
    const sum = fileSummary(f, p.audit);
    porArchivo.push(sum);
    archivos.push({ nombre: f, fecha: new Date().toISOString(), filas: p.rows.length, nuevas: p.rows.length - r.reemplazadas, actualizadas: r.reemplazadas, rango: sum.rango, modo: 'incluido' });
    ultima = p.audit;
  }
  const audit = porArchivo.length === 1 ? { ...ultima, porArchivo, combinacion: null } : combinedAudit(porArchivo, rows, ultima);
  const payload = { rows: encodeRows(rows), audit, archivos };
  const f = files.join(' + ');
  const tag = `<script>window.__MFI_DATA__=${JSON.stringify(payload).replace(/</g, '\\u003c')};</script>`;
  const html = page(tag);
  writeFileSync(join(ROOT, 'dist/mimbral-falabella-intelligence.html'), html);
  console.log(`Local con datos de ${f}: dist/mimbral-falabella-intelligence.html (${(Buffer.byteLength(html) / 1e6).toFixed(2)} MB, ${rows.length} líneas)`);
}
