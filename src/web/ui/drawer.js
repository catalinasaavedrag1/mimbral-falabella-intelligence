// Ficha comercial por producto: panel lateral sin abandonar el reporte.
// Si un dato no existe en los archivos cargados se muestra «Sin información».

import { esc, fmtInt, fmtMoney, fmtPct, fmtDec, dayLabel, varHtml, prioTag, confTag, copyText, toast } from './dom.js';
import { dailyChart } from './chart.js';
import { skuDaily, explainScore, MODALIDADES } from '../../engine/index.js';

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
  const serie = skuDaily(ctx, sku);
  const tot = s.u || 0;
  const pct = (a) => (tot ? fmtPct(a / tot) : '—');
  const winRow = (label, f) => `<tr><td>${label}</td><td class="num">${f(s.prev)}</td><td class="num">${f(s.cur)}</td></tr>`;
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

  el.innerHTML = `
    <div class="dh">
      <div class="img">${cat.imagen ? `<img src="${esc(cat.imagen)}" alt="">` : 'Imagen:<br>sin información'}</div>
      <div class="ttl">
        <h2>${esc(s.prod)}</h2>
        <div class="meta">
          <span class="sku">SKU ${esc(s.sku)} <button class="cp" style="visibility:visible" data-copy="${esc(s.sku)}" title="Copiar SKU">⧉</button></span>
          <span>SKU Falabella ${skuF ? esc(skuF) : 'sin información'}</span>
          ${prioTag(s.prioridad)}
        </div>
        <div class="meta">
          <label>Categoría</label>
          <input class="ctl" data-cat list="dCatList" value="${esc(s.cat)}" title="Elige o escribe una categoría y presiona Enter" style="height:24px;font-size:12px;width:190px"><datalist id="dCatList">${catOptions.map((c) => `<option value="${esc(c)}"></option>`).join('')}</datalist>
          <span class="tag inf">${esc(s.catSrc)}</span>
          ${cat.marca ? `<span>Marca ${esc(cat.marca)}</span>` : ''}
          ${s.variaciones.length ? `<span>Variaciones: ${esc(s.variaciones.join(' · '))}</span>` : ''}
        </div>
        ${skuF ? `<div class="meta"><a href="https://www.falabella.com/falabella-cl/search?Ntt=${encodeURIComponent(skuF)}" target="_blank" rel="noopener">Buscar en falabella.com</a><a href="https://www.sodimac.cl/sodimac-cl/search?Ntt=${encodeURIComponent(skuF)}" target="_blank" rel="noopener">Buscar en sodimac.cl</a></div>` : ''}
      </div>
      <button class="x" data-close title="Cerrar (Esc)">×</button>
    </div>
    <div class="db">
      <section>
        <h3>Ventas (${dayLabel(ctx.desde)} → ${dayLabel(ctx.hasta)})</h3>
        <div class="dl">
          <div><div class="l">Ventas</div><div class="v">${fmtMoney(s.m)}</div></div>
          <div><div class="l">Unidades</div><div class="v">${fmtInt(s.u)}</div></div>
          <div><div class="l">Órdenes</div><div class="v">${fmtInt(s.ordenes)}</div></div>
          <div><div class="l">Venta diaria</div><div class="v">${fmtDec(s.rate, 2)} u.</div></div>
          <div><div class="l">Precio unitario promedio</div><div class="v">${v(s.puProm, fmtMoney)}</div></div>
          <div><div class="l">Precio pagado promedio</div><div class="v">${v(s.ppProm, fmtMoney)}</div></div>
          <div><div class="l">Variación de precio</div><div class="v">${s.varPrecio === null ? SI : `${varHtml(s.varPrecio, { digits: 1 })}`}</div><div class="small muted">${s.minPu !== null ? `${fmtMoney(s.firstPu)} → ${fmtMoney(s.lastPu)} · rango ${fmtMoney(s.minPu)}–${fmtMoney(s.maxPu)}` : ''}</div></div>
          <div><div class="l">Días sin ventas</div><div class="v">${s.diasSinVenta === null ? SI : fmtInt(s.diasSinVenta)}</div><div class="small muted">${s.last !== null ? `última venta ${dayLabel(s.last)}` : 'sin ventas en los datos'}</div></div>
          <div><div class="l">Clase ABC · part. venta</div><div class="v">${esc(s.abc || '—')} · ${fmtPct(s.partVenta, 1)}</div></div>
        </div>
        <div class="small muted" style="margin-top:4px">«Días sin ventas» cuenta días sin pedidos registrados; no equivale a días sin stock.</div>
      </section>
      <section>
        <h3>Evolución diaria (unidades)</h3>
        ${dailyChart(serie, { stacked: true, W, width: Math.min(588, window.innerWidth - 32), height: 150, atipicos: ctx.atipicos })}
        <table class="mini" style="margin-top:4px">
          <thead><tr><th></th><th class="num">Anterior ${dayLabel(W.prev.a)}–${dayLabel(W.prev.b)}</th><th class="num">Actual ${dayLabel(W.cur.a)}–${dayLabel(W.cur.b)}</th></tr></thead>
          <tbody>
            ${winRow('Unidades', (w) => fmtInt(w.u))}
            ${winRow('Ventas', (w) => fmtMoney(w.m))}
            ${winRow('FBF (u.)', (w) => fmtInt(w.modelo.FBF?.u || 0))}
            ${winRow('Dropshipping (u.)', (w) => fmtInt(w.modelo.Dropshipping?.u || 0))}
            ${winRow('Falabella (u.)', (w) => fmtInt(w.canal.Falabella?.u || 0))}
            ${winRow('Sodimac (u.)', (w) => fmtInt(w.canal.Sodimac?.u || 0))}
            ${winRow('Precio unitario prom.', (w) => (w.u ? fmtMoney(w.pu / w.u) : '—'))}
          </tbody>
        </table>
        <div class="small muted" style="margin-top:3px">Variación de unidades: ${varHtml(s.var)} · diferencia ${fmtMoney(s.dif)}</div>
      </section>
      <section>
        <h3>Oportunidades y acciones sugeridas</h3>
        ${opps.length ? opps.map((o) => `<div class="opp"><div class="h">${esc(o.label)} ${confTag(o.confirmada)}</div><div class="e">${esc(o.evidencia)}</div><div class="a">→ ${esc(o.accion)}</div></div>`).join('') + `<div class="small muted">Prioridad ${esc(s.prioridad || '—')}: ${esc(explainScore(s))}</div>` : '<div class="muted">Sin oportunidades detectadas con las reglas actuales.</div>'}
      </section>
      <div class="grid2">
        <section>
          <h3>Canales</h3>
          <table class="mini"><thead><tr><th></th><th class="num">Unid.</th><th class="num">Ventas</th><th class="num">Precio prom.</th><th class="num">Part.</th></tr></thead><tbody>
            ${['Falabella', 'Sodimac'].map((c) => `<tr><td>${c}</td><td class="num">${fmtInt(s.canal[c]?.u || 0)}</td><td class="num">${fmtMoney(s.canal[c]?.m || 0)}</td><td class="num">${s.canal[c]?.u ? fmtMoney(s.canal[c].pu / s.canal[c].u) : '—'}</td><td class="num">${pct(s.canal[c]?.u || 0)}</td></tr>`).join('')}
          </tbody></table>
        </section>
        <section>
          <h3>Modelo logístico</h3>
          <table class="mini"><thead><tr><th></th><th class="num">Unid.</th><th class="num">Ventas</th><th class="num">Part.</th><th class="num">Días sin venta</th></tr></thead><tbody>
            <tr><td>Dropshipping</td><td class="num">${fmtInt(s.dsU)}</td><td class="num">${fmtMoney(s.dsM)}</td><td class="num">${pct(s.dsU)}</td><td class="num">${s.diasSinDs ?? '—'}</td></tr>
            <tr><td>FBF</td><td class="num">${fmtInt(s.fbfU)}</td><td class="num">${fmtMoney(s.fbfM)}</td><td class="num">${pct(s.fbfU)}</td><td class="num">${s.diasSinFbf ?? '—'}</td></tr>
          </tbody></table>
        </section>
      </div>
      <div class="grid2">
        <section>
          <h3>Modalidades de entrega</h3>
          <table class="mini"><thead><tr><th></th><th class="num">Unid.</th><th class="num">Ventas</th><th class="num">Part.</th></tr></thead><tbody>
            ${MODALIDADES.map((k) => `<tr><td>${k}</td><td class="num">${fmtInt(s.mda[k]?.u || 0)}</td><td class="num">${fmtMoney(s.mda[k]?.m || 0)}</td><td class="num">${pct(s.mda[k]?.u || 0)}</td></tr>`).join('')}
          </tbody></table>
        </section>
        <section>
          <h3>Cancelaciones y devoluciones</h3>
          ${motivos.length || s.dev.u ? `<table class="mini"><thead><tr><th>Motivo</th><th class="num">Unid.</th><th class="num">Valor</th></tr></thead><tbody>
            ${motivos.map(([k, x]) => `<tr><td>${esc(k)}</td><td class="num">${fmtInt(x.u)}</td><td class="num">${fmtMoney(x.m)}</td></tr>`).join('')}
            ${s.dev.u ? `<tr><td>Devoluciones (motivo no informado)</td><td class="num">${fmtInt(s.dev.u)}</td><td class="num">${fmtMoney(s.dev.m)}</td></tr>` : ''}
          </tbody></table><div class="small muted">Tasa de cancelación: ${fmtPct(s.cancRate, 1)}</div>` : '<div class="muted">Sin cancelaciones ni devoluciones en el rango.</div>'}
        </section>
      </div>
      <section>
        <h3>Fulfillment by Falabella</h3>
        ${fb ? `<div><b>${esc(fb.label)}</b> — ${esc(fb.razon)}</div><div class="small muted">${esc(fb.validacion)}</div>
          <div class="dl" style="margin-top:6px">
            <div><div class="l">Stock FBF</div><div class="v">${v(inv?.stock, fmtInt)}</div></div>
            <div><div class="l">Stock SAP</div><div class="v">${v(sap?.stock, fmtInt)}</div></div>
            <div><div class="l">Cobertura · sugerido</div><div class="v">${fb.cobertura !== null ? `${fmtInt(fb.cobertura)} días` : SI}${fb.sugerido !== null ? ` · ${fmtInt(fb.sugerido)} u.` : ''}</div></div>
          </div>` : '<div class="muted">Sin ventas en el rango.</div>'}
      </section>
      <section>
        <h3>Datos complementarios</h3>
        <div class="dl">
          <div><div class="l">Publicación</div><div class="v">${pub ? `${esc(pub.estado)}${pub.inactiva ? ' (inactiva)' : ''}` : SI}</div></div>
          <div><div class="l">Precio competencia</div><div class="v">${v(comp?.precio, fmtMoney)}</div></div>
          <div><div class="l">Margen</div><div class="v">${v(margen, (x) => fmtPct(x, 1))}</div></div>
          <div><div class="l">Margen neto (comisión y logística)</div><div class="v">${v(margenNeto, (x) => fmtPct(x, 1))}</div></div>
          <div><div class="l">Visitas · conversión</div><div class="v">${vis && Number.isFinite(vis.visitas) ? `${fmtInt(vis.visitas)} · ${vis.visitas ? fmtPct(s.u / vis.visitas, 2) : '—'}` : SI}</div></div>
          <div><div class="l">Publicidad · ROAS</div><div class="v">${ads ? `${v(ads.inversion, fmtMoney)} · ${v(ads.roas, (x) => fmtDec(x, 1))}` : SI}</div></div>
          <div><div class="l">Dimensiones · peso</div><div class="v">${dim ? `${dim.largo ?? '—'}×${dim.ancho ?? '—'}×${dim.alto ?? '—'} cm · ${dim.peso ?? '—'} kg` : SI}</div></div>
        </div>
      </section>
      <section>
        <h3>Regiones con más unidades</h3>
        ${regiones.length ? `<table class="mini"><tbody>${regiones.map(([k, x]) => `<tr><td>${esc(k)}</td><td class="num">${fmtInt(x.u)} u.</td><td class="num">${fmtMoney(x.m)}</td></tr>`).join('')}</tbody></table>` : SI}
      </section>
    </div>`;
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
