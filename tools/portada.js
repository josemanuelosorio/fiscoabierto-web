// Prueba la portada (fondo de video mudo + serie en vivo) en Chromium con Playwright:
//   1. la serie en vivo recorre sus 7 escenas y vuelve a la primera; con ?demo=sinvideo y ?demo=js no monta video;
//   2. en escritorio monta portada/fondo.mp4 mudo, en bucle, en línea, sin controles, sin foco ni toque,
//      y al cruzar 760 px cambia entre fondo.mp4 y fondo-movil.mp4;
//   3. en teléfono (390 px y 320 px) monta portada/fondo-movil.mp4 sin desborde horizontal;
//   4. al entrar directo en #fuentes no monta ni descarga el video hasta que la portada entra en vista;
//   5. si el video falla por red o si play() rechaza, se retira limpio y la serie sigue corriendo;
//   6. con movimiento reducido la serie avanza sin transiciones CSS y el fondo mudo sigue corriendo;
//   7. con un gemelo WebM, el video arranca (.listo), avanza en silencio, soporta el cambio a inglés,
//      se pausa fuera de pantalla y el vigilante lo retira si currentTime se congela 4 s.
//
// Uso, desde la raíz del repo:   node tools/portada.js     Sale con código 1 si algo falla.
const http = require('http');
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');

const WEB = path.resolve(__dirname, '..');
const MIME = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.woff2': 'font/woff2', '.webp': 'image/webp', '.png': 'image/png', '.svg': 'image/svg+xml', '.json': 'application/json', '.mp4': 'video/mp4' };
let fallas = 0;
const dice = (ok, que, extra) => { if (!ok) fallas++; console.log((ok ? '  OK    ' : '  FALLA ') + que + (extra ? ': ' + extra : '')); };

async function grabarGemelo(b) {
  const p = await b.newPage();
  const b64 = await p.evaluate(async () => {
    const c = document.createElement('canvas'); c.width = 320; c.height = 480;
    const x = c.getContext('2d'); let n = 0;
    const pinta = setInterval(() => { x.fillStyle = '#111313'; x.fillRect(0, 0, c.width, c.height); x.fillStyle = '#0F766E'; x.fillRect((n++ * 8) % 280, 120, 40, 40); }, 40);
    const rec = new MediaRecorder(c.captureStream(25), { mimeType: 'video/webm;codecs=vp8' });
    const partes = []; rec.ondataavailable = (e) => partes.push(e.data);
    const fin = new Promise((ok) => { rec.onstop = ok; });
    rec.start(); await new Promise((ok) => setTimeout(ok, 8000)); rec.stop(); await fin; clearInterval(pinta);
    const buf = new Uint8Array(await new Blob(partes).arrayBuffer());
    let s = ''; for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode.apply(null, buf.subarray(i, i + 0x8000));
    return btoa(s);
  });
  await p.close();
  return Buffer.from(b64, 'base64');
}

(async () => {
  const srv = http.createServer((q, r) => {
    const p = decodeURIComponent(q.url.split('?')[0]);
    const f = path.join(WEB, p === '/' ? 'index.html' : p);
    if (!f.startsWith(WEB) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end(); }
    r.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream' });
    fs.createReadStream(f).pipe(r);
  });
  await new Promise((ok) => srv.listen(0, '127.0.0.1', ok));
  const base = 'http://127.0.0.1:' + srv.address().port + '/';
  const b = await chromium.launch();
  const errores = [];
  const abrir = async (q, opc, reloj) => {
    const ctx = await b.newContext(Object.assign({ viewport: { width: 390, height: 844 } }, opc));
    const p = await ctx.newPage();
    p.on('pageerror', (e) => errores.push(e.message));
    if (reloj) { await p.clock.install({ time: new Date('2026-01-01T12:00:00Z') }); await p.clock.pauseAt(new Date('2026-01-01T12:00:01Z')); }
    await p.goto(q === 'about:blank' ? q : base + q);
    await p.waitForTimeout(q === 'about:blank' ? 0 : 450);
    return p;
  };
  const estado = (p) => p.evaluate(() => window.faSerie.estado());

  // 1. La serie en vivo recorre sus 7 escenas y vuelve a la primera; ?demo=sinvideo y ?demo=js no montan video.
  let p = await abrir('?demo=sinvideo&lang=es', {}, true);
  const vistas = new Set(); let volvio = false, antes = 0;
  for (let i = 0; i < 1500 && !volvio; i++) {
    await p.clock.runFor(100);
    const e = await estado(p); vistas.add(e.escena);
    if (e.escena < antes) volvio = true;
    antes = e.escena;
  }
  const total = (await estado(p)).total;
  dice(volvio && vistas.size === total, 'la serie recorre sus ' + total + ' escenas y vuelve a la primera', 'vistas ' + vistas.size);
  dice(await p.evaluate(() => !document.querySelector('.hero-video')), 'con ?demo=sinvideo no se monta video');
  await p.context().close();

  p = await abrir('?demo=js&lang=es', {}, false);
  dice(await p.evaluate(() => !document.querySelector('.hero-video')), 'con ?demo=js tampoco se monta video');
  await p.context().close();

  // 2. Escritorio (1280x800) y cruce de breakpoint 1280 <-> 390.
  p = await abrir('about:blank', { viewport: { width: 1280, height: 800 } });
  await p.route('**/portada/*.mp4', () => {}); // retenido para inspeccionar el elemento antes de que Chromium sin H.264 lo rechace
  await p.goto(base + '?lang=es');
  await p.waitForTimeout(350);
  const vDesk = await p.evaluate(() => {
    const x = document.querySelector('.hero-video');
    return x && { muted: x.muted, loop: x.loop, controls: x.controls, inline: x.playsInline, foco: x.tabIndex, oculto: x.getAttribute('aria-hidden'), toque: getComputedStyle(x).pointerEvents, src: x.getAttribute('src'), poster: x.getAttribute('poster') };
  });
  dice(!!vDesk && vDesk.src === 'portada/fondo.mp4', 'en escritorio monta portada/fondo.mp4', vDesk && vDesk.src);
  if (vDesk) {
    dice(vDesk.muted && vDesk.loop && vDesk.inline && !vDesk.controls, 'el video va mudo, en bucle, en línea y sin controles', JSON.stringify(vDesk));
    dice(vDesk.foco === -1 && vDesk.oculto === 'true' && vDesk.toque === 'none', 'el video no recibe foco ni toque');
  }
  dice(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'la portada no desborda en escritorio');
  await p.setViewportSize({ width: 390, height: 844 });
  await p.waitForTimeout(200);
  const trasAngosto = await p.evaluate(() => {
    const x = document.querySelector('.hero-video');
    return x && { src: x.getAttribute('src'), poster: x.getAttribute('poster') };
  });
  dice(!!trasAngosto && trasAngosto.src === 'portada/fondo-movil.mp4' && trasAngosto.poster === 'portada/poster-movil.webp', 'al angostar la ventana cambia a fondo-movil.mp4 y poster-movil.webp', JSON.stringify(trasAngosto));
  await p.setViewportSize({ width: 1280, height: 800 });
  await p.waitForTimeout(200);
  const trasAncho = await p.evaluate(() => { const x = document.querySelector('.hero-video'); return x && x.getAttribute('src'); });
  dice(trasAncho === 'portada/fondo.mp4', 'al volver a escritorio restaura portada/fondo.mp4', trasAncho);
  await p.context().close();

  // 3. Móvil (390x844 y 320x640): monta portada/fondo-movil.mp4 sin desborde horizontal.
  for (const [ancho, alto] of [[390, 844], [320, 640]]) {
    p = await abrir('about:blank', { viewport: { width: ancho, height: alto } });
    await p.route('**/portada/*.mp4', () => {});
    await p.goto(base + '?lang=es');
    await p.waitForTimeout(350);
    const srcMov = await p.evaluate(() => { const x = document.querySelector('.hero-video'); return x && x.getAttribute('src'); });
    dice(srcMov === 'portada/fondo-movil.mp4', 'en teléfono (' + ancho + ' px) monta portada/fondo-movil.mp4', srcMov);
    dice(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'la página no desborda a ' + ancho + ' px');
    await p.context().close();
  }

  // 4. Entrada directa a #fuentes: no monta ni pide el MP4 hasta subir a la portada.
  p = await abrir('about:blank', { viewport: { width: 1280, height: 800 } });
  let pedidosMp4 = 0;
  await p.route('**/portada/*.mp4', () => { pedidosMp4++; });
  await p.goto(base + '?lang=es#fuentes');
  await p.waitForTimeout(450);
  const montadoEnFuentes = await p.evaluate(() => !!document.querySelector('.hero-video'));
  dice(!montadoEnFuentes && pedidosMp4 === 0, 'al abrir directo en #fuentes no monta ni descarga el video de portada', 'pedidos=' + pedidosMp4);
  await p.evaluate(() => window.scrollTo(0, 0));
  await p.waitForTimeout(350);
  const montadoAlSubir = await p.evaluate(() => !!document.querySelector('.hero-video'));
  dice(montadoAlSubir && pedidosMp4 >= 1, 'al subir a la portada monta el video', 'pedidos=' + pedidosMp4);
  await p.context().close();

  // 5a. Si el video falla por red, se retira limpio y la serie en vivo sigue corriendo.
  p = await abrir('about:blank', {});
  await p.route('**/portada/*.mp4', (r) => r.abort());
  await p.goto(base + '?lang=es');
  await p.waitForTimeout(1400);
  dice(await p.evaluate(() => !document.querySelector('.hero-video')), 'un video que falla por red se retira del DOM');
  dice(await p.evaluate(() => !document.querySelector('#serie [data-i18n-js]')), 'sin video, la serie en vivo corre normal');
  await p.context().close();

  // 5b. Si video.play() rechaza (p. ej. bloqueo de reproducción automática), se retira limpio.
  p = await abrir('about:blank', {});
  await p.addInitScript(() => {
    HTMLMediaElement.prototype.play = function () { return Promise.reject(new DOMException('Bloqueado', 'NotAllowedError')); };
  });
  await p.route('**/portada/*.mp4', () => {});
  await p.goto(base + '?lang=es');
  await p.waitForTimeout(450);
  dice(await p.evaluate(() => !document.querySelector('.hero-video')), 'si play() rechaza, el video se retira del DOM');
  dice(await p.evaluate(() => !!window.faSerie && window.faSerie.estado().total === 7), 'tras rechazo de play(), la serie sigue activa');
  await p.context().close();

  // Grabación del gemelo WebM para las pruebas de reproducción real en Chromium.
  const gemelo = await grabarGemelo(b);
  dice(gemelo.length > 3000, 'el gemelo WebM de 8 s se grabó', gemelo.length + ' bytes');

  // 6. Movimiento reducido: la serie avanza sin transiciones CSS y el fondo mudo sigue corriendo (contrato de iOS Reduce Motion).
  p = await abrir('?demo=sinvideo&lang=es', { reducedMotion: 'reduce' }, true);
  await p.clock.runFor(12000);
  const r = await p.evaluate(() => ({ e: window.faSerie.estado().escena, t: getComputedStyle(document.getElementById('serie')).transitionDuration }));
  dice(r.e >= 1 && r.t === '0s', 'con movimiento reducido la serie avanza sin transiciones', JSON.stringify(r));
  await p.context().close();

  p = await abrir('about:blank', { reducedMotion: 'reduce' });
  await p.route('**/portada/*.mp4', (ruta) => ruta.fulfill({ status: 200, contentType: 'video/webm', body: gemelo }));
  await p.goto(base + '?lang=es');
  const arrancoRm = await p.waitForSelector('.hero-video.listo', { timeout: 6000 }).then(() => true, () => false);
  const sigueRm = arrancoRm && await p.evaluate(() => !document.querySelector('.hero-video').paused);
  dice(arrancoRm && sigueRm, 'con movimiento reducido el fondo mudo sigue reproduciéndose', 'listo=' + arrancoRm);
  await p.context().close();

  // 7. Con el gemelo WebM: arranca (.listo), avanza, soporta cambio a inglés, se pausa fuera de vista y el vigilante retira si se congela.
  p = await abrir('about:blank', {});
  await p.route('**/portada/*.mp4', (ruta) => ruta.fulfill({ status: 200, contentType: 'video/webm', body: gemelo }));
  await p.goto(base + '?lang=es');
  const arranco = await p.waitForSelector('.hero-video.listo', { timeout: 6000 }).then(() => true, () => false);
  dice(arranco, 'cuando el video reproduce, recibe la clase .listo');
  if (arranco) {
    const t1 = await p.evaluate(() => document.querySelector('.hero-video').currentTime);
    await p.waitForTimeout(600);
    const t2 = await p.evaluate(() => document.querySelector('.hero-video').currentTime);
    dice(t2 > t1, 'el video de fondo avanza en tiempo real', t1.toFixed(2) + ' -> ' + t2.toFixed(2));
    await p.click('.lang-switch .lang-btn[data-lang="en"]');
    await p.waitForTimeout(250);
    const enCaso = await p.evaluate(() => {
      const idx = window.faSerie.estado().escena;
      const mapa = [
        ['.serie-caso', 'serie.caso.venta'],
        ['.serie-cita', 'serie.ley.cita.transporte'],
        ['.serie-caso', 'serie.dia.t'],
        ['.serie-caso', 'serie.caso.sinRfc'],
        ['.serie-cita', 'serie.ley.cita.venta'],
        ['.serie-caso', 'serie.caso.hospedaje'],
        ['.serie-cita', 'serie.ley.cita.hospedaje'],
      ][idx];
      const nodo = document.querySelector('#serie ' + mapa[0]);
      const v = document.querySelector('.hero-video');
      return {
        escena: idx,
        texto: nodo && nodo.textContent,
        esperado: t(mapa[1]),
        sigueVideo: !!v && v.classList.contains('listo') && !v.paused,
      };
    });
    dice(enCaso.texto === enCaso.esperado && enCaso.sigueVideo, 'al pasar a inglés la serie cambia de idioma y el video sigue corriendo', JSON.stringify(enCaso));

    // Bajar hasta el pie pausa el video fuera de pantalla.
    await p.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await p.waitForTimeout(350);
    const pausadoAbajo = await p.evaluate(() => { const v = document.querySelector('.hero-video'); return !!v && v.paused; });
    dice(pausadoAbajo, 'al salir la portada de pantalla, el video se pausa');

    // Con la portada fuera de vista, ocultar y mostrar la pestaña mantiene el video en pausa.
    const siguePausadoAbajo = await p.evaluate(() => {
      Object.defineProperty(document, 'hidden', { value: true, configurable: true });
      document.dispatchEvent(new Event('visibilitychange'));
      Object.defineProperty(document, 'hidden', { value: false, configurable: true });
      document.dispatchEvent(new Event('visibilitychange'));
      const v = document.querySelector('.hero-video');
      return !!v && v.paused;
    });
    dice(siguePausadoAbajo, 'volver de pestaña oculta con la portada fuera de pantalla mantiene el video pausado');

    // Subir reanuda; ocultar la pestaña en portada pausa el video y mostrarla lo reanuda.
    await p.evaluate(() => window.scrollTo(0, 0));
    await p.waitForTimeout(350);
    const visPortada = await p.evaluate(async () => {
      Object.defineProperty(document, 'hidden', { value: true, configurable: true });
      document.dispatchEvent(new Event('visibilitychange'));
      const v = document.querySelector('.hero-video');
      const pausadoOculta = !!v && v.paused;
      Object.defineProperty(document, 'hidden', { value: false, configurable: true });
      document.dispatchEvent(new Event('visibilitychange'));
      await new Promise((ok) => setTimeout(ok, 120));
      return { pausadoOculta, reanuda: !!v && !v.paused };
    });
    dice(visPortada.pausadoOculta && visPortada.reanuda, 'al ocultar la pestaña se pausa el video y al volver en portada se reanuda', JSON.stringify(visPortada));

    // Si currentTime se congela 4 tics, el vigilante retira el video.
    await p.evaluate(() => {
      const v = document.querySelector('.hero-video');
      if (v) Object.defineProperty(v, 'currentTime', { get: () => 1.25, configurable: true });
    });
    const retiradoPorVigilante = await p.waitForFunction(() => !document.querySelector('.hero-video'), null, { timeout: 6500 }).then(() => true, () => false);
    dice(retiradoPorVigilante, 'si currentTime se congela 4 s, el vigilante retira el video');
  }
  await p.context().close();

  dice(errores.length === 0, 'sin errores de JS', errores.join(' | '));
  await b.close(); srv.close();
  console.log(fallas ? fallas + ' fallas' : 'sin fallas');
  process.exit(fallas ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
