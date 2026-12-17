// Tabla genérica: ordenar por cualquier columna, seleccionar varias filas, copiar SKU (uno o en masa),
// buscar dentro de la tabla y exportar a Excel con formatos. La selección se mantiene al cambiar de página.

import { esc, fmtInt, fmtMoney, fmtPct, fmtDec, dayLabel, varHtml, copyText, toast } from './dom.js';
import { norm, dayKey } from '../../engine/util.js';

const STATE = new Map(); // id → { key, dir, page, sel:Set, q }

export function tableState(id) {
  let s = STATE.get(id);
  if (!s) STATE.set(id, (s = { key: null, dir: null, page: 1, sel: new Set(), q: '' }));
  return s;
}

function cellHtml(c, r) {
  if (c.html) return c.html(r);
  const v = c.v(r);
  switch (c.type) {
    case 'sku': return `<span class="sku">${esc(v)}<button class="cp" data-cp="${esc(v)}" title="Copiar SKU">⧉</button></span>`;
    case 'int': return v === null || v === undefined ? '<span class="muted">—</span>' : fmtInt(v);
    case 'money': return v === null || v === undefined ? '<span class="muted">—</span>' : fmtMoney(v);
    case 'pct': return v === null || v === undefined ? '<span class="muted">—</span>' : fmtPct(v, c.digits ?? 0);
    case 'var': return varHtml(v);
    case 'dec': return v === null || v === undefined ? '<span class="muted">—</span>' : fmtDec(v, c.digits ?? 1);
    case 'date': return v === null || v === undefined ? '<span class="muted">—</span>' : dayLabel(v);
    default: return esc(v ?? '');
  }
}
const isNum = (c) => ['int', 'money', 'pct', 'var', 'dec', 'date'].includes(c.type) || c.num;

function sortRows(rows, col, dir) {
  if (!col) return rows;
  const val = col.sv || col.v;
  const k = dir === 'asc' ? 1 : -1;
  return [...rows].sort((a, b) => {
    const x = val(a), y = val(b);
    const nx = x === null || x === undefined || (typeof x === 'number' && !Number.isFinite(x));
    const ny = y === null || y === undefined || (typeof y === 'number' && !Number.isFinite(y));
    if (nx && ny) return 0;
    if (nx) return 1;
    if (ny) return -1;
    if (typeof x === 'number' && typeof y === 'number') return (x - y) * k;
    return String(x).localeCompare(String(y), 'es', { numeric: true }) * k;
  });
}

/**
 * @param {HTMLElement} el
 * @param {object} cfg  { id, title, columns, rows, key, sku, sort, pageSize, exportName, onRow, footer, note, app }
 */
export function renderTable(el, cfg) {
  const st = tableState(cfg.id);
  const cols = cfg.columns.filter((c) => !c.hidden);
  if (!st.key && cfg.sort) { st.key = cfg.sort.key; st.dir = cfg.sort.dir; }
  const keyOf = cfg.key || ((r) => r.sku);
  const skuOf = cfg.sku === null ? null : cfg.sku || ((r) => r.sku);
  const pageSize = cfg.pageSize || 100;

  const draw = () => {
    let rows = cfg.rows;
    if (st.q) {
      const toks = norm(st.q).split(' ').filter(Boolean);
      rows = rows.filter((r) => {
        const hay = norm(cols.filter((c) => c.type === 'sku' || c.type === 'text' || c.search).map((c) => c.v(r)).join(' '));
        return toks.every((t) => hay.includes(t));
      });
    }
    const col = cfg.columns.find((c) => c.key === st.key);
    rows = sortRows(rows, col, st.dir);
    const shown = rows.slice(0, st.page * pageSize);
    // Limpia selecciones que ya no existen en los datos.
    const keys = new Set(cfg.rows.map(keyOf));
    for (const k of [...st.sel]) if (!keys.has(k)) st.sel.delete(k);
    const nSel = st.sel.size;
    const allSel = rows.length > 0 && rows.every((r) => st.sel.has(keyOf(r)));
    const foot = cfg.footer ? cfg.footer(rows) : null;
    el.innerHTML = `
      <div class="tbl-wrap">
        <div class="tbl-bar">
          ${cfg.title ? `<span class="t">${esc(cfg.title)}</span>` : ''}
          <span class="cnt">${fmtInt(rows.length)} ${rows.length === 1 ? 'fila' : 'filas'}${nSel ? ` · ${nSel} seleccionadas <button class="btn link sm" data-act="clear">quitar</button>` : ''}</span>
          ${cfg.barExtra || ''}
          <span class="sp"></span>
          <input class="ctl tq" data-act="q" placeholder="Buscar en la tabla" value="${esc(st.q)}">
          ${skuOf ? `<button class="btn sm" data-act="copy" title="Copia los SKU seleccionados (o todos los de la tabla), uno por línea">Copiar SKU${nSel ? ` (${nSel})` : ''}</button>` : ''}
          <button class="btn sm" data-act="xlsx" title="Exporta ${nSel ? 'las filas seleccionadas' : 'todas las filas filtradas'} con todas las columnas">Excel${nSel ? ` (${nSel})` : ''}</button>
        </div>
        <div class="tbl-scroll">
          <table class="t">
            <thead><tr>
              ${skuOf ? `<th class="ck nosort"><input type="checkbox" data-act="all" ${allSel ? 'checked' : ''} title="Seleccionar todas las filas filtradas"></th>` : ''}
              ${cols.map((c) => `<th class="${isNum(c) ? 'num' : ''}${c.nosort ? ' nosort' : ''}" data-sort="${esc(c.key)}" title="${esc(c.title || '')}">${esc(c.label)}${st.key === c.key ? `<span class="ar">${st.dir === 'asc' ? '▲' : '▼'}</span>` : ''}</th>`).join('')}
            </tr></thead>
            <tbody>
              ${shown.map((r) => {
                const k = keyOf(r);
                const sel = st.sel.has(k);
                return `<tr data-k="${esc(k)}" class="${sel ? 'sel' : ''}${cfg.openKey && cfg.openKey === k ? ' open' : ''}">
                  ${skuOf ? `<td class="ck"><input type="checkbox" data-act="one" ${sel ? 'checked' : ''}></td>` : ''}
                  ${cols.map((c) => `<td class="${isNum(c) ? 'num' : ''}${c.cls ? ' ' + c.cls : ''}">${cellHtml(c, r)}</td>`).join('')}
                </tr>`;
              }).join('')}
            </tbody>
            ${foot ? `<tfoot><tr>${skuOf ? '<td></td>' : ''}${cols.map((c) => `<td class="${isNum(c) ? 'num' : ''}">${foot[c.key] ?? ''}</td>`).join('')}</tr></tfoot>` : ''}
          </table>
          ${rows.length ? '' : `<div class="empty">${esc(cfg.empty || 'Sin filas con los filtros actuales.')}</div>`}
        </div>
        ${rows.length > shown.length ? `<div class="tbl-foot"><button class="btn sm" data-act="more">Mostrar ${fmtInt(Math.min(pageSize, rows.length - shown.length))} más (${fmtInt(rows.length - shown.length)} restantes)</button> <button class="btn link sm" data-act="allpages">Mostrar todas</button></div>` : ''}
      </div>`;
    el._rows = rows;
  };

  draw();
  if (el._bound) { el._cfg = cfg; el._draw = draw; return; }
  el._bound = true;
  el._cfg = cfg; el._draw = draw;
  el.addEventListener('click', async (e) => {
    const c = el._cfg, d = el._draw;
    const kOf = c.key || ((r) => r.sku);
    const sOf = c.sku === null ? null : c.sku || ((r) => r.sku);
    const cp = e.target.closest('[data-cp]');
    if (cp) { e.stopPropagation(); await copyText(cp.dataset.cp); toast(`SKU ${cp.dataset.cp} copiado`); return; }
    const act = e.target.closest('[data-act]')?.dataset.act;
    const s = tableState(c.id);
    if (act === 'one') { const k = e.target.closest('tr').dataset.k; s.sel.has(k) ? s.sel.delete(k) : s.sel.add(k); d(); return; }
    if (act === 'all') { const rows = el._rows || []; const all = rows.every((r) => s.sel.has(kOf(r))); for (const r of rows) all ? s.sel.delete(kOf(r)) : s.sel.add(kOf(r)); d(); return; }
    if (act === 'clear') { s.sel.clear(); d(); return; }
    if (act === 'more') { s.page++; d(); return; }
    if (act === 'allpages') { s.page = 1e6; d(); return; }
    if (act === 'copy') {
      const rows = (el._rows || []).filter((r) => !s.sel.size || s.sel.has(kOf(r)));
      const skus = [...new Set(rows.map(sOf))];
      await copyText(skus.join('\n'));
      toast(`${skus.length} SKU copiados`);
      return;
    }
    if (act === 'xlsx') { exportRows(c, (el._rows || []).filter((r) => !s.sel.size || s.sel.has(kOf(r)))); return; }
    if (act === 'q' || e.target.closest('td.ck') || e.target.closest('input,select,button,a')) return;
    const th = e.target.closest('th[data-sort]');
    if (th && !th.classList.contains('nosort')) {
      const key = th.dataset.sort;
      const col = c.columns.find((x) => x.key === key);
      if (s.key === key) s.dir = s.dir === 'asc' ? 'desc' : 'asc';
      else { s.key = key; s.dir = isNum(col) ? 'desc' : 'asc'; }
      d();
      return;
    }
    const tr = e.target.closest('tbody tr');
    if (tr && c.onRow) {
      const row = (el._rows || []).find((r) => String(kOf(r)) === tr.dataset.k);
      if (row) c.onRow(row);
    }
  });
  el.addEventListener('input', (e) => {
    if (e.target.dataset.act !== 'q') return;
    const s = tableState(el._cfg.id);
    s.q = e.target.value; s.page = 1;
    const pos = e.target.selectionStart;
    el._draw();
    const inp = el.querySelector('[data-act="q"]');
    inp.focus(); inp.setSelectionRange(pos, pos);
  });
}

const FMT = { int: '#,##0', money: '"$"#,##0', pct: '0.0%', var: '0.0%', dec: '0.00' };

export function exportRows(cfg, rows) {
  const XLSX = globalThis.XLSX;
  if (!XLSX) { toast('No se pudo cargar la librería de Excel'); return; }
  const cols = cfg.columns.filter((c) => c.exp !== false);
  const header = cols.map((c) => c.expLabel || c.label);
  const aoa = [header];
  for (const r of rows) {
    aoa.push(cols.map((c) => {
      const v = c.xv ? c.xv(r) : c.v(r);
      if (v === null || v === undefined || (typeof v === 'number' && !Number.isFinite(v))) return null;
      if (c.type === 'date') return dayKey(v);
      if (c.type === 'sku' || c.type === 'text') return String(v);
      return v;
    }));
  }
  const ws = XLSX.utils.aoa_to_sheet(aoa);
  // Formatos numéricos y SKU como texto (conserva ceros iniciales).
  cols.forEach((c, ci) => {
    const fmt = FMT[c.type];
    for (let ri = 1; ri < aoa.length; ri++) {
      const ref = XLSX.utils.encode_cell({ r: ri, c: ci });
      const cell = ws[ref];
      if (!cell) continue;
      if (c.type === 'sku') { cell.t = 's'; cell.z = '@'; }
      else if (fmt && cell.t === 'n') cell.z = fmt;
    }
  });
  ws['!cols'] = cols.map((c) => ({ wch: c.type === 'text' ? Math.min(60, Math.max(12, (c.wch || 30))) : c.type === 'sku' ? 13 : Math.max(10, (c.expLabel || c.label).length + 2) }));
  ws['!autofilter'] = { ref: XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: Math.max(0, aoa.length - 1), c: cols.length - 1 } }) };
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, (cfg.sheet || 'Reporte').slice(0, 31));
  const meta = cfg.app?.exportMeta ? cfg.app.exportMeta(cfg.title || cfg.exportName, rows.length) : null;
  if (meta) XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(meta), 'Filtros y notas');
  const d = new Date();
  const stamp = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
  XLSX.writeFile(wb, `MFI_${cfg.exportName || cfg.id}_${stamp}.xlsx`, { compression: true });
  toast(`Excel exportado: ${rows.length} filas`);
}
