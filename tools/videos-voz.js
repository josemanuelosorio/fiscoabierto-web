// El botón Escuchar de la sección de videos de la página principal, en un navegador de verdad.
//
// Cada capítulo tiene una versión narrada que solo se pide con ese botón. Esto
// prueba el trato entre el botón y los dos <video>: que sin tocarlo no se pida
// ni suene nada, que al pedirlo el capítulo vuelva a empezar en su versión
// narrada y con sonido, que al terminar siga con el siguiente capítulo narrado
// en el mismo <video> (en iPhone un video con sonido solo arranca por código en
// el elemento que ya recibió el toque), que se calle al salir de pantalla y no
// vuelva a sonar solo, que el cambio de idioma quite la voz, y que con
// movimiento reducido no arranque solo pero sí corra cuando se pide.
//
// El Chromium de Playwright no trae H.264 ni AAC, así que el video se sustituye
// por un doble con reloj propio: se prueba la lógica de la página, no la
// decodificación. Que el archivo se vea y se oiga se comprueba a mano.
//
// Uso, desde la raiz del repo (necesita Playwright):   node tools/videos-voz.js
const http = require('http'), fs = require('fs'), path = require('path');
let chromium;
try { ({ chromium } = require('playwright')); } catch (e) {
  console.log('playwright no esta instalado (npm install)');
  process.exit(2);
}
const raiz = path.resolve(__dirname, '..');
const tipos = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.png': 'image/png', '.mp4': 'video/mp4', '.json': 'application/json' };
const pedidos = [];
const servidor = http.createServer((req, res) => {
  const ruta = decodeURIComponent(req.url.split('?')[0]);
  pedidos.push(ruta);
  let f = path.join(raiz, ruta);
  if (!f.startsWith(raiz)) { res.writeHead(403); return res.end(); }
  if (fs.existsSync(f) && fs.statSync(f).isDirectory()) f = path.join(f, 'index.html');
  fs.readFile(f, (e, d) => { if (e) { res.writeHead(404); return res.end(); } res.writeHead(200, { 'Content-Type': tipos[path.extname(f)] || 'application/octet-stream' }); res.end(d); });
});

let fallas = 0;
const ok = (cond, msg) => { console.log((cond ? '  OK    ' : '  FALLA ') + msg); if (!cond) fallas++; };

// Doble de los <video>: no decodifica nada. Guarda la ruta que le ponen, corre
// con el reloj cuando le piden reproducir, avisa play, playing, timeupdate,
// pause y ended como el de verdad, y anota cada archivo que le montan.
const videoFalso = () => {
  window.__montados = [];
  const P = HTMLMediaElement.prototype;
  const estado = new WeakMap();
  const de = v => { if (!estado.has(v)) estado.set(v, { t: 0, antes: 0, corre: false, src: '', dura: 4 }); return estado.get(v); };
  const avanza = v => {
    const s = de(v); if (!s.corre) return;
    const ahora = performance.now(); s.t = Math.min(s.dura, s.t + (ahora - s.antes) / 1000); s.antes = ahora;
    v.dispatchEvent(new Event('timeupdate'));
    if (s.t >= s.dura) { s.corre = false; v.dispatchEvent(new Event('pause')); v.dispatchEvent(new Event('ended')); }
  };
  setInterval(() => document.querySelectorAll('video').forEach(avanza), 50);
  Object.defineProperties(P, {
    src: { configurable: true, get() { return de(this).src; }, set(x) { const s = de(this); s.src = String(x); s.t = 0; s.corre = false; window.__montados.push(s.src); } },
    currentTime: { configurable: true, get() { return de(this).t; }, set(x) { const s = de(this); s.t = x; s.antes = performance.now(); } },
    duration: { configurable: true, get() { return de(this).src ? de(this).dura : NaN; } },
    paused: { configurable: true, get() { return !de(this).corre; } },
    ended: { configurable: true, get() { const s = de(this); return !!s.src && s.t >= s.dura; } },
  });
  P.load = function () { const s = de(this); s.t = 0; s.corre = false; this.dispatchEvent(new Event('emptied')); };
  P.play = function () {
    const s = de(this); if (!s.src) return Promise.reject(new Error('sin fuente'));
    if (s.t >= s.dura) s.t = 0;
    s.corre = true; s.antes = performance.now();
    this.dispatchEvent(new Event('play')); this.dispatchEvent(new Event('playing'));
    return Promise.resolve();
  };
  P.pause = function () { const s = de(this); if (!s.corre) return; s.corre = false; this.dispatchEvent(new Event('pause')); };
  const quitar = P.removeAttribute;
  P.removeAttribute = function (n) { if (n === 'src') { const s = de(this); s.src = ''; s.t = 0; s.corre = false; } return quitar.call(this, n); };
};
// Cómo están los dos <video>, el botón de voz, el de reproducir y el capítulo en curso.
const est = p => p.evaluate(() => {
  const vs = [...document.querySelectorAll('#videos video')], frente = vs.find(v => !v.classList.contains('is-off'));
  return {
    frente: frente.id, src: frente.src.split('/').pop(), mudo: frente.muted, pausado: frente.paused, t: Math.round(frente.currentTime * 10) / 10,
    reserva: vs.find(v => v !== frente).src.split('/').pop(), reservaMuda: vs.find(v => v !== frente).muted,
    voz: document.getElementById('vidVoz').getAttribute('aria-pressed'), texto: document.getElementById('vidVoz').textContent.trim(),
    boton: document.getElementById('vidPlay').dataset.estado,
    capitulo: [...document.querySelectorAll('.vid-ch')].findIndex(c => c.getAttribute('aria-pressed') === 'true') + 1,
  };
});
const ve = (p, sel) => p.evaluate(s => document.querySelector(s).scrollIntoView({ block: 'center' }), sel);

async function abre(b, base, opts, lang) {
  const ctx = await b.newContext({ locale: 'es-MX', ...opts });
  await ctx.addInitScript(videoFalso);
  const p = await ctx.newPage();
  const errores = []; p.on('pageerror', e => errores.push(e.message));
  await p.route(/substack|fonts\.(googleapis|gstatic)\.com/, r => r.abort());
  await p.goto(base + '/?lang=' + (lang || 'es'), { waitUntil: 'load' });
  await p.waitForTimeout(400);
  return { ctx, p, errores };
}

(async () => {
  await new Promise(z => servidor.listen(0, z));
  const base = 'http://localhost:' + servidor.address().port;
  const b = await chromium.launch();

  console.log('computadora, con movimiento');
  {
    const { ctx, p, errores } = await abre(b, base, { viewport: { width: 1280, height: 800 } });
    await ve(p, '#vidFrame'); await p.waitForTimeout(1200);
    let s = await est(p);
    ok(s.src === 'como-te-retienen-es.mp4' && s.mudo && !s.pausado && s.voz === 'false' && s.texto === 'Escuchar', `sin tocar nada, el capítulo 1 corre sin voz y mudo: ${JSON.stringify(s)}`);
    ok(!pedidos.some(r => /-voz\.mp4/.test(r)) && !(await p.evaluate(() => window.__montados.some(r => /-voz/.test(r)))), 'sin tocar Escuchar no se pide ni se monta ningún video narrado');
    await p.waitForTimeout(600);
    const antes = (await est(p)).t;
    await p.click('#vidVoz'); await p.waitForTimeout(500);
    s = await est(p);
    ok(s.src === 'como-te-retienen-es-voz.mp4' && !s.mudo && !s.pausado && s.voz === 'true' && s.t < antes && s.boton === 'pause', `Escuchar monta la versión narrada, con sonido, desde el principio: ${JSON.stringify(s)} (iba en ${antes} s)`);
    ok(s.reserva === '' && s.reservaMuda, `con voz el video de reserva queda vacío y mudo: ${JSON.stringify({ reserva: s.reserva, muda: s.reservaMuda })}`);
    const elemento = s.frente;
    // El botón redondo pausa y reanuda la voz.
    await p.click('#vidPlay'); await p.waitForTimeout(200);
    s = await est(p); ok(s.pausado && s.boton === 'play' && s.voz === 'true', `el botón redondo pausa el video narrado: ${JSON.stringify(s)}`);
    await p.click('#vidPlay'); await p.waitForTimeout(200);
    s = await est(p); ok(!s.pausado && !s.mudo, `y lo reanuda con sonido: ${JSON.stringify(s)}`);
    // Al terminar el capítulo sigue el siguiente, narrado y en el mismo <video>.
    await p.evaluate(() => { const v = [...document.querySelectorAll('#videos video')].find(x => !x.classList.contains('is-off')); v.currentTime = v.duration - 0.2; });
    await p.waitForTimeout(1800);
    s = await est(p);
    ok(s.capitulo === 2 && s.src === 'con-rfc-sin-rfc-es-voz.mp4' && !s.mudo && !s.pausado && s.frente === elemento, `al terminar sigue el capítulo 2 narrado, en el mismo video: ${JSON.stringify(s)}`);
    // Otro capítulo elegido a mano: también narrado.
    await p.click('.vid-ch:nth-child(4)'); await p.waitForTimeout(400);
    s = await est(p);
    ok(s.capitulo === 4 && s.src === 'pago-definitivo-o-anticipo-es-voz.mp4' && !s.mudo && !s.pausado && s.frente === elemento, `un capítulo elegido a mano sale narrado: ${JSON.stringify(s)}`);
    // Sale de pantalla: se calla; al volver no suena solo.
    await ve(p, 'footer'); await p.waitForTimeout(800);
    s = await est(p); ok(s.pausado, `la voz se calla al salir de pantalla: ${JSON.stringify(s)}`);
    await ve(p, '#vidFrame'); await p.waitForTimeout(1200);
    s = await est(p); ok(s.pausado && s.voz === 'true' && s.boton === 'play', `y no vuelve a sonar sola al regresar: ${JSON.stringify(s)}`);
    // Cambio de idioma con la voz puesta: la quita.
    await p.click('#vidPlay'); await p.waitForTimeout(200);
    await p.evaluate(() => document.querySelector('.lang-switch .lang-btn[data-lang="en"], .lang-btn[data-lang="en"]').click()); await p.waitForTimeout(600);
    s = await est(p);
    ok(s.voz === 'false' && s.src === 'pago-definitivo-o-anticipo-en.mp4' && s.mudo && s.texto === 'Listen', `al cambiar de idioma la voz se quita y el botón queda en inglés: ${JSON.stringify(s)}`);
    await p.click('#vidVoz'); await p.waitForTimeout(400);
    s = await est(p); ok(s.src === 'pago-definitivo-o-anticipo-en-voz.mp4' && !s.mudo && !s.pausado, `en inglés suena la versión narrada en inglés: ${JSON.stringify(s)}`);
    // Quitar la voz: vuelve el video de siempre, mudo.
    await p.click('#vidVoz'); await p.waitForTimeout(400);
    s = await est(p); ok(s.voz === 'false' && s.src === 'pago-definitivo-o-anticipo-en.mp4' && s.mudo && !s.pausado, `al quitar la voz vuelve el video sin voz, mudo: ${JSON.stringify(s)}`);
    // Si la versión narrada no carga, el capítulo sigue sin voz.
    await p.click('#vidVoz'); await p.waitForTimeout(300);
    await p.evaluate(() => [...document.querySelectorAll('#videos video')].find(x => !x.classList.contains('is-off')).dispatchEvent(new Event('error'))); await p.waitForTimeout(400);
    s = await est(p); ok(s.voz === 'false' && s.mudo && /-en\.mp4$/.test(s.src), `si la versión narrada falla, sigue sin voz: ${JSON.stringify(s)}`);
    ok(errores.length === 0, 'sin errores de JS ' + errores.join(' | '));
    await ctx.close();
  }

  console.log('teléfono, movimiento reducido');
  {
    const { ctx, p, errores } = await abre(b, base, { viewport: { width: 390, height: 844 }, isMobile: true, reducedMotion: 'reduce' });
    await ve(p, '#vidFrame'); await p.waitForTimeout(1200);
    let s = await est(p);
    ok(s.pausado && s.mudo && s.voz === 'false', `con movimiento reducido el video no arranca solo: ${JSON.stringify(s)}`);
    await p.click('#vidVoz'); await p.waitForTimeout(500);
    s = await est(p);
    ok(s.src === 'como-te-retienen-es-m-voz.mp4' && !s.mudo && !s.pausado && s.voz === 'true', `Escuchar sí lo corre, narrado y en formato de teléfono: ${JSON.stringify(s)}`);
    await p.click('#vidVoz'); await p.waitForTimeout(300); await p.click('#vidPlay'); await p.waitForTimeout(200); await p.click('#vidPlay'); await p.waitForTimeout(300);
    s = await est(p);
    ok(s.src === 'como-te-retienen-es-m.mp4' && s.mudo && !s.pausado, `y Reproducir también lo corre, sin voz: ${JSON.stringify(s)}`);
    ok(errores.length === 0, 'sin errores de JS ' + errores.join(' | '));
    await ctx.close();
  }

  // La cabecera en teléfono. El botón Escuchar no puede quitarle ancho al título:
  // si un título se parte en dos líneas, la cabecera crece y el video cambia de
  // lugar al pasar de capítulo, lo pida o no la voz quien mira. Llegó a pasar al
  // agregar el botón (27 nov 2026): a 390 px se partía el capítulo 4, y a 320 los cuatro.
  console.log('teléfono, la cabecera con el botón Escuchar');
  for (const ancho of [320, 360, 390, 430]) for (const lang of ['es', 'en']) {
    const { ctx, p } = await abre(b, base, { viewport: { width: ancho, height: 800 }, isMobile: true, reducedMotion: 'reduce' }, lang);
    await ve(p, '#vidFrame'); await p.waitForTimeout(300);
    const medidas = [];
    for (let k = 1; k <= 4; k++) {
      await p.click(`.vid-ch:nth-child(${k})`); await p.waitForTimeout(150);
      medidas.push(await p.evaluate(() => {
        const t = document.getElementById('vidNowT'), voz = document.getElementById('vidVoz').getBoundingClientRect(), tit = document.getElementById('vidNow').getBoundingClientRect();
        return {
          lineas: Math.round(t.getBoundingClientRect().height / parseFloat(getComputedStyle(t).lineHeight)),
          cabecera: Math.round(document.querySelector('.vid-head').getBoundingClientRect().height),
          arriba: Math.round(document.getElementById('vidFrame').getBoundingClientRect().top + scrollY),
          vozVisible: voz.width > 40 && voz.height >= 24,
          encima: voz.left < tit.right && voz.right > tit.left && voz.top < tit.bottom && voz.bottom > tit.top,
          // El botón mide lo que su icono y su palabra: el resto de su renglón no es botón.
          vozAncho: Math.round(voz.width),
          hueco: (() => { const f = document.querySelector('.vid-head').getBoundingClientRect(), e = document.elementFromPoint(f.right - 20, voz.top + voz.height / 2); return !!(e && e.closest('#vidVoz')); })(),
        };
      }));
    }
    ok(medidas.every(m => m.lineas === 1), `${ancho} px ${lang}: el título de los cuatro capítulos cabe en una línea: ${medidas.map(m => m.lineas).join(', ')}`);
    ok(medidas.every(m => m.cabecera === medidas[0].cabecera && m.arriba === medidas[0].arriba), `${ancho} px ${lang}: la cabecera mide lo mismo y el video no cambia de lugar entre capítulos: ${medidas.map(m => m.cabecera + '/' + m.arriba).join(', ')}`);
    ok(medidas.every(m => m.vozVisible && !m.encima), `${ancho} px ${lang}: el botón Escuchar se ve, con área de toque, y no pisa el título`);
    // Un toque en el hueco a la derecha del botón, o un poco arriba de la barra
    // del capítulo 3, no puede encender la voz: nada suena sin pedirlo. La primera
    // corrección de la cabecera estiró el botón a todo el renglón y lo permitía.
    // La barra del capítulo 1 no se mira aquí: queda justo debajo del botón, así
    // que un toque 13 px o más arriba de ella cae en el botón visible, no en un hueco.
    ok(medidas.every(m => m.vozAncho <= 160 && !m.hueco), `${ancho} px ${lang}: el botón mide lo que su texto y el hueco de su renglón no es botón: ${medidas.map(m => m.vozAncho).join(', ')} px`);
    const punto = await p.evaluate(() => { const f = document.querySelector('.vid-head').getBoundingClientRect(), v = document.getElementById('vidVoz').getBoundingClientRect(), b = document.querySelector('.vid-ch:nth-child(3) .vid-ch-track').getBoundingClientRect(); return { hueco: [f.right - 20, v.top + v.height / 2], sobreBarra: [b.left + b.width / 2, b.top - 16] }; });
    // Cada toque se mira por separado: dos seguidos sobre el botón lo encenderían y lo apagarían.
    await p.mouse.click(punto.hueco[0], punto.hueco[1]); await p.waitForTimeout(200);
    let tras = await est(p);
    ok(tras.voz === 'false' && tras.mudo && !/-voz\.mp4$/.test(tras.src), `${ancho} px ${lang}: un toque en el hueco a la derecha del botón no enciende la voz: ${JSON.stringify({ voz: tras.voz, src: tras.src })}`);
    if (tras.voz === 'true') { await p.click('#vidVoz'); await p.waitForTimeout(200); }
    await p.mouse.click(punto.sobreBarra[0], punto.sobreBarra[1]); await p.waitForTimeout(250);
    tras = await est(p);
    ok(tras.voz === 'false' && tras.mudo && !/-voz\.mp4$/.test(tras.src), `${ancho} px ${lang}: un toque 16 px arriba de la barra del capítulo 3 no enciende la voz: ${JSON.stringify({ voz: tras.voz, src: tras.src })}`);
    await ctx.close();
  }

  await b.close(); servidor.close();
  console.log(fallas ? `\n${fallas} FALLAS` : '\nsin fallas');
  process.exit(fallas ? 1 : 0);
})();
