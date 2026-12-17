// Ficha comercial por producto: panel lateral sin abandonar el reporte.
// Si un dato no existe en los archivos cargados se muestra «Sin información».

import { esc, fmtInt, fmtMoney, fmtPct, fmtDec, dayLabel, varHtml, prioTag, confTag, copyText, toast, tendTag, confBadge, nivelTag, recsHtml } from './dom.js';
import { dailyChart } from './chart.js';
import { explainScore, MODALIDADES, EJES, COMPONENTES, ESTADOS, PLAN_TIPOS, FBF_CLASES } from '../../engine/index.js';
import { serieOf } from '../views/common.js';

const SI = '<span class="muted">Sin información</span>';
const v = (x, f) => (x === null || x === undefined || (typeof x === 'number' && !Number.isFinite(x)) ? SI : f(x));

export function openDrawer(app, sku) {
  app.drawerSku = sku;
  renderDrawer(app);
}

export function closeDrawer(app) {
  app.drawerSku = null;
  document.getElementById('drawer').hidden = true;
  document.getElementById('drawerBg').hidden = true;
}

export function renderDrawer(app) {
  const sku = app.drawerSku;
  const el = document.getElementById('drawer');
  const bg = document.getElementById('drawerBg');
  if (!sku) { el.hidden = true; bg.hidden = true; return; }
  const ctx = app.ctx;
  const s = ctx?.S?.get(sku);
  el.hidden = false; bg.hidden = false;
  if (!s) {
    el.innerHTML = `<div class="dh"><div class="ttl"><h2>SKU ${esc(sku)}</h2><div class="meta">Sin líneas con los filtros actuales.</div></div><button class="x" data-close>×</button></div><div class="db"><p class="muted">Quita filtros (canal, modelo, modalidad, categoría o búsqueda) para ver este producto.</p></div>`;
    return;
  }
  const ex = ctx.ex;
  const cat = ex.catalogo.get(sku) || {};
  const W = ctx.W;
  const tot = s.u || 0;
  const pct = (a) => (tot ? fmtPct(a / tot) : '—');
  const opps = s.opps || [];
  const catOptions = [...new Set([...ctx.categorias, s.cat])].sort((a, b) => a.localeCompare(b, 'es'));
  const fb = s.fbf;
  const inv = ex.invFbf.get(sku), sap = ex.invSap.get(sku), pub = ex.pubs.get(sku), comp = ex.comp.get(sku), cost = ex.costos.get(sku),
    vis = ex.visitas.get(sku), ads = ex.ads.get(sku), dim = ex.dims.get(sku), com = ex.comisiones.get(sku);
  const margen = cost && Number.isFinite(cost.costo) && s.ppProm ? (s.ppProm - cost.costo) / s.ppProm : cost && Number.isFinite(cost.margen) ? (cost.margen > 1 ? cost.margen / 100 : cost.margen) : null;
  const comision = com && Number.isFinite(com.comision) ? (com.comision > 1 ? com.comision / 100 : com.comision) : null;
  const margenNeto = margen !== null && s.ppProm ? margen - (comision || 0) - (com && Number.isFinite(com.costoLogistico) ? com.costoLogistico / s.ppProm : 0) : null;
  const motivos = Object.entries(s.canc.motivo).sort((a, b) => b[1].m - a[1].m);
  const regiones = Object.entries(s.region).sort((a, b) => b[1].u - a[1].u).slice(0, 5);
  const skuF = s.skuF;
  const R = ctx.reglas, tr = s.tr, fc = s.fc, pi = s.precio;
  const ser = ctx.ser;
  const hz = ctx.H.filter((h) => h.disponible && tr?.h[h.h]);
  const tasks = app.tasks().filter((t) => t.sku === sku);
  const resumen = [
    `${s.u ? `Vendió ${fmtInt(s.u)} u. (${fmtMoney(s.m)}) entre ${dayLabel(ctx.desde)} y ${dayLabel(ctx.hasta)}` : 'Sin ventas en el rango'}${s.abc ? `, clase ${s.abc}${s.xyz && s.xyz !== '—' ? s.xyz : ''}` : ''}.`,
    tr ? `Tendencia: ${tr.label.toLowerCase()}${tr.razon ? ` (${tr.razon})` : ''}.` : '',
    fc && fc.confianza !== 'Insuficiente' ? `Pronóstico 30 días: ${fmtDec(fc.h[30].esp, 0)} u. (rango ${fmtDec(fc.h[30].cons, 0)}–${fmtDec(fc.h[30].opt, 0)}, confianza ${fc.confianza.toLowerCase()}).` : fc ? 'Volumen insuficiente para un pronóstico confiable.' : '',
    fb ? `FBF: ${fb.label.toLowerCase()}${fb.nivel === 'candidato' ? ' (candidato, por validar)' : ''}.` : '',
    s.principal ? `Acción principal: ${s.principal.accion.toLowerCase()} — ${s.principal.label.toLowerCase()} (${s.principal.nivel === 'respaldada' ? 'respaldada por datos' : s.principal.nivel === 'candidato' ? 'candidato para evaluación' : 'información insuficiente'}).` : 'Sin acciones sugeridas con las reglas actuales.',
  ].filter(Boolean).join(' ');
  const scoreRows = Object.entries(s.scores || {}).map(([eje, v]) => { const f = s.scoresFaltan?.[eje]; return `<tr${eje === s.eje ? ' style="font-weight:600"' : ''}><td>${esc(EJES[eje])}</td><td class="num">${v === null ? '—' : v}</td><td class="small">${f?.sin.length ? `sin datos: ${esc(f.sin.map((k) => COMPONENTES[k] || k).join(', '))}` : 'todos los componentes con datos'}</td></tr>`; }).join('');

  el.innerHTML = `
    <div class="dh">
      <div class="img">${cat.imagen ? `<img src="${esc(cat.imagen)}" alt="">` : 'Imagen:<br>sin información'}</div>
      <div class="ttl">
        <h2>${esc(s.prod)}</h2>
        <div class="meta">
          <span class="sku">SKU ${esc(s.sku)} <button class="cp" style="visibility:visible" data-copy="${esc(s.sku)}" title="Copiar SKU" aria-label="Copiar SKU">⧉</button></span>
          <span>SKU Falabella ${skuF ? esc(skuF) : 'sin información'}</span>
          ${prioTag(s.prioridad)} ${tendTag(tr)}
        </div>
        <div class="meta">
          <label for="dCat">Categoría</label>
          <input class="ctl" id="dCat" data-cat list="dCatList" value="${esc(s.cat)}" title="Elige o escribe una categoría y presiona Enter" style="height:26px;font-size:12px;width:190px;max-width:100%"><datalist id="dCatList">${catOptions.map((c) => `<option value="${esc(c)}"></option>`).join('')}</datalist>
          <span class="tag inf">${esc(s.catSrc)}</span>
          ${cat.marca ? `<span>Marca ${esc(cat.marca)}</span>` : ''}
          ${s.variaciones.length ? `<span>Variaciones: ${esc(s.variaciones.join(' · '))}</span>` : ''}
        </div>
        ${skuF ? `<div class="meta"><a href="https://www.falabella.com/falabella-cl/search?Ntt=${encodeURIComponent(skuF)}" target="_blank" rel="noopener">Buscar en falabella.com</a><a href="https://www.sodimac.cl/sodimac-cl/search?Ntt=${encodeURIComponent(skuF)}" target="_blank" rel="noopener">Buscar en sodimac.cl</a></div>` : ''}
      </div>
      <button class="x" data-close title="Cerrar (Esc)" aria-label="Cerrar ficha">×</button>
    </div>
    <div class="db">
      <section class="resumen"><h3>Resumen comercial</h3><div>${esc(resumen)}</div></section>
      <section>
        <h3>Ventas (${dayLabel(ctx.desde)} → ${dayLabel(ctx.hasta)})</h3>
        <div class="dl">
          <div><div class="l">Ventas</div><div class="v">${fmtMoney(s.m)}</div></div>
          <div><div class="l">Unidades · órdenes</div><div class="v">${fmtInt(s.u)} · ${fmtInt(s.ordenes)}</div></div>
          <div><div class="l">Venta diaria (días válidos)</div><div class="v">${tr ? `${fmtDec(tr.rateTotal, 2)} u.` : SI}</div></div>
          <div><div class="l">Precio unitario promedio</div><div class="v">${v(s.puProm, fmtMoney)}</div><div class="small muted">${s.minPu !== null ? `rango ${fmtMoney(s.minPu)}–${fmtMoney(s.maxPu)}` : ''}</div></div>
          <div><div class="l">Precio pagado promedio</div><div class="v">${v(s.ppProm, fmtMoney)}</div></div>
          <div><div class="l">Variación de precio</div><div class="v">${s.varPrecio === null ? SI : varHtml(s.varPrecio, { digits: 1 })}</div></div>
          <div><div class="l">Días sin ventas</div><div class="v">${s.diasSinVenta === null ? SI : fmtInt(s.diasSinVenta)}</div><div class="small muted">${s.last !== null ? `última venta ${dayLabel(s.last)}` : 'sin ventas en los datos'}</div></div>
          <div><div class="l">Frecuencia · variabilidad</div><div class="v">${tr ? `${fmtPct(tr.frecuencia)} · ${fmtDec(tr.cv, 1)}` : SI}</div></div>
          <div><div class="l">ABC-XYZ · part. venta</div><div class="v">${esc(s.abc || '—')}${s.xyz && s.xyz !== '—' ? esc(s.xyz) : ''} · ${fmtPct(s.partVenta, 1)}</div></div>
        </div>
      </section>
      <section>
        <h3>Evolución diaria (unidades)</h3>
        ${dailyChart(serieOf(ctx, ser.per.get(sku) || ser.tot, ser.a), { stacked: true, W, width: Math.min(588, window.innerWidth - 32), height: 140, atipicos: ctx.atipicos })}
        ${hz.length ? `<div class="mini-wrap"><table class="mini" style="margin-top:4px"><thead><tr><th>Horizonte</th><th class="num">Anterior</th><th class="num">Actual</th><th class="num">Variación</th></tr></thead><tbody>
          ${hz.map((h) => { const x = tr.h[h.h]; return `<tr><td>${h.h} días</td><td class="num">${x.prevU === null ? '—' : `${fmtInt(x.prevU)} u.`}</td><td class="num">${fmtInt(x.u)} u.</td><td class="num">${h.comparable ? varHtml(x.var) : '<span class="muted">sin base</span>'}</td></tr>`; }).join('')}
        </tbody></table></div><div class="small muted">Variación de la venta diaria en días válidos. Período elegido: ${varHtml(s.var)} (${s.prev.u} → ${s.cur.u} u., ${fmtMoney(s.dif)}).</div>` : ''}
      </section>
      <section>
        <h3>Pronóstico de demanda</h3>
        ${fc ? `<div class="dl">
          <div><div class="l">7 días</div><div class="v">${fmtDec(fc.h[7].esp, 1)} u.</div><div class="small muted">${fmtDec(fc.h[7].cons, 1)}–${fmtDec(fc.h[7].opt, 1)}</div></div>
          <div><div class="l">14 días</div><div class="v">${fmtDec(fc.h[14].esp, 0)} u.</div><div class="small muted">${fmtDec(fc.h[14].cons, 0)}–${fmtDec(fc.h[14].opt, 0)}</div></div>
          <div><div class="l">30 días</div><div class="v">${fmtDec(fc.h[30].esp, 0)} u.</div><div class="small muted">${fmtDec(fc.h[30].cons, 0)}–${fmtDec(fc.h[30].opt, 0)}</div></div>
        </div><div class="small" style="margin-top:4px">${confBadge(fc.confianza)} ${esc(fc.patronLabel)} · ${esc(fc.metodoLabel)}${fc.error !== null ? ` · error de validación ${fmtPct(fc.error, 0)}` : ''}</div>
        ${fc.notas.length ? `<ul class="small muted" style="margin:4px 0 0;padding-left:16px">${fc.notas.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>` : ''}` : `<div class="muted">${SI}</div>`}
      </section>
      <section>
        <h3>Recomendaciones</h3>
        ${recsHtml(opps)}
        ${s.scores ? `<details class="info" style="margin-top:6px"><summary>ⓘ Puntajes por eje y datos faltantes</summary><div class="body"><table class="mini"><tbody>${scoreRows}</tbody></table><div class="small muted" style="margin-top:4px">${esc(explainScore(s, R))}</div></div></details>` : ''}
        ${tasks.length ? `<div class="small" style="margin-top:6px"><b>Plan de acción</b>: ${tasks.map((t) => `${esc(PLAN_TIPOS[t.tipo] || t.tipo)} — ${esc(ESTADOS[t.estado])}${t.responsable ? ` (${esc(t.responsable)})` : ''}`).join(' · ')} · <a href="#/plan">abrir plan</a></div>` : ''}
      </section>
      <div class="grid2">
        <section>
          <h3>Canales</h3>
          <div class="mini-wrap"><table class="mini"><thead><tr><th></th><th class="num">Unid.</th><th class="num">Ventas</th><th class="num">Precio prom.</th><th class="num">Part.</th></tr></thead><tbody>
            ${['Falabella', 'Sodimac'].map((c) => `<tr><td>${c}</td><td class="num">${fmtInt(s.canal[c]?.u || 0)}</td><td class="num">${fmtMoney(s.canal[c]?.m || 0)}</td><td class="num">${s.canal[c]?.u ? fmtMoney(s.canal[c].pu / s.canal[c].u) : '—'}</td><td class="num">${pct(s.canal[c]?.u || 0)}</td></tr>`).join('')}
          </tbody></table></div>
        </section>
        <section>
          <h3>Modelo logístico</h3>
          <div class="mini-wrap"><table class="mini"><thead><tr><th></th><th class="num">Unid.</th><th class="num">Ventas</th><th class="num">Part.</th><th class="num">Días sin venta</th></tr></thead><tbody>
            <tr><td>Dropshipping</td><td class="num">${fmtInt(s.dsU)}</td><td class="num">${fmtMoney(s.dsM)}</td><td class="num">${pct(s.dsU)}</td><td class="num">${s.diasSinDs ?? '—'}</td></tr>
            <tr><td>FBF</td><td class="num">${fmtInt(s.fbfU)}</td><td class="num">${fmtMoney(s.fbfM)}</td><td class="num">${pct(s.fbfU)}</td><td class="num">${s.diasSinFbf ?? '—'}</td></tr>
          </tbody></table></div>
        </section>
      </div>
      <section>
        <h3>Optimización FBF</h3>
        ${fb ? `<div class="opp"><div class="h">${fb.letra !== '—' ? `${fb.letra} · ` : ''}${esc(FBF_CLASES[fb.cls])} ${nivelTag(fb.nivel)} ${confBadge(fb.confianza)}</div><div class="e">${esc(fb.razon)}</div><div class="m">Regla: ${esc(fb.regla)}${fb.faltan.length ? ` · <b>Falta</b>: ${esc(fb.faltan.join(', '))}` : ''} · Validar: ${esc(fb.validar)}</div></div>
          <div class="dl" style="margin-top:6px">
            <div><div class="l">Demanda FBF proyectada</div><div class="v">${fmtDec(fb.dF, 2)} u./día</div></div>
            <div><div class="l">Stock FBF · posición</div><div class="v">${fb.inv ? `${fmtInt(fb.stockFbf)} · ${fmtInt(fb.inv.posicion)}` : SI}</div></div>
            <div><div class="l">Cobertura</div><div class="v">${fb.sinDemanda ? 'sin demanda' : fb.cobertura !== null ? `${fmtInt(fb.cobertura)} días` : SI}</div></div>
            <div><div class="l">Objetivo · necesidad</div><div class="v">${fb.objetivo !== null ? `${fmtInt(fb.objetivo)} · ${fmtInt(fb.necesidad)}` : SI}</div></div>
            <div><div class="l">Stock SAP · sugerido</div><div class="v">${fb.stockSap !== null ? `${fmtInt(fb.stockSap)} · ${fb.sugerido !== null ? fmtInt(fb.sugerido) : '—'}` : SI}</div></div>
            <div><div class="l">Quiebre · enviar antes de</div><div class="v">${fb.quiebre !== null ? `${dayLabel(fb.quiebre)} · ${dayLabel(fb.envio)}` : SI}</div></div>
          </div>` : '<div class="muted">Sin ventas en el rango.</div>'}
      </section>
      <section>
        <h3>Precio y rentabilidad</h3>
        <div class="dl">
          <div><div class="l">Falabella · Sodimac</div><div class="v">${v(s.falPu, fmtMoney)} · ${v(s.sodPu, fmtMoney)}</div></div>
          <div><div class="l">Competencia</div><div class="v">${pi?.compPrecio ? `${fmtMoney(pi.compPrecio)} (${fmtPct(pi.difComp, 0, true)})` : SI}</div></div>
          <div><div class="l">Margen de contribución</div><div class="v">${v(pi?.margen, (x) => fmtPct(x, 1))}</div></div>
          <div><div class="l">Precio mínimo rentable</div><div class="v">${v(pi?.minRentable, fmtMoney)}</div></div>
          <div><div class="l">Precio sugerido</div><div class="v">${v(pi?.sugerido, fmtMoney)}</div></div>
          <div><div class="l">Visitas · conversión</div><div class="v">${vis && Number.isFinite(vis.visitas) ? `${fmtInt(vis.visitas)} · ${vis.visitas ? fmtPct(s.u / vis.visitas, 2) : '—'}` : SI}</div></div>
          <div><div class="l">Publicidad · ROAS</div><div class="v">${ads ? `${v(ads.inversion, fmtMoney)} · ${v(ads.roas, (x) => fmtDec(x, 1))}` : SI}</div></div>
          <div><div class="l">Publicación</div><div class="v">${pub ? `${esc(pub.estado)}${pub.inactiva ? ' (inactiva)' : ''}${Number.isFinite(pub.posicion) ? ` · posición ${pub.posicion}` : ''}` : SI}</div></div>
          <div><div class="l">Dimensiones · peso</div><div class="v">${dim ? `${dim.largo ?? '—'}×${dim.ancho ?? '—'}×${dim.alto ?? '—'} cm · ${dim.peso ?? '—'} kg` : SI}</div></div>
        </div>
        ${pi?.asociacion ? `<div class="small muted" style="margin-top:4px">${esc(pi.asociacion)}</div>` : ''}
      </section>
      <div class="grid2">
        <section>
          <h3>Modalidades de entrega</h3>
          <div class="mini-wrap"><table class="mini"><thead><tr><th></th><th class="num">Unid.</th><th class="num">Ventas</th><th class="num">Part.</th></tr></thead><tbody>
            ${MODALIDADES.map((k) => `<tr><td>${k}</td><td class="num">${fmtInt(s.mda[k]?.u || 0)}</td><td class="num">${fmtMoney(s.mda[k]?.m || 0)}</td><td class="num">${pct(s.mda[k]?.u || 0)}</td></tr>`).join('')}
          </tbody></table></div>
        </section>
        <section>
          <h3>Cancelaciones y devoluciones</h3>
          ${motivos.length || s.dev.u ? `<div class="mini-wrap"><table class="mini"><thead><tr><th>Motivo</th><th class="num">Unid.</th><th class="num">Valor</th></tr></thead><tbody>
            ${motivos.map(([k, x]) => `<tr><td>${esc(k)}</td><td class="num">${fmtInt(x.u)}</td><td class="num">${fmtMoney(x.m)}</td></tr>`).join('')}
            ${s.dev.u ? `<tr><td>Devoluciones (motivo no informado)</td><td class="num">${fmtInt(s.dev.u)}</td><td class="num">${fmtMoney(s.dev.m)}</td></tr>` : ''}
          </tbody></table></div><div class="small muted">Tasa de cancelación: ${fmtPct(s.cancRate, 1)}</div>` : '<div class="muted">Sin cancelaciones ni devoluciones en el rango.</div>'}
        </section>
      </div>
      <section>
        <h3>Regiones con más unidades</h3>
        ${regiones.length ? `<div class="mini-wrap"><table class="mini"><tbody>${regiones.map(([k, x]) => `<tr><td>${esc(k)}</td><td class="num">${fmtInt(x.u)} u.</td><td class="num">${fmtMoney(x.m)}</td></tr>`).join('')}</tbody></table></div>` : SI}
      </section>
    </div>`;
  void confTag; void comp; void cost; void com; void margen; void margenNeto;
}

export function bindDrawer(app) {
  const el = document.getElementById('drawer');
  el.addEventListener('click', async (e) => {
    if (e.target.closest('[data-close]')) return closeDrawer(app);
    const cp = e.target.closest('[data-copy]');
    if (cp) { await copyText(cp.dataset.copy); toast(`SKU ${cp.dataset.copy} copiado`); }
  });
  el.addEventListener('change', (e) => {
    const sel = e.target.closest('[data-cat]');
    if (!sel) return;
    const cat = sel.value.trim();
    if (!cat) { renderDrawer(app); return; }
    app.setManualCats([app.drawerSku], cat);
  });
  document.getElementById('drawerBg').addEventListener('click', () => closeDrawer(app));
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && app.drawerSku) closeDrawer(app); });
}
