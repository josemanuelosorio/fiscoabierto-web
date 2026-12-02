// Goldens de la calculadora de retenciones. Mueve la barra, cambia de
// actividad y de "tiene RFC" en la pagina REAL (Playwright) y compara el
// recibo que pinta contra cifras calculadas aqui, por separado, con las tasas
// escritas a mano. Si las dos cuentas coinciden, el error tendria que estar
// en las dos. Tambien revisa el talonario: cada parte mide lo que le toca.
//
// Uso, desde la raiz del repo:   node tools/calc-goldens.js          (pide playwright)
// Sale con codigo 1 si alguna cifra no coincide.
const path = require('path');
let pw;
try { pw = require('playwright'); } catch (e) {
  console.log('playwright no esta instalado en este node (npm i -D playwright)');
  process.exit(2);
}

// Tasas de referencia, escritas aparte del sitio a proposito.
const ISR = { venta: 0.025, transporte: 0.021, hospedaje: 0.04 }; // 113-A fr. III (LIF 2026 art. 25 fr. VI), I y II
const ISR_2025_VENTA = 0.01;
const SIN_RFC = 0.20;   // 113-C fr. IV LISR
const IVA = 0.16;       // tasa general
const IVA_RET = 0.5;    // 18-J fr. II a) LIVA; 100% sin RFC
const money = n => '$' + Math.round(n).toLocaleString('es-MX');

function recibo(act, base, rfc) {
  const iva = base * IVA;
  const isr = base * (rfc ? ISR[act] : SIN_RFC);
  const ivaR = iva * (rfc ? IVA_RET : 1);
  return { cobra: base + iva, isr, ivaR, dep: base + iva - isr - ivaR };
}

const CASOS = [];
for (const act of ['venta', 'transporte', 'hospedaje']) {
  for (const rfc of [true, false]) {
    for (const mensual of [5000, 20000, 24000, 26000, 60000]) {
      const r = recibo(act, mensual, rfc);
      const ctx = [];
      if (!rfc) { const c = recibo(act, mensual, true); ctx.push(money(c.dep), money(c.dep - r.dep)); }
      else if (act === 'venta') ctx.push(money(mensual * ISR_2025_VENTA), money(mensual * ISR.venta));
      CASOS.push({
        act, rfc, mensual,
        cobra: money(r.cobra), isr: money(r.isr), ivaR: money(r.ivaR), dep: money(r.dep),
        anual: [money(r.isr * 12), money(r.ivaR * 12)], ctx,
        // Las partes del talonario, en porcentaje de lo cobrado: deposito, IVA e ISR.
        partes: [r.dep, r.ivaR, r.isr].map(n => n / r.cobra * 100),
        umbral: mensual * 12 > 300000,
      });
    }
  }
}

(async () => {
  const b = await pw.chromium.launch();
  const p = await b.newPage({ viewport: { width: 1280, height: 900 } });
  const errores = [];
  p.on('pageerror', e => errores.push(e.message));
  await p.goto('file://' + path.resolve(__dirname, '..', 'index.html') + '?lang=es');
  await p.waitForTimeout(300);
  let fallas = 0;
  for (const c of CASOS) {
    await p.click('.act-btn[data-act="' + c.act + '"]');
    await p.click('.rfc-btn[data-rfc="' + (c.rfc ? 'si' : 'no') + '"]');
    await p.$eval('#calcRange', (el, v) => { el.value = v; el.dispatchEvent(new Event('input')); }, String(c.mensual));
    const got = await p.evaluate(() => ({
      cobra: document.getElementById('calcCobra').textContent,
      isr: document.getElementById('calcIsr').textContent,
      ivaR: document.getElementById('calcIvaR').textContent,
      dep: document.getElementById('calcDeposito').textContent,
      anualPill: document.getElementById('calcAnualPill').textContent,
      bdDep: document.getElementById('calcBdDep').textContent,
      bdIvaLbl: document.getElementById('calcBdIvaLbl').textContent,
      bdIva: document.getElementById('calcBdIva').textContent,
      bdIsrLbl: document.getElementById('calcBdIsrLbl').textContent,
      bdIsr: document.getElementById('calcBdIsr').textContent,
      anual: document.getElementById('calcAnual').textContent,
      ctx: document.getElementById('calcContexto').textContent,
      umbral: document.getElementById('calcVerdict').classList.contains('is-advance'),
      partes: ['talDep', 'talIva', 'talIsr'].map(id => parseFloat(document.getElementById(id).style.flexGrow)),
      leyenda: document.getElementById('calcTalones').textContent,
      acts: [...document.querySelectorAll('.act-btn')].map(b => ({
        act: b.dataset.act,
        pressed: b.getAttribute('aria-pressed'),
        tasa: b.querySelector('.act-tasa').textContent,
      })),
      rfcs: [...document.querySelectorAll('.rfc-btn')].map(b => ({
        rfc: b.dataset.rfc,
        pressed: b.getAttribute('aria-pressed'),
      })),
      presets: [...document.querySelectorAll('.calc-preset')].map(b => ({
        monto: +b.dataset.monto,
        pressed: b.getAttribute('aria-pressed'),
      })),
    }));
    const errs = [];
    const tasa = (c.rfc ? ISR[c.act] : SIN_RFC) * 100;
    const tasaTxt = (tasa % 1 === 0 ? tasa.toFixed(0) : tasa.toFixed(1)) + '%';
    for (const k of ['cobra', 'isr', 'ivaR', 'dep']) if (got[k] !== c[k]) errs.push(k + ' esperado ' + c[k] + ' pintado ' + got[k]);
    if (got.anualPill !== money(c.mensual * 12) + ' al año') errs.push('anualPill pintado ' + got.anualPill);
    if (got.bdDep !== c.dep) errs.push('bdDep esperado ' + c.dep + ' pintado ' + got.bdDep);
    if (got.bdIva !== c.ivaR) errs.push('bdIva esperado ' + c.ivaR + ' pintado ' + got.bdIva);
    if (got.bdIsr !== c.isr) errs.push('bdIsr esperado ' + c.isr + ' pintado ' + got.bdIsr);
    if (got.bdIvaLbl !== 'IVA retenido (' + (c.rfc ? '50%' : '100%') + ')') errs.push('bdIvaLbl pintado ' + got.bdIvaLbl);
    if (got.bdIsrLbl !== 'ISR retenido (' + tasaTxt + ')') errs.push('bdIsrLbl pintado ' + got.bdIsrLbl);
    for (const e of c.anual) if (!got.anual.includes(e)) errs.push('anual no contiene ' + e);
    for (const e of c.ctx) if (!got.ctx.includes(e)) errs.push('contexto no contiene ' + e);
    if (got.umbral !== c.umbral) errs.push('umbral esperado ' + c.umbral + ' pintado ' + got.umbral);
    c.partes.forEach((parte, i) => { if (!(Math.abs(got.partes[i] - parte) <= 0.006)) errs.push('parte ' + i + ' del talonario: esperada ' + parte.toFixed(2) + ' pintada ' + got.partes[i]); });
    // La leyenda dice la tasa de ISR que se aplico: la de la actividad, o 20% sin RFC.
    if (!got.leyenda.includes('(' + tasaTxt + ')')) errs.push('la leyenda no dice la tasa ' + tasaTxt + ': ' + got.leyenda);
    for (const b of got.acts) {
      const espTasa = c.rfc ? ((ISR[b.act] * 100) % 1 === 0 ? (ISR[b.act] * 100).toFixed(0) : (ISR[b.act] * 100).toFixed(1)) + '%' : '20%';
      if (b.tasa !== espTasa) errs.push('act-tasa ' + b.act + ' esperada ' + espTasa + ' pintada ' + b.tasa);
      if (b.pressed !== String(b.act === c.act)) errs.push('aria-pressed ' + b.act + ' pintado ' + b.pressed);
    }
    for (const b of got.rfcs) {
      if (b.pressed !== String((b.rfc === 'si') === c.rfc)) errs.push('rfc aria-pressed ' + b.rfc + ' pintado ' + b.pressed);
    }
    for (const b of got.presets) {
      if (b.pressed !== String(b.monto === c.mensual)) errs.push('preset aria-pressed ' + b.monto + ' pintado ' + b.pressed);
    }
    if (errs.length) { fallas++; console.log('  x ' + c.act + (c.rfc ? ' con RFC ' : ' sin RFC ') + money(c.mensual) + '/mes: ' + errs.join('; ')); }
  }
  // Presets por clic e idioma EN en el desglose y la pildora anual.
  for (const m of [10000, 20000, 30000, 50000]) {
    await p.click('.calc-preset[data-monto="' + m + '"]');
    const okPreset = await p.evaluate((esp) => (
      +document.getElementById('calcRange').value === esp &&
      document.getElementById('calcAmount').textContent === '$' + esp.toLocaleString('es-MX') &&
      document.querySelector('.calc-preset[data-monto="' + esp + '"]').getAttribute('aria-pressed') === 'true'
    ), m);
    if (!okPreset) { fallas++; console.log('  x preset clic ' + m + ' no actualizo barra o aria-pressed'); }
  }
  await p.click('.act-btn[data-act="venta"]');
  await p.click('.rfc-btn[data-rfc="si"]');
  await p.click('.calc-preset[data-monto="20000"]');
  await p.click('.lang-switch .lang-btn[data-lang="en"]');
  const enCalc = await p.evaluate(() => ({
    pill: document.getElementById('calcAnualPill').textContent,
    iva: document.getElementById('calcBdIvaLbl').textContent,
    isr: document.getElementById('calcBdIsrLbl').textContent,
  }));
  if (enCalc.pill !== '$240,000 a year' || enCalc.iva !== 'VAT withheld (50%)' || enCalc.isr !== 'ISR withheld (2.5%)') {
    fallas++;
    console.log('  x desglose o pildora anual en EN no coincide: ' + JSON.stringify(enCalc));
  }
  errores.forEach(e => { fallas++; console.log('  x error de pagina: ' + e); });
  console.log(CASOS.length + ' casos, ' + fallas + ' fallas');
  await b.close();
  process.exit(fallas ? 1 : 0);
})();
