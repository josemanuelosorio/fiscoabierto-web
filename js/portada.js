// ==================== PORTADA: FONDO Y SERIE ====================
// Contrato:
//   entra:   #serie (pintada en el HTML con su primera escena completa para quien
//            no tiene JS) y #heroFondo; calculoRetencion (js/retencion.js); t(),
//            currentLanguage y el evento 'idioma' (js/idioma.js).
//   sale:    detrás, un video mudo en bucle continuo y sin controles montado al
//            entrar la portada en vista (en escritorio portada/fondo.mp4 16:9;
//            en pantalla angosta portada/fondo-movil.mp4 2:3 con la acción
//            centrada; ?demo=js o ?demo=sinvideo lo apagan); encima, la serie
//            viva en dos columnas (la cuenta en pesos, la ley subrayada y
//            traducida, y el día 17 de la declaración mensual).
//   no hace: no calcula tasas ni importes: los pide a calculoRetencion, para
//            que la portada y la calculadora digan siempre lo mismo. Se
//            detiene fuera de pantalla y con la pestaña oculta. Si el video
//            no arranca o se detiene, se quita y queda el póster oscurecido.
(function () {
    'use strict';
    const serie = document.getElementById('serie');
    if (!serie || typeof calculoRetencion === 'undefined') return;
    const hero = serie.closest ? serie.closest('.hero') : null;
    const fondo = document.getElementById('heroFondo');

    // El texto de la ley es literal y va en español en los dos idiomas: es la
    // fuente. Entre corchetes internos, lo que se subraya.
    const LEY = {
        transporte: ['Tratándose de prestación de servicios de ', ['transporte terrestre de pasajeros y de entrega de bienes'], ' la retención se hará por el ', ['2.1%'], '.'],
        venta: ['[…] ', ['en sustitución de la tasa de retención'], ' a que se refiere el artículo 113-A, párrafo tercero, fracción III, de la Ley del Impuesto sobre la Renta, aplicarán la tasa del ', ['2.5 por ciento'], '.'],
        hospedaje: ['Tratándose de prestación de ', ['servicios de hospedaje'], ' la retención se hará por el ', ['4%'], '.']
    };
    const ESCENAS = [
        ['cuenta', { act: 'venta', rfc: true, clave: 'venta' }],
        ['ley', 'transporte'],
        ['dia'],
        ['cuenta', { act: 'venta', rfc: false, clave: 'sinRfc' }],
        ['ley', 'venta'],
        ['cuenta', { act: 'hospedaje', rfc: true, clave: 'hospedaje' }],
        ['ley', 'hospedaje']
    ];
    const BASE = 1000;

    const pesos = function (n) { return '$' + Math.round(n).toLocaleString('es-MX'); };
    const tasa = function (x) { return (Math.round(x * 1000) / 10).toLocaleString('es-MX') + '%'; };
    function el(etiqueta, clase, texto) {
        const n = document.createElement(etiqueta);
        if (clase) n.className = clase;
        if (texto != null) n.textContent = texto;
        return n;
    }

    // ------------------------------------------------ el reloj de la serie
    let arranque = 0;
    let actual = 0;
    let corriendo = false;
    let ultimoPaso = Date.now();
    function espera(ms, a) {
        return new Promise(function (ok, no) {
            setTimeout(function () {
                if (a !== arranque) return no('otro');
                ultimoPaso = Date.now();
                ok();
            }, ms);
        });
    }

    // ------------------------------------------------ las escenas
    function pintarCuenta(c) {
        const r = calculoRetencion.recibo(c.act, BASE, c.rfc);
        const caja = el('div', 'serie-cuenta');
        const col = el('div', 'serie-col');
        const filas = [
            [pesos(r.cobra), t('serie.cobra'), ''],
            ['− ' + pesos(r.isr), t('serie.isr').replace('{tasa}', tasa(r.tasa)), ''],
            ['− ' + pesos(r.ivaR), t(c.rfc ? 'serie.ivaMitad' : 'serie.ivaTodo'), ''],
            [pesos(r.dep), t('serie.dep'), ' total']
        ];
        const piezas = [];
        filas.forEach(function (f, i) {
            if (i === 3) piezas.push([col.appendChild(el('div', 'raya'))]);
            piezas.push([col.appendChild(el('div', 'n' + f[2], f[0])), col.appendChild(el('div', 't', f[1]))]);
        });
        caja.append(el('p', 'serie-caso', t('serie.caso.' + c.clave)), col, el('p', 'serie-cita', t('serie.cita.' + c.clave)));
        serie.replaceChildren(caja);
        return async function (a) {
            await espera(700, a);
            for (const grupo of piezas) {
                grupo.forEach(function (p) { p.classList.add('on'); });
                await espera(grupo.length === 1 ? 750 : 1200, a);
            }
            await espera(3400, a);
        };
    }

    function pintarLey(clave) {
        const caja = el('div', 'serie-ley');
        const texto = el('p', 'serie-ley-texto');
        texto.lang = 'es';
        const marcas = [];
        LEY[clave].forEach(function (x) {
            if (typeof x === 'string') texto.appendChild(document.createTextNode(x));
            else marcas.push(texto.appendChild(el('mark', '', x[0])));
        });
        const isr = calculoRetencion.recibo(clave, BASE, true).isr;
        caja.append(el('p', 'serie-cita', t('serie.ley.cita.' + clave)), texto, el('p', 'serie-ley-claro', t('serie.ley.claro.' + clave).replace('{isr}', pesos(isr))));
        serie.replaceChildren(caja);
        return async function (a) {
            await espera(2200, a);
            for (const m of marcas) { m.classList.add('on'); await espera(950, a); }
            await espera(600, a);
            caja.classList.add('traducida');
            await espera(4300, a);
        };
    }

    function pintarDia() {
        const caja = el('div', 'serie-dia');
        const cal = el('div', 'serie-cal');
        let dia17 = null;
        for (let d = 1; d <= 31; d++) {
            const n = cal.appendChild(el('span', 'n', String(d)));
            if (d === 17) dia17 = n;
        }
        const nota = el('p', 'serie-dia-nota', t('serie.dia.n'));
        const cita = el('p', 'serie-cita', t('serie.dia.c'));
        caja.append(el('p', 'serie-caso', t('serie.dia.t')), cal, nota, cita);
        serie.replaceChildren(caja);
        return async function (a) {
            await espera(1600, a);
            dia17.classList.add('on');
            await espera(1100, a);
            nota.classList.add('on'); cita.classList.add('on');
            await espera(4200, a);
        };
    }

    const PINTAR = { cuenta: pintarCuenta, ley: pintarLey, dia: pintarDia };

    async function correr(a) {
        try {
            for (;;) {
                const e = ESCENAS[actual];
                const pasos = PINTAR[e[0]](e[1]);
                serie.classList.remove('sale');
                await pasos(a);
                serie.classList.add('sale');
                await espera(420, a);
                actual = (actual + 1) % ESCENAS.length;
            }
        } catch (err) { if (err !== 'otro') throw err; }
    }

    let enVista = !('IntersectionObserver' in window);
    let heroEnVista = enVista;

    function iniciar() {
        if (corriendo || document.hidden || !enVista) return;
        corriendo = true;
        ultimoPaso = Date.now();
        correr(++arranque);
    }
    function detener() {
        corriendo = false;
        arranque++;
        serie.classList.remove('sale');
    }

    // ------------------------------------------------ video de fondo (escritorio y móvil)
    const modo = new URLSearchParams(location.search).get('demo');
    const usarVideo = !!fondo && modo !== 'js' && modo !== 'sinvideo';
    const angosto = window.matchMedia('(max-width: 760px)');
    let video = null;
    let videoDescartado = false;
    let videoListo = false;
    let pedido = 0;

    function fuenteVideo() { return angosto.matches ? 'portada/fondo-movil.mp4' : 'portada/fondo.mp4'; }
    function posterVideo() { return angosto.matches ? 'portada/poster-movil.webp' : 'portada/poster.webp'; }

    function abandonarVideo() {
        videoDescartado = true;
        if (!video) return;
        if (video.remove) video.remove();
        else if (video.parentNode) video.parentNode.removeChild(video);
        video = null;
        videoListo = false;
    }

    function pausarVideo() {
        if (video && typeof video.pause === 'function') {
            pedido++;
            video.pause();
        }
    }

    function montarVideo() {
        if (!usarVideo || video || videoDescartado) return;
        const v = document.createElement('video');
        v.className = 'hero-video';
        v.muted = true;
        v.defaultMuted = true;
        v.loop = true;
        v.playsInline = true;
        v.controls = false;
        v.preload = 'auto';
        v.disablePictureInPicture = true;
        v.poster = posterVideo();
        [['muted', ''], ['playsinline', ''], ['webkit-playsinline', ''], ['disableremoteplayback', ''], ['aria-hidden', 'true'], ['tabindex', '-1']]
            .forEach(function (p) { v.setAttribute(p[0], p[1]); });
        v.addEventListener('playing', function () {
            videoListo = true;
            v.classList.add('listo');
        });
        v.addEventListener('error', abandonarVideo);
        v.src = fuenteVideo();
        fondo.appendChild(v);
        video = v;
    }

    function reproducir() {
        if (!usarVideo || videoDescartado || document.hidden || !heroEnVista) return;
        if (!video) montarVideo();
        if (!video || typeof video.play !== 'function') return;
        const mio = ++pedido;
        const p = video.play();
        if (p && p.catch) p.catch(function () { if (mio === pedido) abandonarVideo(); });
    }

    if (heroEnVista) reproducir();

    if (angosto.addEventListener) {
        angosto.addEventListener('change', function () {
            if (!video) return;
            const nueva = fuenteVideo();
            if (video.getAttribute('src') === nueva) return;
            videoListo = false;
            video.classList.remove('listo');
            video.poster = posterVideo();
            video.src = nueva;
            if (heroEnVista && !document.hidden) reproducir();
            else pausarVideo();
        });
    }

    // Vigilante: revisa una vez por segundo el video (si .hero está a la vista) y la serie (si >= 25%).
    let tVideo = -1;
    let quieto = 0;
    function serieVisible() {
        const r = serie.getBoundingClientRect();
        const alto = r.height || 1;
        const vis = Math.min(r.bottom, window.innerHeight) - Math.max(r.top, 0);
        return vis >= alto * 0.25;
    }
    setInterval(function () {
        if (document.hidden) { quieto = 0; return; }
        if (video && heroEnVista) {
            if (video.paused) reproducir();
            else if (videoListo) {
                quieto = Math.abs(video.currentTime - tVideo) < 0.05 ? quieto + 1 : 0;
                tVideo = video.currentTime;
                if (quieto >= 4) abandonarVideo();
            }
        } else {
            quieto = 0;
        }
        if (!serieVisible()) return;
        if (!corriendo) { enVista = true; iniciar(); }
        else if (Date.now() - ultimoPaso > 9000) { detener(); iniciar(); }
    }, 1000);

    if ('IntersectionObserver' in window) {
        new IntersectionObserver(function (e) {
            enVista = e[0].isIntersecting && e[0].intersectionRatio >= 0.25;
            if (enVista) iniciar(); else detener();
        }, { threshold: [0, 0.25] }).observe(serie);

        if (hero) {
            const observarHero = function () {
                new IntersectionObserver(function (e) {
                    heroEnVista = e[0].isIntersecting;
                    if (heroEnVista) reproducir(); else pausarVideo();
                }, { threshold: 0 }).observe(hero);
            };
            // Con ancla en la URL (#fuentes, #calculadora...), el navegador salta al
            // fragmento al cerrar el documento; observar un turno después evita pedir
            // el MP4 en el cuadro inicial antes del salto.
            if (location.hash && location.hash.length > 1) {
                requestAnimationFrame(function () { setTimeout(observarHero, 0); });
            } else {
                observarHero();
            }
        }
    } else {
        iniciar();
    }

    document.addEventListener('visibilitychange', function () {
        if (document.hidden) { detener(); pausarVideo(); return; }
        reproducir();
        iniciar();
    });

    document.addEventListener('idioma', function () {
        if (corriendo) { detener(); iniciar(); }
        else {
            const e = ESCENAS[actual];
            PINTAR[e[0]](e[1]);
        }
    });

    window.faSerie = { estado: function () { return { escena: actual, sale: serie.classList.contains('sale'), total: ESCENAS.length }; } };
})();
