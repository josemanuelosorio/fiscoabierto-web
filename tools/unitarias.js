// Pruebas unitarias de la lógica que no necesita navegador: plazos, cálculo
// de la retención y evaluación del diagnóstico. Corren con el ejecutor de
// pruebas que trae node.
//
// Uso, desde la raiz del repo:   node tools/unitarias.js
// Sale con código 1 si alguna falla.
//
// Las fechas esperadas no salen del código que se prueba: se calcularon
// aparte, desde el texto del art. 12 CFF (DOF, última reforma 09-04-2026),
// con una implementación independiente y revisadas en el calendario.
const test = require('node:test');
const assert = require('node:assert/strict');

const faPlazo = require('../js/plazos.js');
const calculoRetencion = require('../js/retencion.js');

// 'AAAA-MM-DD' <-> Date local a medianoche, como las arma faPlazo.
const dia = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const iso = d => [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-');

test('declaración mensual: día 17 o el siguiente día hábil (art. 12 CFF)', () => {
  const casos = [
    ['2026-01-05', '2026-01-19', 'el 17 es sábado: pasa al lunes'],
    ['2026-05-10', '2026-05-18', 'el 17 es domingo: pasa al lunes'],
    ['2025-11-03', '2025-11-18', 'el 17 es el tercer lunes de noviembre: inhábil'],
    ['2025-03-03', '2025-03-18', 'el 17 es el tercer lunes de marzo: inhábil'],
    ['2029-11-05', '2029-11-20', 'sábado, domingo y el lunes 19 inhábil: martes'],
    ['2026-10-20', '2026-11-17', 'ya pasó el de octubre: el de noviembre'],
    ['2026-11-17', '2026-11-17', 'el mismo día del plazo todavía cuenta'],
    ['2026-12-20', '2027-01-18', 'cambio de año: el 17 de enero es domingo'],
    ['2027-09-10', '2027-09-17', 'el 17 es viernes: se conserva la fecha más temprana (prórroga art. 12 solo para pago en bancos)'],
  ];
  for (const [hoy, esperado, porque] of casos) {
    assert.equal(iso(faPlazo.mensual(dia(hoy))), esperado, hoy + ': ' + porque);
  }
});

test('declaración anual: 30 de abril o el siguiente día hábil', () => {
  // 2028: el 30 de abril es domingo y el 1 de mayo es inhábil: vence el martes 2.
  let a = faPlazo.anual(dia('2028-03-01'));
  assert.equal(iso(a.fin), '2028-05-02');
  assert.equal(a.ejercicio, 2027);
  assert.equal(a.enCurso, true);
  // Pasado el plazo, la siguiente es la del año que viene.
  a = faPlazo.anual(dia('2026-05-15'));
  assert.equal(iso(a.fin), '2027-04-30');
  assert.equal(a.ejercicio, 2026);
  assert.equal(a.enCurso, false);
  // El último día todavía es el de este año.
  a = faPlazo.anual(dia('2027-04-30'));
  assert.equal(iso(a.fin), '2027-04-30');
  assert.equal(a.ejercicio, 2026);
  // Si el plazo se corre a mayo, el periodo sigue en curso hasta la fecha corrida.
  a = faPlazo.anual(dia('2028-05-01'));
  assert.equal(iso(a.fin), '2028-05-02');
  assert.equal(a.enCurso, true, '1 de mayo de 2028: la anual vence el 2 y sigue en curso');
  a = faPlazo.anual(dia('2028-05-03'));
  assert.equal(a.ejercicio, 2028);
  assert.equal(a.enCurso, false);
});

// Igualdad con tolerancia: las tasas son decimales binarios (0.025 no es exacto).
const cerca = (a, b, msg) => assert.ok(Math.abs(a - b) < 1e-6, msg + ': ' + a + ' contra ' + b);

test('recibo con RFC: tasa del 113-A y la mitad del IVA', () => {
  // venta, 20,000: IVA 3,200; ISR 2.5% = 500; IVA retenido 1,600; deposita 21,100.
  let r = calculoRetencion.recibo('venta', 20000, true);
  cerca(r.cobra, 23200, 'cobra'); cerca(r.isr, 500, 'isr'); cerca(r.ivaR, 1600, 'iva retenido'); cerca(r.dep, 21100, 'deposita');
  // transporte, 10,000: ISR 2.1% = 210; IVA retenido 800; deposita 10,590.
  r = calculoRetencion.recibo('transporte', 10000, true);
  cerca(r.isr, 210, 'isr'); cerca(r.ivaR, 800, 'iva retenido'); cerca(r.dep, 10590, 'deposita');
  // hospedaje, 10,000: ISR 4% = 400; deposita 10,400.
  r = calculoRetencion.recibo('hospedaje', 10000, true);
  cerca(r.isr, 400, 'isr'); cerca(r.dep, 10400, 'deposita');
});

test('recibo sin RFC: 20% de ISR y todo el IVA (113-C fr. IV, 18-J)', () => {
  // venta, 20,000: ISR 4,000; IVA retenido 3,200; deposita 16,000.
  const r = calculoRetencion.recibo('venta', 20000, false);
  cerca(r.isr, 4000, 'isr'); cerca(r.ivaR, 3200, 'iva retenido'); cerca(r.dep, 16000, 'deposita');
  cerca(r.tasa, 0.20, 'tasa');
});

test('umbral del 113-B: más de 300,000 al año', () => {
  assert.equal(calculoRetencion.rebasaUmbral(25000), false, '25,000 al mes son 300,000 exactos: no lo rebasa');
  assert.equal(calculoRetencion.rebasaUmbral(25001), true);
  assert.equal(calculoRetencion.rebasaUmbral(10000), false);
});

test('partes de lo cobrado: depósito, ISR e IVA suman el total', () => {
  // Venta de 20,000 con RFC: de 23,200 cobrados, 21,100 se depositan (90.95%),
  // 500 son ISR (2.16%) y 1,600 son IVA (6.90%). Cuentas hechas a mano.
  let p = calculoRetencion.partes(calculoRetencion.recibo('venta', 20000, true));
  cerca(p.dep, 21100 / 23200, 'depósito'); cerca(p.isr, 500 / 23200, 'ISR'); cerca(p.iva, 1600 / 23200, 'IVA');
  // Sin RFC: 16,000, 4,000 y 3,200 de 23,200.
  p = calculoRetencion.partes(calculoRetencion.recibo('venta', 20000, false));
  cerca(p.dep, 16000 / 23200, 'depósito sin RFC'); cerca(p.isr, 4000 / 23200, 'ISR sin RFC'); cerca(p.iva, 3200 / 23200, 'IVA sin RFC');
  // Las partes no dependen del monto y siempre suman 1.
  for (const [act, base, rfc] of [['venta', 5000, true], ['transporte', 26000, true], ['hospedaje', 60000, false]]) {
    const q = calculoRetencion.partes(calculoRetencion.recibo(act, base, rfc));
    cerca(q.dep + q.isr + q.iva, 1, act + ' ' + base + ': suma');
  }
});

// ---- Diagnóstico -----------------------------------------------------------
// Mapa del hospedaje. El sitio no puede dar por confirmada la ley de un
// estado sin que el dato lo declare: el 24 de noviembre de 2026 se publicó el
// sello «verificado» sobre nueve estados cuyo texto no se había confirmado
// como el más reciente. Desde entonces cada estado lleva el campo c, y el
// que queda en parcial lo dice en su nota, en los dos idiomas.
const HOSPEDAJE = require('../js/datos/hospedaje.js');

test('mapa: cada estado declara si su ley se confirmó en el texto vigente, y el que no, lo dice', () => {
  const claves = Object.keys(HOSPEDAJE);
  assert.equal(claves.length, 32);
  for (const k of claves) {
    const e = HOSPEDAJE[k];
    assert.ok(e.c === 'v' || e.c === 'p', k + ': falta c (v = confirmado en el texto vigente, p = parcial)');
    const dice = /No pudimos confirmar/.test(e.nota), says = /We could not confirm/.test(e.nota_en);
    if (e.c === 'p') {
      assert.ok(dice, k + ': la nota no dice que la vigencia quedó sin confirmar');
      assert.ok(says, k + ': la nota en inglés no lo dice');
    } else {
      assert.ok(!dice && !says, k + ': la nota dice sin confirmar y el dato dice confirmado');
    }
  }
});

// Portada. La serie arma sus claves de texto con el nombre de cada escena, así
// que una clave que falte no truena: se vería su nombre en pantalla. Además se
// vigila que los dos videos mudos de fondo (escritorio 16:9 y móvil vertical
// centrado) y sus pósters existan y se mantengan dentro de su presupuesto.
const fs = require('fs');
const path = require('path');
const textos = require('../js/datos/traducciones.js');

test('portada: cada texto que pide la serie existe en español y en inglés', () => {
  const claves = ['hero.title', 'hero.description', 'hero.cta', 'serie.cobra', 'serie.isr', 'serie.ivaMitad', 'serie.ivaTodo', 'serie.dep', 'serie.dia.t', 'serie.dia.n', 'serie.dia.c'];
  for (const c of ['venta', 'sinRfc', 'hospedaje']) claves.push('serie.caso.' + c, 'serie.cita.' + c);
  for (const l of ['transporte', 'venta', 'hospedaje']) claves.push('serie.ley.cita.' + l, 'serie.ley.claro.' + l);
  for (const k of claves) {
    assert.ok(textos.es[k], 'falta en ES: ' + k);
    assert.ok(textos.en[k], 'falta en EN: ' + k);
  }
  // Y al revés: ninguna clave de la serie queda sin usar.
  assert.deepEqual(Object.keys(textos.es).filter((k) => k.startsWith('serie.') && !claves.includes(k)), []);
});

test('portada: los videos y pósters de fondo existen, van sin audio y con moov al inicio', () => {
  const portada = path.join(__dirname, '../portada');
  const cajas = (buf, desde, hasta, visita) => {
    let p = desde;
    while (p + 8 <= hasta) {
      let tam = buf.readUInt32BE(p), cab = 8;
      const tipo = buf.toString('latin1', p + 4, p + 8);
      if (tam === 1) { tam = Number(buf.readBigUInt64BE(p + 8)); cab = 16; }
      if (tam < cab) break;
      visita(tipo, p, p + cab, p + tam);
      p += tam;
    }
  };
  const revisarMp4 = (nombre, topeBytes) => {
    const buf = fs.readFileSync(path.join(portada, nombre));
    assert.ok(buf.length > 100 * 1024 && buf.length <= topeBytes, nombre + ' fuera de presupuesto: ' + buf.length);
    let posMoov = -1, posMdat = -1, tieneVideo = false, tieneAudio = false;
    const baja = (ini, fin, nivel) => cajas(buf, ini, fin, (tipo, pos, a, b) => {
      if (nivel === 0 && tipo === 'moov') posMoov = pos;
      if (nivel === 0 && tipo === 'mdat' && posMdat < 0) posMdat = pos;
      if (tipo === 'moov' || tipo === 'trak' || tipo === 'mdia') baja(a, b, nivel + 1);
      else if (tipo === 'hdlr') {
        const sub = buf.toString('latin1', a + 8, a + 12);
        if (sub === 'vide') tieneVideo = true;
        if (sub === 'soun') tieneAudio = true;
      }
    });
    baja(0, buf.length, 0);
    assert.ok(posMoov >= 0 && posMdat >= 0 && posMoov < posMdat, nombre + ': falta faststart (moov en ' + posMoov + ', mdat en ' + posMdat + ')');
    assert.ok(tieneVideo, nombre + ': sin pista de video');
    assert.ok(!tieneAudio, nombre + ': trae pista de audio y rompería reproducción automática en iOS');
  };
  revisarMp4('fondo.mp4', 1.8 * 1024 * 1024);
  revisarMp4('fondo-movil.mp4', 1.2 * 1024 * 1024);
  const poster = fs.statSync(path.join(portada, 'poster.webp')).size;
  const posterMov = fs.statSync(path.join(portada, 'poster-movil.webp')).size;
  assert.ok(poster > 1024 && poster <= 80 * 1024, 'poster.webp fuera de presupuesto: ' + poster);
  assert.ok(posterMov > 1024 && posterMov <= 80 * 1024, 'poster-movil.webp fuera de presupuesto: ' + posterMov);
});

test('calculadora: las tasas iniciales en los botones de actividad coinciden con retencion.js', () => {
  const html = fs.readFileSync(path.join(__dirname, '../index.html'), 'utf8');
  const botones = [...html.matchAll(/<button[^>]*class="act-btn[^"]*"[^>]*data-act="(\w+)"[^>]*>[\s\S]*?<b class="act-tasa">([^<]+)<\/b>[\s\S]*?<\/button>/g)];
  assert.equal(botones.length, 3, 'se esperaban 3 botones de actividad con .act-tasa');
  for (const [, act, pintada] of botones) {
    assert.ok(calculoRetencion.ACTS[act], 'actividad desconocida en botón: ' + act);
    const v = calculoRetencion.ACTS[act].now * 100;
    const esperada = (v % 1 === 0 ? v.toFixed(0) : v.toFixed(1)) + '%';
    assert.equal(pintada.trim(), esperada, act + ': .act-tasa dice ' + pintada + ' y retencion.js dice ' + esperada);
  }
});

const evaluarDiagnostico = require('../js/evaluacion.js');
const translations = require('../js/datos/traducciones.js');
const resp = (categorias, ingreso, fiscal, factura, medios = []) =>
  ({ categorias, medios, nPlataformas: categorias.length, ingreso, fiscal, factura });

test('diagnóstico: los umbrales de exposición en su borde exacto (8 alta, 5 media)', () => {
  // transporte 2 + umbral 3 + declara parcial 2 + factura algunas 1 = 8
  let ev = evaluarDiagnostico(resp(['transporte'], 'umbral', 'declaro_parcial', 'algunas'));
  assert.equal(ev.puntos, 8); assert.equal(ev.nivel, 'alto');
  // transporte 2 + medio 2 + declara parcial 2 + algunas 1 = 7
  ev = evaluarDiagnostico(resp(['transporte'], 'medio', 'declaro_parcial', 'algunas'));
  assert.equal(ev.puntos, 7); assert.equal(ev.nivel, 'medio');
  // transporte 2 + medio 2 + al corriente 0 + algunas 1 = 5
  ev = evaluarDiagnostico(resp(['transporte'], 'medio', 'al_corriente', 'algunas'));
  assert.equal(ev.puntos, 5); assert.equal(ev.nivel, 'medio');
  // transporte 2 + bajo 1 + al corriente 0 + algunas 1 = 4
  ev = evaluarDiagnostico(resp(['transporte'], 'bajo', 'al_corriente', 'algunas'));
  assert.equal(ev.puntos, 4); assert.equal(ev.nivel, 'bajo');
});

test('diagnóstico: sin brecha de cumplimiento el nivel es bajo aunque el SAT vea mucho', () => {
  // marketplace 3 + hospedaje 3 + crypto 2 + muy alto 4 = 12 puntos
  const ev = evaluarDiagnostico(resp(['marketplace', 'hospedaje', 'crypto'], 'muy_alto', 'al_corriente', 'si_todas'));
  assert.equal(ev.puntos, 12); assert.equal(ev.nivel, 'bajo');
});

test('diagnóstico: el pago definitivo del 113-B', () => {
  // Plataformas del régimen, debajo del umbral: puede optar.
  let ev = evaluarDiagnostico(resp(['marketplace'], 'bajo', 'al_corriente', 'si_todas'));
  assert.ok(ev.obligaciones.includes('diag.ob.definitivo'));
  assert.ok(!ev.obligaciones.includes('diag.ob.mensuales'));
  // Con cripto u otros ingresos que el 113-B no admite: no le aplica.
  ev = evaluarDiagnostico(resp(['marketplace', 'crypto'], 'bajo', 'al_corriente', 'si_todas'));
  assert.ok(ev.obligaciones.includes('diag.ob.definitivoNo'));
  assert.ok(!ev.obligaciones.includes('diag.ob.definitivo'));
  // Cerca del umbral: ni una ni otra; declara cada mes y la anual.
  ev = evaluarDiagnostico(resp(['marketplace'], 'umbral', 'al_corriente', 'si_todas'));
  assert.ok(!ev.obligaciones.some(k => k.startsWith('diag.ob.definitivo')));
  assert.ok(ev.obligaciones.includes('diag.ob.umbralCerca'));
  assert.ok(ev.obligaciones.includes('diag.ob.mensuales') && ev.obligaciones.includes('diag.ob.anual'));
});

test('diagnóstico: pasos en orden según la situación fiscal', () => {
  // Sin alta en el SAT: RFC, firma, obligaciones, situación, buzón; y la factura.
  let ev = evaluarDiagnostico(resp(['marketplace'], 'muy_alto', 'ninguna', 'no'));
  assert.deepEqual(ev.pasos.map(p => p.n), ['01', '02', '05', '04', '03', 'cfdi']);
  assert.equal(ev.pasos[2].nota, 'pasos.oblig');
  assert.deepEqual(ev.notas, ['pasos.contador']);
  // No sabe su situación; con tres plataformas se sugiere mapearlas.
  ev = evaluarDiagnostico(resp(['marketplace', 'transporte', 'delivery'], 'bajo', 'no_se', 'si_todas'));
  assert.deepEqual(ev.pasos.map(p => p.n + (p.nota ? ':' + p.nota : '')), ['04:pasos.revisa', '02:pasos.sinPass']);
  assert.deepEqual(ev.notas, ['pasos.contador', 'pasos.mapea']);
});

test('diagnóstico: el umbral de 300,000 del 113-B no aplica fuera de plataformas de intermediación', () => {
  // Servicio a cliente en el extranjero con ingreso alto no dispara 113-B.
  let ev = evaluarDiagnostico(resp(['extranjero'], 'alto', 'al_corriente', 'si_todas', ['monedero']));
  assert.ok(!ev.obligaciones.includes('diag.ob.umbralRebasado'), 'extranjero no debe disparar umbral 113-B');
  assert.ok(!ev.obligaciones.includes('diag.ob.umbralCerca'));
  assert.ok(ev.obligaciones.includes('diag.ob.extranjero'));
  assert.ok(ev.obligaciones.includes('diag.ob.resico'));
  assert.ok(ev.visibilidad.includes('diag.ve.extranjero') && ev.visibilidad.includes('diag.ve.mMonedero'));
  // Cobro directo + tarjeta en rango umbral tampoco dispara 113-B.
  ev = evaluarDiagnostico(resp(['directo'], 'umbral', 'al_corriente', 'si_todas', ['terminal', 'efectivo']));
  assert.ok(!ev.obligaciones.includes('diag.ob.umbralCerca'));
  assert.ok(!ev.obligaciones.includes('diag.ob.umbralMixto'));
  assert.ok(ev.visibilidad.includes('diag.ve.mTerminal') && ev.visibilidad.includes('diag.ve.mEfectivo'));
  assert.ok(ev.obligaciones.includes('diag.ob.resico'));
  assert.ok(ev.obligaciones.includes('diag.ob.mensuales') && ev.obligaciones.includes('diag.ob.anual'));
});

test('diagnóstico: gestora sola no preclasifica; mezclada con plataforma condiciona el 113-B y conserva otros orígenes', () => {
  // 1. Gestora sola + SPEI al corriente: solo orienta sobre los escenarios condicionados y PROFEDET; sin RESICO, mensuales, anual, sigueFacturando ni paso 06.
  let ev = evaluarDiagnostico(resp(['gestora'], 'medio', 'al_corriente', 'si_todas', ['transferencia']));
  assert.deepEqual(ev.obligaciones, ['diag.ob.gestoraRelacion', 'diag.ob.gestoraAsimilados', 'diag.ob.gestoraIndependiente']);
  assert.ok(!ev.obligaciones.includes('diag.ob.resico'));
  assert.ok(!ev.obligaciones.includes('diag.ob.mensuales'));
  assert.ok(!ev.obligaciones.includes('diag.ob.anual'));
  assert.ok(!ev.obligaciones.includes('diag.ob.sigueFacturando'));
  assert.ok(!ev.pasos.some(p => p.n === '06'), 'gestora sola al corriente no debe forzar paso 06');
  assert.equal(ev.pasos[0].n, 'profedet', 'PROFEDET va primero para aclarar la relación');

  // 1b. Regresión (#37a): gestora sola con factura='no'/'no_se' y fiscal='alta_sin_declarar' o 'ninguna'
  // solo emite pasos neutrales de relación/constancia (sin facturar, cfdi ni paso 06).
  for (const [fisc, fact] of [['alta_sin_declarar', 'no'], ['alta_sin_declarar', 'no_se'], ['ninguna', 'no'], ['declaro_parcial', 'algunas']]) {
    const g = evaluarDiagnostico(resp(['gestora'], 'medio', fisc, fact, ['transferencia']));
    assert.ok(!g.obligaciones.includes('diag.ob.facturar'), fisc + '/' + fact + ' no debe emitir facturar');
    assert.ok(!g.obligaciones.includes('diag.ob.facturarTodo'), fisc + '/' + fact + ' no debe emitir facturarTodo');
    assert.ok(!g.obligaciones.includes('diag.ob.pendientes'), fisc + '/' + fact + ' no debe emitir pendientes');
    assert.ok(!g.obligaciones.includes('diag.ob.alta'), fisc + '/' + fact + ' no debe emitir alta');
    assert.ok(g.obligaciones.includes('diag.ob.revisaSituacion'));
    assert.ok(!g.pasos.some(p => p.n === 'cfdi' || p.n === '06' || p.n === '05' || p.n === '01'), fisc + '/' + fact + ' solo pasos neutrales');
    assert.equal(g.pasos[0].n, 'profedet');
    assert.ok(g.pasos.some(p => p.n === '04'));
  }

  // 2. Plataforma sola bajo umbral con cobro directo fuera de la app (SPEI, terminal, monedero o efectivo):
  // conserva definitivo + aviso condicional platCobroDirecto + paso 06 para declarar cobros directos (art. 113-A párr. 4 LISR / 18-L y 18-M LIVA).
  for (const medio of ['transferencia', 'terminal', 'monedero', 'efectivo']) {
    ev = evaluarDiagnostico(resp(['marketplace'], 'bajo', 'al_corriente', 'si_todas', [medio]));
    assert.ok(ev.obligaciones.includes('diag.ob.definitivo'), medio + ': conserva definitivo');
    assert.ok(ev.obligaciones.includes('diag.ob.platCobroDirecto'), medio + ': emite platCobroDirecto');
    assert.ok(ev.pasos.some(p => p.n === '06'), medio + ': cobro directo en plataforma requiere paso 06');
  }

  // 3. Plataforma + gestora (app + SPEI) bajo umbral: no excluye definitivo de golpe (gestora puede ser Cap. I), condiciona 113-B y platCobroDirecto.
  ev = evaluarDiagnostico(resp(['marketplace', 'gestora'], 'medio', 'al_corriente', 'si_todas', ['app', 'transferencia']));
  assert.ok(ev.obligaciones.includes('diag.ob.definitivoGestora'));
  assert.ok(!ev.obligaciones.includes('diag.ob.definitivoNo'));
  assert.ok(ev.obligaciones.includes('diag.ob.platCobroDirecto'));
  assert.ok(ev.obligaciones.includes('diag.ob.gestoraRelacion'));
  assert.ok(!ev.obligaciones.includes('diag.ob.resico'));
  assert.ok(ev.pasos.some(p => p.n === 'profedet') && ev.pasos.some(p => p.n === '06'));

  // 4. Regresión (#37b): plataforma + gestora con medio='app', ingreso='alto', al corriente:
  // emite umbralMixto sin forzar mensuales, anual ni paso 06 solo por el rango conjunto.
  ev = evaluarDiagnostico(resp(['marketplace', 'gestora'], 'alto', 'al_corriente', 'si_todas', ['app']));
  assert.ok(ev.obligaciones.includes('diag.ob.umbralMixto'));
  assert.ok(!ev.obligaciones.includes('diag.ob.umbralRebasado'));
  assert.ok(!ev.obligaciones.includes('diag.ob.mensuales'), 'rango conjunto con gestora no debe imponer mensuales');
  assert.ok(!ev.obligaciones.includes('diag.ob.anual'), 'rango conjunto con gestora no debe imponer anual');
  assert.ok(!ev.pasos.some(p => p.n === '06'), 'rango conjunto con gestora y solo app no debe imponer paso 06');

  // 5. Plataforma + gestora + cobro directo confirmado: conserva definitivoNo y obligaciones del origen independiente confirmado.
  ev = evaluarDiagnostico(resp(['marketplace', 'gestora', 'directo'], 'medio', 'al_corriente', 'si_todas', ['app', 'transferencia']));
  assert.ok(ev.obligaciones.includes('diag.ob.definitivoNo'));
  assert.ok(ev.obligaciones.includes('diag.ob.mensuales') && ev.obligaciones.includes('diag.ob.anual'));
  assert.ok(ev.obligaciones.includes('diag.ob.sigueFacturando'));
  assert.ok(ev.obligaciones.includes('diag.ob.gestoraRelacion'));
});

test('diagnóstico: toda clave que devuelve la evaluación existe, y todas se alcanzan', () => {
  // Todas las respuestas posibles combinando orígenes y medios de cobro.
  const CATS = ['marketplace', 'transporte', 'delivery', 'hospedaje', 'directo', 'gestora', 'contenido', 'freelance', 'extranjero', 'crypto', 'otro'];
  const MEDIOS = [[], ['transferencia'], ['terminal', 'monedero', 'efectivo']];
  const vistas = new Set();
  for (const ingreso of ['bajo', 'medio', 'umbral', 'alto', 'muy_alto'])
    for (const fiscal of ['ninguna', 'alta_sin_declarar', 'declaro_parcial', 'al_corriente', 'no_se'])
      for (const factura of ['si_todas', 'algunas', 'no', 'no_se'])
        for (const medios of MEDIOS)
          for (const a of CATS) for (const b of CATS) for (const extra of [[], ['otro']]) {
            const ev = evaluarDiagnostico(resp([a, b, ...extra], ingreso, fiscal, factura, medios));
            [...ev.visibilidad, ...ev.obligaciones, ...ev.notas, 'diag.nivel.' + ev.nivel,
             ...ev.pasos.map(p => p.nota).filter(n => n && n !== 'plazo')].forEach(k => vistas.add(k));
          }
  for (const k of vistas) {
    assert.ok(k in translations.es, 'falta en ES: ' + k);
    assert.ok(k in translations.en, 'falta en EN: ' + k);
  }
  // Y al revés: ningún texto del diagnóstico en el diccionario queda inalcanzable.
  const posibles = Object.keys(translations.es).filter(k => /^diag\.(ve|ob|nivel)\.|^pasos\.(oblig|revisa|sinPass|contador|mapea)$/.test(k));
  assert.deepEqual(posibles.filter(k => !vistas.has(k)), [], 'claves que ninguna respuesta produce');
});

// ---- Fuentes y verificación --------------------------------------------------
// Cada bloque deja un renglón con el enlace a su entrada en la sección de
// fuentes. Si un enlace apunta a una entrada que no existe, el clic no lleva a
// nada; y si una entrada pierde su fecha, tools/cifras.js deja de medir su
// edad y el generador de los videos se queda sin la fecha de la calculadora.
test('fuentes: cada enlace de bloque tiene su entrada, y cada entrada su fecha y su bloque', () => {
  const html = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'index.html'), 'utf8');
  const enlaces = [...html.matchAll(/class="fuente-ir" href="#([^"]+)"/g)].map(m => m[1]);
  const entradas = [...html.matchAll(/<details class="fuentes-bloque" id="([^"]+)">\s*<summary>.*?data-verificado="(\d{4}-\d{2}-\d{2})" data-verif-bloque="([^"]+)"/g)]
    .map(m => ({ id: m[1], fecha: m[2], bloque: m[3] }));
  assert.equal(enlaces.length, 5, 'se esperaban cinco bloques con enlace a sus fuentes');
  assert.deepEqual([...enlaces].sort(), entradas.map(e => e.id).sort(), 'los enlaces y las entradas no coinciden');
  assert.equal((html.match(/<details class="fuentes-bloque"/g) || []).length, entradas.length, 'una entrada no trae su fecha o su bloque');
  for (const e of entradas) {
    assert.equal(e.id, 'fuentes-' + e.bloque, e.id + ': el bloque de la fecha no es el de la entrada');
    assert.ok(!Number.isNaN(Date.parse(e.fecha)), e.id + ': fecha inválida');
    // La última fecha del historial es la de la entrada: no se anuncia una revisión que el historial no trae.
    const cuerpo = html.slice(html.indexOf('id="' + e.id + '"'));
    const primera = cuerpo.slice(0, cuerpo.indexOf('</details>')).match(/<ol class="fuentes-historial">\s*<li><time datetime="(\d{4}-\d{2}-\d{2})"/);
    assert.ok(primera && primera[1] === e.fecha, e.id + ': la fecha de la entrada no es la más reciente de su historial');
  }
  assert.equal((html.match(/data-verificado=/g) || []).length, entradas.length, 'hay una fecha de verificación fuera de la sección de fuentes');
});
