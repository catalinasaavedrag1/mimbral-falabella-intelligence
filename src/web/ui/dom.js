// Ayudas de interfaz sin dependencias.
import { fmtInt, fmtMoney, fmtPct, fmtDec, dayLabel } from '../../engine/util.js';

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

export { fmtInt, fmtMoney, fmtPct, fmtDec, dayLabel };

export function varHtml(v, { signed = true, digits = 0 } = {}) {
  if (v === null || v === undefined || !Number.isFinite(v)) return '<span class="muted">—</span>';
  const cls = v > 0.0005 ? 'up' : v < -0.0005 ? 'down' : '';
  return `<span class="${cls}">${fmtPct(v, digits, signed)}</span>`;
}
export function moneyDiffHtml(v) {
  if (v === null || v === undefined || !Number.isFinite(v)) return '<span class="muted">—</span>';
  const cls = v > 0 ? 'up' : v < 0 ? 'down' : '';
  return `<span class="${cls}">${v > 0 ? '+' : ''}${fmtMoney(v)}</span>`;
}
export const prioTag = (p) => (p ? `<span class="tag ${p.toLowerCase()}">${p}</span>` : '<span class="muted">—</span>');
export const confTag = (c) => (c ? '<span class="tag conf" title="Hecho observado en el Excel">Confirmada</span>' : '<span class="tag hip" title="Hipótesis: requiere validar con datos que el Excel no trae">Por validar</span>');
export const catTag = (src) => (src === 'Inferida' ? '<span class="tag inf" title="Categoría inferida desde el nombre del producto; editable en la ficha">inferida</span>' : src === 'Manual' ? '<span class="tag inf">manual</span>' : '');

// Tendencia, confianza y nivel de una recomendación (siempre con texto, nunca sólo color).
const TEND_UP = ['acelerado', 'sostenido', 'emergente', 'recuperacion'], TEND_DOWN = ['desaceleracion', 'decrecimiento', 'abrupta', 'sin_ventas'];
export function tendTag(tr) {
  if (!tr) return '<span class="muted">—</span>';
  const cls = TEND_UP.includes(tr.cls) ? 't-up' : TEND_DOWN.includes(tr.cls) ? 't-down' : tr.cls === 'insuficiente' ? 't-na' : 't-neu';
  const arrow = cls === 't-up' ? '↑ ' : cls === 't-down' ? '↓ ' : '';
  return `<span class="tag ${cls}" title="${esc(tr.razon || '')}">${arrow}${esc(tr.label)}</span>`;
}
export const confBadge = (c) => (c ? `<span class="tag c-${esc(c.toLowerCase())}" title="Confianza: volumen, histórico y datos disponibles">Conf. ${esc(c.toLowerCase())}</span>` : '');
const NIVEL = { respaldada: ['conf', 'Respaldada por datos', 'Acción respaldada por datos: el hecho está en los archivos cargados'], candidato: ['hip', 'Candidato', 'Candidato para evaluación: depende de datos que no están cargados'], insuficiente: ['t-na', 'Info. insuficiente', 'Información insuficiente para concluir'] };
export const nivelTag = (n) => (n && NIVEL[n] ? `<span class="tag ${NIVEL[n][0]}" title="${esc(NIVEL[n][2])}">${NIVEL[n][1]}</span>` : '');

// Recomendaciones con su respaldo: datos usados, regla aplicada, faltantes, qué validar e impacto.
export function recsHtml(opps, { max = 20 } = {}) {
  if (!opps?.length) return '<div class="muted small">Sin recomendaciones con las reglas actuales.</div>';
  return `<div class="recs">${opps.slice(0, max).map((o) => `<div class="opp">
    <div class="h">${esc(o.label)} ${nivelTag(o.nivel)} ${confBadge(o.confianza)}</div>
    <div class="a">→ ${esc(o.accion)}</div>
    ${o.evidencia ? `<div class="e">${esc(o.evidencia)}</div>` : ''}
    <div class="m">Datos: ${esc(o.datos || 'Pedidos (Excel)')}${o.regla ? ` · Regla: ${esc(o.regla)}` : ''}${o.faltan?.length ? ` · <b>Falta</b>: ${esc(o.faltan.join(', '))}` : ''}${o.validar ? ` · Validar: ${esc(o.validar)}` : ''}${o.impacto ? ` · Impacto: ${fmtMoney(o.impacto)}${o.impactoTxt ? ` (${esc(o.impactoTxt)})` : ''}` : ''}</div>
  </div>`).join('')}</div>`;
}

// Bloque «qué datos faltan» para módulos que dependen de archivos complementarios.
export function reqBlock(titulo, items, link = true) {
  return `<div class="req"><b>${esc(titulo)}</b><ul>${items.map((t) => `<li>${t}</li>`).join('')}</ul>${link ? '<div style="margin-top:4px"><a href="#/carga" data-tab-go="extras">Ir a Carga de datos › Centro de datos</a> (cada fuente tiene plantilla descargable).</div>' : ''}</div>`;
}

export function toast(msg, ms = 2200) {
  const t = document.createElement('div');
  t.className = 'toast';
  t.textContent = msg;
  document.body.appendChild(t);
  setTimeout(() => t.remove(), ms);
}

export async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta); ta.select();
    try { document.execCommand('copy'); } catch { /* sin portapapeles */ }
    ta.remove();
  }
}

export function kpi(label, value, sub = '', attrs = '') {
  const tag = attrs ? 'button' : 'div';
  return `<${tag} class="kpi" ${attrs}><div class="l">${esc(label)}</div><div class="v">${value}</div><div class="s">${sub}</div></${tag}>`;
}

export function chips(items, active, { label = '', attr = 'data-chip' } = {}) {
  return `<div class="chips">${label ? `<span class="lbl">${esc(label)}</span>` : ''}${items
    .map((it) => `<button class="chip${it.key === active ? ' on' : ''}" ${attr}="${esc(it.key)}"${it.title ? ` title="${esc(it.title)}"` : ''}>${esc(it.label)}${it.count !== undefined ? `<span class="c">${esc(it.count)}</span>` : ''}</button>`)
    .join('')}</div>`;
}

export function tabs(items, active, attr = 'data-tab') {
  return `<div class="tabs">${items.map((it) => `<button class="${it.key === active ? 'on' : ''}" ${attr}="${esc(it.key)}">${esc(it.label)}${it.count !== undefined ? `<span class="c">${esc(it.count)}</span>` : ''}</button>`).join('')}</div>`;
}

export function info(summary, bodyHtml) {
  return `<details class="info"><summary>ⓘ ${esc(summary)}</summary><div class="body">${bodyHtml}</div></details>`;
}

export function showLoading(msg) {
  let el = document.getElementById('loading');
  if (!el) { el = document.createElement('div'); el.id = 'loading'; el.className = 'loading'; document.body.appendChild(el); }
  el.textContent = msg;
  el.hidden = false;
}
export function hideLoading() { const el = document.getElementById('loading'); if (el) el.hidden = true; }
