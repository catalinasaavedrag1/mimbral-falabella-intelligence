// Gráfico de barras diario (SVG). Unidades por día, apiladas FBF (azul) y Dropshipping (celeste),
// con los dos períodos comparados sombreados. Paleta validada (azul #0B4EA2 / celeste #29A8E0):
// el celeste tiene contraste < 3:1 con el blanco, por eso siempre va con leyenda, tooltip y tabla de cifras.

import { esc, fmtInt, fmtMoney, dayLabel } from './dom.js';

const AZUL = '#0B4EA2', CELESTE = '#29A8E0';

function topRounded(x, y, w, h, r) {
  if (h <= 0) return '';
  r = Math.min(r, w / 2, h);
  return `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`;
}

/**
 * @param {{dn:number,u:number,fbf?:number,ds?:number,m?:number,canc?:number}[]} serie
 * @param {{W?:object, stacked?:boolean, height?:number, atipicos?:number[]}} o
 */
export function dailyChart(serie, o = {}) {
  if (!serie.length) return '<div class="muted small">Sin datos diarios.</div>';
  const W = o.width || 640, H = o.height || 150, ml = 34, mr = 6, mt = 14, mb = 20;
  const pw = W - ml - mr, ph = H - mt - mb;
  const n = serie.length;
  const band = pw / n;
  const bw = Math.max(1.5, Math.min(18, band * 0.72));
  const max = Math.max(1, ...serie.map((d) => d.u));
  const nice = niceMax(max);
  const y = (v) => mt + ph - (v / nice) * ph;
  const x0 = (i) => ml + i * band;
  const first = serie[0].dn;
  const idx = (dn) => dn - first;
  let svg = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Unidades vendidas por día">`;
  // Sombreado de períodos
  const shade = (w, fill, stroke, label) => {
    if (!w) return '';
    const a = Math.max(0, idx(w.a)), b = Math.min(n - 1, idx(w.b));
    if (b < 0 || a > n - 1 || b < a) return '';
    return `<rect x="${x0(a)}" y="${mt - 12}" width="${(b - a + 1) * band}" height="${ph + 12}" fill="${fill}" stroke="${stroke}" stroke-width="0.5"/>` +
      `<text x="${x0(a) + 3}" y="${mt - 3}" font-size="9.5" fill="#4A5668">${esc(label)}</text>`;
  };
  if (o.W) {
    svg += shade(o.W.prev, '#F4F6F9', '#CBD3DF', 'Período anterior');
    svg += shade(o.W.cur, '#EAF2FC', '#C9DBF3', 'Período actual');
  }
  // Grilla recesiva
  for (const t of Number.isInteger(nice / 2) ? [0, nice / 2, nice] : [0, nice]) {
    svg += `<line x1="${ml}" x2="${W - mr}" y1="${y(t)}" y2="${y(t)}" stroke="#E3E8EF" stroke-width="1"/>`;
    svg += `<text x="${ml - 5}" y="${y(t) + 3}" font-size="9.5" text-anchor="end" fill="#7A8597">${fmtInt(t)}</text>`;
  }
  const atip = new Set(o.atipicos || []);
  serie.forEach((d, i) => {
    const cx = x0(i) + (band - bw) / 2;
    if (o.stacked) {
      const f = d.fbf || 0, s = d.ds || 0, otros = Math.max(0, d.u - f - s);
      const hf = ph * (f / nice), hs = ph * ((s + otros) / nice);
      const gap = f > 0 && s + otros > 0 ? 2 : 0;
      if (f > 0) svg += `<path d="${topRounded(cx, y(0) - hf, bw, hf, s + otros > 0 ? 0 : 3)}" fill="${AZUL}"/>`;
      if (s + otros > 0) svg += `<path d="${topRounded(cx, y(0) - hf - gap - hs, bw, hs, 3)}" fill="${CELESTE}"/>`;
    } else if (d.u > 0) {
      const h = ph * (d.u / nice);
      svg += `<path d="${topRounded(cx, y(0) - h, bw, h, 3)}" fill="${AZUL}"/>`;
    }
    if (atip.has(d.dn)) svg += `<text x="${x0(i) + band / 2}" y="${y(0) + 9}" font-size="7" text-anchor="middle" fill="#B4232C">●</text>`;
    const tip = `<b>${dayLabel(d.dn, true)}</b><br>${fmtInt(d.u)} u.${o.stacked ? ` · <i style="background:${AZUL}"></i>FBF ${fmtInt(d.fbf || 0)} · <i style="background:${CELESTE}"></i>Dropshipping ${fmtInt(d.ds || 0)}` : ''}${d.m !== undefined ? `<br>${fmtMoney(d.m)}` : ''}${d.canc ? `<br>Canceladas: ${fmtInt(d.canc)} u.` : ''}${atip.has(d.dn) ? '<br>Día atípico (alta demanda)' : ''}`;
    svg += `<rect x="${x0(i)}" y="${mt}" width="${band}" height="${ph}" fill="#0B4EA2" fill-opacity="0" data-tip="${esc(tip)}"/>`;
  });
  // Etiquetas del eje x: cada 7 días contando desde el último.
  for (let i = n - 1; i >= 0; i -= Math.max(1, Math.round(n / 6))) {
    svg += `<text x="${x0(i) + band / 2}" y="${H - 4}" font-size="9.5" text-anchor="middle" fill="#7A8597">${dayLabel(serie[i].dn)}</text>`;
  }
  svg += `<line x1="${ml}" x2="${W - mr}" y1="${y(0)}" y2="${y(0)}" stroke="#CBD3DF"/></svg>`;
  const legend = `<div class="legend">${o.stacked ? `<span><i style="background:${AZUL}"></i>FBF</span><span><i style="background:${CELESTE}"></i>Dropshipping</span>` : ''}${o.W ? '<span><i class="shade"></i>Período anterior</span><span><i class="shade2"></i>Período actual</span>' : ''}${atip.size ? '<span style="color:#B4232C">● día atípico</span>' : ''}</div>`;
  return `<div class="chart">${legend}${svg}</div>`;
}

function niceMax(v) {
  const p = 10 ** Math.floor(Math.log10(v));
  for (const m of [1, 2, 2.5, 5, 10]) if (m * p >= v) return m * p;
  return 10 * p;
}
