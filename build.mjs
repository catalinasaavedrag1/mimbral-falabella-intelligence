// Genera:
//   dist/web/index.html  → versión publicable (GitHub Pages), SIN datos: cada persona carga su Excel.
//   dist/mimbral-falabella-intelligence.html → versión local con los datos del Excel de data/ incrustados
//     (sólo columnas no personales). No se publica ni se sube a git.
import { build } from 'esbuild';
import { readFileSync, writeFileSync, mkdirSync, readdirSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as XLSX from 'xlsx';
import { parseOrders, sheetToMatrices } from './src/engine/index.js';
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
const files = existsSync(dataDir) ? readdirSync(dataDir).filter((f) => /\.(xlsx|xls|csv)$/i.test(f)).sort() : [];
if (files.length) {
  const f = files[files.length - 1];
  const wb = XLSX.read(readFileSync(join(dataDir, f)), { cellNF: true, dense: true });
  const m = sheetToMatrices(XLSX, wb);
  const { rows, audit } = parseOrders(m.raw, m.text, { archivo: f, hoja: m.name });
  const payload = { rows: encodeRows(rows), audit, archivos: [{ nombre: f, fecha: new Date().toISOString(), filas: rows.length, modo: 'incluido' }] };
  const tag = `<script>window.__MFI_DATA__=${JSON.stringify(payload).replace(/</g, '\\u003c')};</script>`;
  const html = page(tag);
  writeFileSync(join(ROOT, 'dist/mimbral-falabella-intelligence.html'), html);
  console.log(`Local con datos de ${f}: dist/mimbral-falabella-intelligence.html (${(Buffer.byteLength(html) / 1e6).toFixed(2)} MB, ${rows.length} líneas)`);
}
