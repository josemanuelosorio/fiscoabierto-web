(function () {
    const vids = [document.getElementById('vidPlayer'), document.getElementById('vidPlayer2')];
    if (!vids[0] || !vids[1]) return;
    const section = document.getElementById('videos');
    const frame = document.getElementById('vidFrame');
    const poster = document.getElementById('vidPoster');
    const caps = Array.prototype.slice.call(document.querySelectorAll('.vid-ch'));
    const fills = caps.map(function (c) { return c.querySelector('.vid-ch-fill'); });
    const orden = caps.map(function (c) { return c.dataset.vid; });
    const textEl = document.getElementById('vidText');
    const nowEl = document.getElementById('vidNow');
    const nowN = document.getElementById('vidNowN');
    const nowT = document.getElementById('vidNowT');
    let tituloEspera = null;
    const boton = document.getElementById('vidPlay');
    const botonVoz = document.getElementById('vidVoz');
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    const narrow = window.matchMedia('(max-width: 600px)');
    // i = capitulo en curso; cur = cual de los dos <video> lo lleva.
    let i = 0, cur = 0, cargado = false, visible = false, pausadoPorScroll = false, espera = null;
    // Voz. Cada capitulo tiene una version narrada (<video>-<idioma>[-m]-voz.mp4)
    // que solo se pide con el boton Escuchar: un navegador no deja que algo con
    // sonido arranque solo, y quien no la pide no descarga nada de mas. Con la
    // voz puesta el capitulo vuelve a empezar, dura mas (el video espera a que
    // la voz termine cada rotulo) y el siguiente se carga en el mismo <video>:
    // en iPhone un video con sonido solo arranca por codigo en el elemento que
    // ya recibio el toque, asi que no se cruza con el de reserva. Se calla al
    // salir de pantalla y no vuelve a sonar sola.
    let voz = false;
    // t() y currentLanguage vienen del script principal; se leen en cada uso.
    function texto(k) { return typeof t === 'function' ? t(k) : ''; }
    function idioma() { return typeof currentLanguage === 'string' ? currentLanguage : 'es'; }
    function actual() { return vids[cur]; }
    function reserva() { return vids[1 - cur]; }
    function ultimo() { return i === orden.length - 1; }
    // Un archivo por video, idioma y formato: videos/<video>-<es|en>[-m].mp4
    function ruta(j) { return 'videos/' + orden[j] + '-' + idioma() + (narrow.matches ? '-m' : ''); }

    function reproducir() {
        const v = actual();
        const p = v.play();
        // Si el navegador no deja arrancar (ahorro de energia, datos), queda
        // el poster, que es el diagrama terminado, y el boton de play.
        if (p && p.catch) p.catch(function () { mostrarPoster(true); pintarBoton(); });
    }
    function mostrarPoster(si) {
        if (si) poster.style.backgroundImage = 'url(' + ruta(i) + '-poster.webp)';
        poster.classList.toggle('is-off', !si);
    }
    // El boton dice lo que va a hacer. Entre un capitulo y el siguiente sigue en pausa.
    function pintarBoton() {
        const v = actual();
        const estado = v.ended && ultimo() ? 'replay' : (v.paused && !espera ? 'play' : 'pause');
        boton.dataset.estado = estado;
        boton.setAttribute('aria-label', texto('vid.' + estado));
    }
    function barra(j, pct, viva) {
        fills[j].classList.toggle('is-live', viva);
        fills[j].style.width = pct + '%';
    }
    function pintarCapitulos() {
        caps.forEach(function (c, j) {
            c.setAttribute('aria-pressed', j === i ? 'true' : 'false');
            c.classList.toggle('is-done', j < i);
        });
        fills.forEach(function (f, j) { if (j !== i) barra(j, j < i ? 100 : 0, false); });
        textEl.textContent = texto('vid.tx' + (i + 1));
        titulo('0' + (i + 1), texto('vid.tab' + (i + 1)));
    }
    // El titulo sale hacia arriba, cambia y entra desde abajo. Con movimiento
    // reducido, o si el texto no cambio, se escribe directo.
    function titulo(n, nombre) {
        if (nowN.textContent === n && nowT.textContent === nombre) return;
        clearTimeout(tituloEspera);
        function poner() { nowN.textContent = n; nowT.textContent = nombre; }
        if (reduced.matches) { poner(); return; }
        nowEl.classList.add('is-out');
        tituloEspera = setTimeout(function () {
            poner();
            nowEl.classList.remove('is-out');
            nowEl.classList.add('is-in');
            void nowEl.offsetWidth; // aplica el punto de partida antes de animar
            nowEl.classList.remove('is-in');
        }, 180);
    }
    function montar(v, j) {
        const base = ruta(j) + (voz ? '-voz' : '');
        v.muted = !voz;
        if (v.dataset.base === base) return;
        v.dataset.base = base;
        v.preload = 'auto';
        v.src = base + '.mp4';
        v.load();
    }
    function enfrente(v) {
        vids.forEach(function (x) {
            x.classList.toggle('is-off', x !== v);
            x.setAttribute('aria-hidden', x === v ? 'false' : 'true');
            x.tabIndex = x === v ? 0 : -1;
        });
    }
    // Mientras corre un capitulo, el <video> de reserva baja el siguiente.
    function precargar() {
        if (voz || ultimo()) return;
        montar(reserva(), i + 1);
    }
    function cargar(correr) {
        const v = actual();
        montar(v, i);
        cargado = true;
        barra(i, 0, false);
        pintarCapitulos();
        enfrente(v);
        // Con movimiento reducido no arranca solo: el poster es el estado.
        if (!correr) mostrarPoster(true);
        if (correr) reproducir();
        pintarBoton();
    }
    // Cambio de capitulo: si el siguiente ya esta en la reserva, los dos
    // <video> se cruzan en un fundido; si no, se carga en el mismo.
    function ir(j, correr) {
        clearTimeout(espera); espera = null;
        if (cargado && j === i) { actual().currentTime = 0; if (correr) reproducir(); pintarBoton(); return; }
        const listo = !voz && cargado && reserva().dataset.base === ruta(j);
        if (listo) { actual().pause(); cur = 1 - cur; }
        i = j;
        cargar(correr);
    }
    function alternar() {
        if (!cargado) cargar(false);
        const v = actual();
        if (v.ended && ultimo()) { ir(0, true); return; }
        if (v.paused && !espera) { pausadoPorScroll = false; reproducir(); }
        else { clearTimeout(espera); espera = null; v.pause(); }
        pintarBoton();
    }
    function esActual(e) { return e.target === actual(); }
    // Pone o quita la voz. El capitulo en curso vuelve a empezar en la otra
    // version; corre si lo pidio un toque, y si no (cambio de idioma) conserva
    // lo que hacia. El video de reserva se vacia: lo que traia es de la otra version.
    function ponerVoz(si, correr) {
        voz = si;
        botonVoz.setAttribute('aria-pressed', si ? 'true' : 'false');
        clearTimeout(espera); espera = null;
        pausadoPorScroll = false;
        const r = reserva();
        r.pause(); r.muted = true; r.dataset.base = ''; r.removeAttribute('src'); r.load();
        actual().dataset.base = '';
        cargar(correr);
    }

    boton.addEventListener('click', alternar);
    botonVoz.addEventListener('click', function () { ponerVoz(!voz, true); });
    caps.forEach(function (c, j) { c.addEventListener('click', function () { ir(j, true); }); });
    vids.forEach(function (v) {
        v.addEventListener('click', alternar);
        v.addEventListener('playing', function (e) {
            if (!esActual(e)) return;
            mostrarPoster(false);
            precargar();
        });
        v.addEventListener('timeupdate', function (e) {
            if (esActual(e) && v.duration) barra(i, v.currentTime / v.duration * 100, true);
        });
        // Al terminar un capitulo pasa solo al siguiente; el ultimo se queda en su cierre.
        v.addEventListener('ended', function (e) {
            if (!esActual(e)) return;
            barra(i, 100, false);
            if (!ultimo()) espera = setTimeout(function () { espera = null; ir(i + 1, visible); }, 900);
            pintarBoton();
        });
        // Si la version narrada no carga, el capitulo sigue sin voz.
        v.addEventListener('error', function (e) { if (voz && esActual(e)) ponerVoz(false, true); });
        ['play', 'pause', 'emptied'].forEach(function (ev) {
            v.addEventListener(ev, function (e) { if (esActual(e)) pintarBoton(); });
        });
    });

    // Cambio de idioma o de formato: ambos <video> quedan con otra ruta.
    function recargar() {
        if (!cargado) { pintarCapitulos(); return; }
        const corria = !actual().paused;
        vids.forEach(function (v) { v.dataset.base = ''; });
        cargar(corria);
    }
    // setLanguage avisa cuando currentLanguage ya cambio.
    // Con la voz puesta, el cambio de idioma la quita: la que sonaba era la del otro.
    document.addEventListener('idioma', function () {
        if (voz && cargado) ponerVoz(false, !actual().paused);
        else recargar();
    });
    if (narrow.addEventListener) narrow.addEventListener('change', recargar);
    pintarCapitulos();
    pintarBoton();

    if (!('IntersectionObserver' in window)) { cargar(false); return; }
    // El poster y el video se piden cerca del viewport, no en la carga inicial.
    new IntersectionObserver(function (es) {
        if (es[0].isIntersecting && !cargado) cargar(false);
    }, { rootMargin: '600px 0px' }).observe(section);
    // Arranca solo la primera vez que se ve, y se pausa si sales a media reproduccion.
    new IntersectionObserver(function (es) {
        visible = es[0].isIntersecting;
        if (!visible && !cargado) return;
        if (!cargado) cargar(false);
        const v = actual();
        if (visible) {
            // Con voz no arranca ni sigue solo: lo que suena lo pide un toque.
            if (reduced.matches || voz) return;
            if (pausadoPorScroll || (i === 0 && v.paused && v.currentTime === 0)) { pausadoPorScroll = false; reproducir(); }
        } else if (!v.paused) {
            pausadoPorScroll = !voz;
            v.pause();
        }
    }, { threshold: 0.6 }).observe(frame);
})();
