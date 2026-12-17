// Gráficos SVG mínimos: barras diarias (apiladas por modelo o canal), mini tendencias por SKU y curva de
// Pareto. Paleta validada (azul #0B4EA2 / celeste #29A8E0): el celeste tiene contraste < 3:1 con el blanco,
// por eso siempre va con leyenda, tooltip y tabla de cifras al lado.

import { esc, fmtInt, fmtMoney, fmtPct, dayLabel } from './dom.js';

export const AZUL = '#0B4EA2', CELESTE = '#29A8E0';
const SERIES = {
  modelo: [{ k: 'fbf', label: 'FBF', color: AZUL }, { k: 'ds', label: 'Dropshipping', color: CELESTE }],
  canal: [{ k: 'fal', label: 'Falabella', color: AZUL }, { k: 'sod', label: 'Sodimac', color: CELESTE }],
};

function topRounded(x, y, w, h, r) {
  if (h <= 0) return '';
  r = Math.min(r, w / 2, h);
  return `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`;
}

// Ancho útil para un gráfico dentro del contenido (se recalcula al cambiar el tamaño de la ventana).
export function chartWidth(min = 300, pad = 40) {
  const c = typeof document !== 'undefined' ? document.getElementById('content') : null;
  return Math.max(min, Math.min(1100, (c?.clientWidth || 900) - pad));
}

/**
 * @param {{dn:number,u:number,m?:number,fbf?:number,ds?:number,fal?:number,sod?:number,canc?:number}[]} serie
 * @param {{W?:object, stacked?:boolean|'modelo'|'canal', metric?:'u'|'m', width?:number, height?:number, atipicos?:number[], excluidos?:number[]}} o
 */
export function dailyChart(serie, o = {}) {
  if (!serie.length) return '<div class="muted small">Sin datos diarios.</div>';
  const metric = o.metric || 'u';
  const W = o.width || 640, H = o.height || 150, ml = metric === 'm' ? 48 : 34, mr = 6, mt = 14, mb = 20;
  const pw = W - ml - mr, ph = H - mt - mb;
  const n = serie.length;
  const band = pw / n;
  const bw = Math.max(1.5, Math.min(18, band * 0.72));
  const stackKey = o.stacked === true ? 'modelo' : o.stacked || null;
  const ser = stackKey ? SERIES[stackKey] : null;
  const val = (d) => (metric === 'm' ? d.m || 0 : d.u || 0);
  const max = Math.max(1, ...serie.map(val));
  const nice = niceMax(max);
  const y = (v) => mt + ph - (v / nice) * ph;
  const x0 = (i) => ml + i * band;
  const first = serie[0].dn;
  const idx = (dn) => dn - first;
  const fmtY = (v) => (metric === 'm' ? (v >= 1e6 ? `$${(v / 1e6).toLocaleString('es-CL', { maximumFractionDigits: 1 })}M` : v >= 1e3 ? `$${Math.round(v / 1e3)}k` : `$${v}`) : fmtInt(v));
  let svg = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${metric === 'm' ? 'Venta' : 'Unidades vendidas'} por día">`;
  const shade = (w, fill, stroke, label) => {
    if (!w) return '';
    const a = Math.max(0, idx(w.a)), b = Math.min(n - 1, idx(w.b));
    if (b < 0 || a > n - 1 || b < a) return '';
    return `<rect x="${x0(a)}" y="${mt - 12}" width="${(b - a + 1) * band}" height="${ph + 12}" fill="${fill}" stroke="${stroke}" stroke-width="0.5"/>` +
      `<text x="${x0(a) + 3}" y="${mt - 3}" font-size="9.5" fill="#4A5668">${esc(label)}</text>`;
  };
  if (o.W) {
    svg += shade(o.W.prev, '#F4F6F9', '#CBD3DF', 'Anterior');
    svg += shade(o.W.cur, '#EAF2FC', '#C9DBF3', 'Actual');
  }
  for (const t of Number.isInteger(nice / 2) ? [0, nice / 2, nice] : [0, nice]) {
    svg += `<line x1="${ml}" x2="${W - mr}" y1="${y(t)}" y2="${y(t)}" stroke="#E3E8EF" stroke-width="1"/>`;
    svg += `<text x="${ml - 5}" y="${y(t) + 3}" font-size="9.5" text-anchor="end" fill="#6B7689">${fmtY(t)}</text>`;
  }
  const atip = new Set(o.atipicos || []);
  const excl = new Set(o.excluidos || []);
  serie.forEach((d, i) => {
    const cx = x0(i) + (band - bw) / 2;
    const tot = val(d);
    if (ser && tot > 0) {
      // En $ se reparte el monto según la proporción de unidades de cada serie.
      const a = d[ser[0].k] || 0;
      const share = d.u ? Math.min(1, a / d.u) : 0;
      const va = tot * share, vb = tot - va;
      const ha = ph * (va / nice), hb = ph * (vb / nice);
      const gap = va > 0 && vb > 0 ? 2 : 0;
      if (va > 0) svg += `<path d="${topRounded(cx, y(0) - ha, bw, ha, vb > 0 ? 0 : 3)}" fill="${ser[0].color}"/>`;
      if (vb > 0) svg += `<path d="${topRounded(cx, y(0) - ha - gap - hb, bw, hb, 3)}" fill="${ser[1].color}"/>`;
    } else if (tot > 0) {
      const h = ph * (tot / nice);
      svg += `<path d="${topRounded(cx, y(0) - h, bw, h, 3)}" fill="${AZUL}"/>`;
    }
    if (atip.has(d.dn)) svg += `<text x="${x0(i) + band / 2}" y="${y(0) + 9}" font-size="7" text-anchor="middle" fill="#B4232C">●</text>`;
    else if (excl.has(d.dn)) svg += `<text x="${x0(i) + band / 2}" y="${y(0) + 9}" font-size="7" text-anchor="middle" fill="#6B7689">○</text>`;
    const tip = `<b>${dayLabel(d.dn, true)}</b><br>${fmtInt(d.u)} u.${d.m !== undefined ? ` · ${fmtMoney(d.m)}` : ''}${ser ? `<br>${ser.map((s) => `<i style="background:${s.color}"></i>${s.label} ${fmtInt(d[s.k] || 0)} u.`).join(' · ')}` : ''}${d.canc ? `<br>Canceladas: ${fmtInt(d.canc)} u.` : ''}${atip.has(d.dn) ? '<br>Día atípico (alta demanda)' : excl.has(d.dn) ? '<br>Día excluido del cálculo de tendencias' : ''}`;
    svg += `<rect x="${x0(i)}" y="${mt}" width="${band}" height="${ph}" fill="#0B4EA2" fill-opacity="0" data-tip="${esc(tip)}"/>`;
  });
  const step = Math.max(1, Math.round(n / Math.max(3, Math.floor(pw / 70))));
  for (let i = n - 1; i >= 0; i -= step) {
    svg += `<text x="${x0(i) + band / 2}" y="${H - 4}" font-size="9.5" text-anchor="middle" fill="#6B7689">${dayLabel(serie[i].dn)}</text>`;
  }
  svg += `<line x1="${ml}" x2="${W - mr}" y1="${y(0)}" y2="${y(0)}" stroke="#CBD3DF"/></svg>`;
  const legend = `<div class="legend">${ser ? ser.map((s) => `<span><i style="background:${s.color}"></i>${s.label}</span>`).join('') : ''}${o.W ? '<span><i class="shade"></i>Período anterior</span><span><i class="shade2"></i>Período actual</span>' : ''}${atip.size ? '<span style="color:#B4232C">● día atípico</span>' : ''}${excl.size ? '<span>○ día parcial o excluido</span>' : ''}</div>`;
  return `<div class="chart">${legend}${svg}</div>`;
}

// Mini tendencia: barras de unidades por día, sin ejes. Va en celdas de tabla.
export function sparkline(values, { w = 84, h = 20 } = {}) {
  if (!values || !values.length) return '';
  const n = values.length;
  const max = Math.max(1, ...values);
  const bw = w / n;
  let s = `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" aria-hidden="true">`;
  for (let i = 0; i < n; i++) {
    const v = values[i];
    if (!v) continue;
    const bh = Math.max(1.5, (v / max) * (h - 2));
    s += `<rect x="${(i * bw + 0.3).toFixed(1)}" y="${(h - bh).toFixed(1)}" width="${Math.max(1, bw - 0.6).toFixed(1)}" height="${bh.toFixed(1)}" fill="${i >= n - 7 ? AZUL : '#9DB7DC'}"/>`;
  }
  s += `<line x1="0" x2="${w}" y1="${h - 0.5}" y2="${h - 0.5}" stroke="#E3E8EF"/></svg>`;
  let tot = 0;
  for (const v of values) tot += v;
  return `<span class="spark" title="Últimos ${n} días: ${fmtInt(tot)} u. (azul fuerte: última semana)">${s}</span>`;
}

// Curva de Pareto: % acumulado de la venta vs número de SKU, con referencia del 80 %.
export function paretoChart(p, { width = 560, height = 170 } = {}) {
  if (!p || !p.curva || !p.curva.length) return '';
  const W = width, H = height, ml = 38, mr = 8, mt = 8, mb = 22, pw = W - ml - mr, ph = H - mt - mb;
  const n = p.curva.length;
  const x = (i) => ml + (i / n) * pw, y = (v) => mt + ph - v * ph;
  let path = `M${x(0)},${y(0)}`;
  const step = Math.max(1, Math.floor(n / 300));
  for (let i = 0; i < n; i += step) path += `L${x(i + 1).toFixed(1)},${y(p.curva[i].acc).toFixed(1)}`;
  path += `L${x(n)},${y(p.curva[n - 1].acc)}`;
  let s = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Curva de Pareto de la venta">`;
  for (const t of [0, 0.5, 0.8, 1]) s += `<line x1="${ml}" x2="${W - mr}" y1="${y(t)}" y2="${y(t)}" stroke="${t === 0.8 ? '#C9DBF3' : '#E3E8EF'}"/><text x="${ml - 5}" y="${y(t) + 3}" font-size="9.5" text-anchor="end" fill="#6B7689">${fmtPct(t)}</text>`;
  if (p.n80) s += `<line x1="${x(p.n80)}" x2="${x(p.n80)}" y1="${y(0)}" y2="${y(0.8)}" stroke="#9DB7DC" stroke-dasharray="3 3"/><text x="${x(p.n80) + 4}" y="${y(0.8) + 12}" font-size="9.5" fill="#4A5668">${fmtInt(p.n80)} SKU = 80 %</text>`;
  s += `<path d="${path}" fill="none" stroke="${AZUL}" stroke-width="2"/>`;
  for (const t of [0, 0.25, 0.5, 0.75, 1]) s += `<text x="${x(n * t)}" y="${H - 6}" font-size="9.5" text-anchor="middle" fill="#6B7689">${fmtInt(Math.round(n * t))}</text>`;
  s += '</svg>';
  return `<div class="chart"><div class="legend"><span><i style="background:${AZUL}"></i>% acumulado de la venta</span><span>eje x: n.º de SKU ordenados por venta</span></div>${s}</div>`;
}

function niceMax(v) {
  const p = 10 ** Math.floor(Math.log10(v));
  for (const m of [1, 2, 2.5, 5, 10]) if (m * p >= v) return m * p;
  return 10 * p;
}
