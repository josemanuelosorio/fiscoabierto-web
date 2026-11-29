// Comprueba la narración de los cuatro videos de la página principal.
//
// Cada video tiene dos versiones: la de siempre, sin voz, y la narrada
// (<video>-<idioma>[-m]-voz.mp4), que la página solo pide con el botón
// Escuchar. Los datos de la narración viven en videos/voz.json: cuánto dura
// cada video narrado, dónde espera a la voz y qué dice cada frase. Esto
// revisa que los datos y los archivos vengan de la misma corrida y que la voz
// no reciba nada que leería a su manera.
//
// Uso, desde la raiz del repo:   node tools/voz-inicio.js
// Sale con código 1 si algo no coincide. Solo usa node: lee la duración de
// los archivos en sus cajas MP4, sin ffmpeg.
const fs = require('fs'), path = require('path');

const RAIZ = path.resolve(__dirname, '..');
const fallas = [];
const falla = m => fallas.push(m);
const TOPE = 1.5 * 1024 * 1024;   // bytes por video narrado
const TOL = 0.15;                 // segundos: el audio va en bloques de 1024 muestras y el video en cuadros

// Recorre las cajas de un MP4: tamaño de 4 bytes, tipo de 4 letras y contenido.
function cajas(buf, desde, hasta, visita) {
  let p = desde;
  while (p + 8 <= hasta) {
    let tam = buf.readUInt32BE(p), cab = 8;
    const tipo = buf.toString('latin1', p + 4, p + 8);
    if (tam === 1) { tam = Number(buf.readBigUInt64BE(p + 8)); cab = 16; }
    if (tam < cab) break;
    visita(tipo, p + cab, p + tam);
    p += tam;
  }
}
// Duración en segundos (caja mvhd) y si trae pista de sonido (un hdlr de tipo soun).
function medio(archivo) {
  const buf = fs.readFileSync(archivo);
  let dura = null, sonido = false;
  const baja = (ini, fin) => cajas(buf, ini, fin, (tipo, a, b) => {
    if (tipo === 'moov' || tipo === 'trak' || tipo === 'mdia') baja(a, b);
    else if (tipo === 'mvhd') {
      const v = buf.readUInt8(a);
      dura = v === 1 ? Number(buf.readBigUInt64BE(a + 24)) / buf.readUInt32BE(a + 20) : buf.readUInt32BE(a + 16) / buf.readUInt32BE(a + 12);
    } else if (tipo === 'hdlr' && buf.toString('latin1', a + 8, a + 12) === 'soun') sonido = true;
  });
  baja(0, buf.length);
  if (dura === null) throw new Error('sin caja mvhd: ' + archivo);
  return { dura, sonido, bytes: buf.length };
}

const VOZ = JSON.parse(fs.readFileSync(path.join(RAIZ, 'videos/voz.json'), 'utf8'));
// Los videos de la página, en su orden.
const videos = [...fs.readFileSync(path.join(RAIZ, 'index.html'), 'utf8').matchAll(/class="vid-ch" data-vid="([\w-]+)"/g)].map(m => m[1]);
if (!videos.length) falla('no encontré videos en index.html');
// Lo que no debe llegar a la voz: cifras, símbolos y siglas. Las siglas van con su nombre completo.
const SIGLAS = { es: /\b(ISR|IVA|SAT|RFC|LISR|LIVA|CFF|LIF)\b|\bArt\./, en: /\b(VAT|SAT|RFC|ISR)\b|\bart\./ };

let revisados = 0, pesoVoz = 0, pesoSinVoz = 0;
for (const video of videos) {
  const datos = VOZ[video];
  if (!datos) { falla(`${video}: no está en videos/voz.json`); continue; }
  for (const lang of ['es', 'en']) {
    const v = datos[lang];
    if (!v) { falla(`${video} ${lang}: sin narración en videos/voz.json`); continue; }
    revisados++;
    // Las esperas van en orden y duran algo; el video narrado dura lo que el de siempre más lo que esperó.
    let antes = 0, espera = 0;
    for (const [en, dura] of v.esperas) {
      if (!(en > antes) || !(dura > 0) || en > datos.sin_voz) falla(`${video} ${lang}: espera fuera de orden, sin duración o después del final (${en}, ${dura})`);
      antes = en; espera += dura;
    }
    if (Math.abs(datos.sin_voz + espera - v.dura) > 0.02) falla(`${video} ${lang}: sin voz dura ${datos.sin_voz} s, espera ${espera.toFixed(2)} s y voz.json dice que narrado dura ${v.dura}`);
    // Lo que la voz dice no trae cifras, símbolos ni siglas.
    if (!v.frases || !v.frases.length) falla(`${video} ${lang}: sin frases`);
    for (const f of v.frases || []) {
      if (/[0-9$%×=]/.test(f.dice) || SIGLAS[lang].test(f.dice)) falla(`${video} ${lang}: la voz recibiría una cifra, un símbolo o una sigla: «${f.dice}»`);
    }
    for (const suf of ['', '-m']) {
      const sin = path.join(RAIZ, 'videos', `${video}-${lang}${suf}.mp4`), con = path.join(RAIZ, 'videos', `${video}-${lang}${suf}-voz.mp4`);
      if (!fs.existsSync(sin)) { falla(`falta videos/${path.basename(sin)}`); continue; }
      const s = medio(sin); pesoSinVoz += s.bytes;
      if (s.sonido) falla(`${path.basename(sin)}: el video sin voz trae pista de sonido`);
      if (Math.abs(s.dura - datos.sin_voz) > TOL) falla(`${path.basename(sin)}: dura ${s.dura.toFixed(2)} s y voz.json dice ${datos.sin_voz}`);
      if (!fs.existsSync(con)) { falla(`falta videos/${path.basename(con)}`); continue; }
      const c = medio(con); pesoVoz += c.bytes;
      if (!c.sonido) falla(`${path.basename(con)}: el video narrado no trae pista de sonido`);
      if (Math.abs(c.dura - v.dura) > TOL) falla(`${path.basename(con)}: dura ${c.dura.toFixed(2)} s y voz.json dice ${v.dura}`);
      if (c.bytes > TOPE) falla(`${path.basename(con)}: pesa ${(c.bytes / 1048576).toFixed(2)} MiB, más de 1.5`);
    }
  }
}
// Un video narrado que la página no usa es peso muerto en el repo.
const usados = new Set(videos.flatMap(v => ['es', 'en'].flatMap(g => ['', '-m'].map(s => `${v}-${g}${s}-voz.mp4`))));
for (const f of fs.readdirSync(path.join(RAIZ, 'videos'))) if (/-voz\.mp4$/.test(f) && !usados.has(f)) falla(`videos/${f}: la página no lo usa`);
if (!revisados) falla('ningún video tiene narración: un chequeo que no revisa nada no es chequeo');

if (fallas.length) { fallas.forEach(m => console.log('  FALLA ' + m)); process.exit(1); }
console.log(`  OK   ${revisados} narraciones coinciden con sus videos; los narrados pesan ${(pesoVoz / 1048576).toFixed(1)} MiB y los de siempre ${(pesoSinVoz / 1048576).toFixed(1)} MiB`);
