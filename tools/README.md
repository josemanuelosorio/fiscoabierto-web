# tools

## Correr todo

Desde la raíz del repo, una vez:

    npm install
    npx playwright install chromium

GitHub Actions los corre solos en cada push; para correrlos en local antes de
subir:

    npm test                    # chequeos que solo necesitan node
    npm run test:navegador      # html-validate, calculadora, idioma en el DOM y láminas
    npm run test:todo           # todos

`correr.js` corre todos los chequeos del grupo aunque alguno falle, muestra la
salida solo de los que fallaron y sale con código 1 si falló al menos uno. El
workflow `.github/workflows/pruebas.yml` corre los grupos en cada push.

`laminas.js` fallaba de forma intermitente en «p1 arranca sola al entrar», y
después del refactor del 1 de noviembre en todas las corridas. La causa estaba
en la prueba, no en el sitio: detalle en la sección de `laminas.js`. Con el
arreglo, 0 fallas en 12 corridas alternadas sobre el código anterior y el nuevo.

## unitarias.js

Pruebas de la lógica que no necesita navegador, con el ejecutor que trae node
(`node:test`): las fechas límite de `js/plazos.js` (día 17 y 30 de abril,
corridas al siguiente día hábil según el art. 12 CFF) y el recibo de
`js/retencion.js` (con y sin RFC, el umbral del 113-B y las partes de lo
cobrado que pinta el talonario), la portada (cada texto que pide la serie
existe en los dos idiomas, y el video del iPhone corresponde a la serie y no
pasa de 1.5 MiB), el mapa del hospedaje (cada estado declara
en el campo `c` si su ley se confirmó en el texto vigente, y el que queda en
parcial lo dice en su nota en los dos idiomas; sobre los datos publicados el 24
de noviembre de 2026, sin ese campo, falla) y la evaluación de
`js/evaluacion.js`: los umbrales de exposición en su borde exacto, el pago
definitivo del 113-B, el orden de los pasos y que toda clave que devuelve exista
en ES y en EN y se alcance con alguna respuesta. Las cifras esperadas
se calcularon aparte, desde el texto de la ley, no con el código que se prueba.
Quitar un día inhábil de la lista hace fallar la prueba de plazos. Con la parte
del IVA calculada sobre el ISR falla la prueba de partes (9 nov 2026).

Desde el 27 de noviembre de 2026 vigila además la sección de fuentes de la
página principal: que el enlace de cada bloque tenga su entrada, que cada
entrada traiga su fecha (`data-verificado`) y su bloque (`data-verif-bloque`),
que esa fecha sea la más reciente de su historial y que no quede ninguna fecha
de verificación fuera de la sección. De esas fechas dependen `cifras.js`, que
mide su edad, y `videos/render.js`, que toma la de la calculadora para la
tarjeta final de los videos.

    node tools/unitarias.js

## pagina.js

No es un chequeo: es la pieza que los demás usan para leer una página. Arma el
HTML como lo ve el navegador, con cada hoja de estilo local y cada
`<script src>` sustituidos por su contenido en su lugar, y para cada línea
sabe de qué archivo y línea viene. Así `cifras.js`, `i18n.js` y `css-muerto.js`
leen la página entera aunque el CSS viva en `css/` y el JS en `js/`, y sus
reportes señalan `js/calculadora.js:17` en vez de una línea del HTML.

## smoke.js

Corre los scripts de una página contra un DOM de mentiras y reporta si el
camino de arranque revienta.

Existe porque `node --check` valida sintaxis y nada más. Un identificador que
quedó libre, por ejemplo una función que se borró por accidente, es JavaScript
perfectamente válido: solo truena al ejecutarse. Ese error se publicó una vez
(commit 676d161) y dejó el diagrama de la sección de confianza en opacidad cero
en escritorio, porque el script moría después de haber puesto la clase que
apaga el respaldo de "si no hay JS, muestra todo".

Uso, desde la raíz del repo:

    node tools/smoke.js

Sin argumentos recorre los scripts de `index.html` (en línea o en `js/`) en el
orden de carga y en un mismo contexto global, como el navegador: un script ve
lo que declararon los anteriores, y si uno truena los siguientes corren igual.
Cada uno se reporta con el rotulo `<!-- ... -->` que lo antecede, y un bloque
vacio cuenta como FALLA
(antes se extraia cada script con `sed` por rotulo, y un rotulo mal escrito
daba 0 lineas y un OK vacio). Con un `.js` como argumento corre ese script
suelto; con un `.html`, hace el recorrido sobre ese archivo.

Sobre `aprende/index.html` corre sus cuatro scripts (idioma, nav, escalera y láminas). Los scripts se hablan por `window.faIdioma`.

El stub es deliberadamente tonto: si un script empieza a usar una API del DOM
que no está simulada, se agrega al stub. Un fallo por API faltante se distingue
de uno real por el mensaje (TypeError sobre un método del stub contra
ReferenceError sobre una función del propio script). `requestAnimationFrame`
corre el primer frame en el acto y deja de encolar después de cuatro, para que
un loop de dibujo no se coma la pila.

## cifras.js

Enumera cada cifra que el sitio publica junto con la fuente legal que la
respalda: la banda de cifras, las constantes de la calculadora, las 32 tasas
del mapa de hospedaje, toda línea con cita legal y toda cifra que aparece sin
cita en su misma línea. Al final compara el texto ES del HTML (respaldo sin
JS) contra `translations.es` y reporta divergencias: el mismo texto vive dos
veces en el archivo y ya divergió una vez (el pie de la calculadora perdió la
cita del 113-C en la copia HTML).

Arranca con la fecha de verificación de cada bloque y marca VENCIDO el que
pase de 90 días: ese es el selector de la rutina de mantenimiento, no la
memoria de nadie. En la página principal las fechas viven en la sección
«Fuentes y verificación», una por entrada (`data-verificado` con su
`data-verif-bloque`: cifras, calculadora, lif y mapa), y el sitio las muestra
como «Revisado el ...». En Aprende la fecha es un dato del pie y no se muestra.

En la sección del mapa compara además el respaldo sin JavaScript (la cubeta de
color y la tasa escritas en cada `<path>` del HTML) contra `js/datos/hospedaje.js`,
porque son dos copias del mismo hecho: con JavaScript manda el dato y sin él
manda el HTML. Compara también el borde punteado de la confirmación parcial. Sale con código
1 si un estado diverge o si el HTML pinta un número de estados distinto del que
tiene el dato; no detecta un estado repetido junto con otro omitido. Primera
corrida (24 nov 2026): una divergencia, San Luis Potosí en 3% en el HTML y 4%
en el dato.

La comparación toma el contenido de cada elemento hasta su propio cierre, contando las etiquetas anidadas del mismo nombre; antes se cortaba en el primer cierre de cualquier etiqueta, y un `<a>` dentro de un `<p>` daba divergencias falsas. Con `node tools/cifras.js aprende/index.html` hace lo mismo sobre la página Aprende.

No valida contra la ley: enumera. Es la lista de trabajo cuando cambia una
norma (Paquete Económico, LIF, RMF) y el contrato de lo que un monitor tiene
que vigilar.

Uso, desde la raíz del repo:

    node tools/cifras.js > cifras-vigentes.md

Correrlo después de cualquier cambio de contenido y antes de cada pasada de
verificación. Divergencias distintas de 0 se corrigen antes del push. Al
terminar una pasada de verificación, actualizar el `data-verificado` de la
entrada del bloque revisado y agregar esa fecha arriba de su historial, con una
nota en los dos idiomas si hubo algo que decir: `unitarias.js` falla si la fecha
de la entrada no es la más reciente de su historial.

## i18n.js

Reporta lo que se quedaría en español al cambiar a EN. El sistema de idioma
tiene cuatro piezas y el chequeo revisa una por una: el diccionario
`translations` (toda clave ES tiene su EN), el marcado (todo texto visible del
HTML cuelga de un `data-i18n`, o de un `data-i18n-js` si lo pinta el JS), los
datos del mapa (cada `nota` tiene `nota_en`) y, con `--dom`, el DOM real en EN
con Playwright: recorre los 32 estados y un diagnóstico completo buscando
marcas de español.

Existe porque el bug de septiembre de 2026 vivía en la cuarta pieza: el panel
del mapa inyectaba `f` y `nota` en español en los 32 estados, y ningún chequeo
lo veía porque el diccionario estaba completo.

Uso, desde la raíz del repo:

    node tools/i18n.js          # piezas 1 a 3, solo node
    node tools/i18n.js --dom    # además la 4; pide playwright instalado

Con `node tools/i18n.js aprende/index.html --dom` revisa la página Aprende: el paso 3 no aplica (no tiene mapa) y el 4 abre en EN la página y cada una de sus seis láminas, que tienen su propio diccionario.

Sale con código 1 si hay hallazgos. Los nombres de las leyes estatales (`f`)
se citan en español en los dos idiomas por contrato: son el documento que el
lector va a buscar.

## calc-goldens.js

Mueve la barra de la calculadora y cambia de actividad en la página real
(Playwright) y compara cada cifra pintada (ISR 2025/2026 o con/sin RFC, IVA
retenido con y sin RFC, totales y umbral) contra una cuenta hecha aparte, con
las tasas escritas a mano en el propio script. 30 casos: 3 actividades, con y
sin RFC, por 5 montos; tres quedan debajo del umbral de $300,000 anuales y dos
arriba.

Uso, desde la raíz del repo:

    node tools/calc-goldens.js

En cada caso revisa además el talonario del recibo: el ancho de cada parte
(depósito, IVA e ISR) contra la proporción que le toca de lo cobrado, y que la
leyenda diga la tasa de ISR que se aplicó.

Sale con código 1 si una cifra no coincide. Probado contra una copia con
IVA_RET cambiado a 0.40: fallaron los 15 casos que había entonces (10 sep 2026,
antes de separar con y sin RFC). Probado contra una copia con el talón del
ISR pintado con la parte del IVA: fallan los 30 casos; y con la leyenda diciendo
la tasa de la actividad aunque falte el RFC: fallan los 15 casos sin RFC (9 nov
2026). Correrlo antes de cualquier push que toque la calculadora o sus constantes.

## css-muerto.js

Selectores del CSS de la página (en `<style>` o en `css/`) cuyas clases o ids
no aparecen ni en el HTML ni en ninguna cadena del JS que la página carga: no
pueden aplicar nunca. Estático,
sin navegador. Las clases que el JS arma pegando cadenas (`b1` a `b5` del
mapa, `risk-alto` y compañía) van en la lista COMPUESTAS con su razón.

Uso, desde la raíz del repo:

    node tools/css-muerto.js

Sale con código 1 si hay selectores muertos. Primera corrida (10 sep 2026):
5 muertos, todos `.newsletter-form`, podados. El 42% de "CSS sin usar" que
reporta Lighthouse es otra cosa: reglas que no aplican al cargar, pero sí en
otros estados (idioma, diagnóstico, mapa, móvil).

## html-validate

No es nuestro: viene en las dependencias de desarrollo (`npm install`). Desde
la raíz del repo:

    npx html-validate index.html

La configuración vive en `.htmlvalidate.json` y no declara excepciones: la
única que hubo, `style="width:..."` en la barra de la calculadora, salió el 9
de noviembre de 2026: el ancho inicial de cada parte lo pone ahora el CSS. Primera corrida (10 sep 2026): 53
errores (38 botones sin `type`, 11 estilos en línea, iframe sin `title` y con
atributos obsoletos); ahora 0.

También `html-validate aprende/index.html`. Primera corrida (30 sep 2026):
6 errores, el nivel de la escalera en `style="--nivel: N"`; pasó a
`data-nivel` y ahora da 0.

## usted.js

Busca tuteo en el texto en español. Desde el 30 de septiembre de 2026 Fisco
Abierto habla de usted (decisión editorial): "su", "le", "lo" e imperativos como
"Consulte". El chequeo lee lo que el lector ve o lo que se indexa: nodos de
texto, los atributos `title`, `alt`, `aria-label`, `content` y `placeholder`, y
los literales de cadena de los `<script>`. Marca pronombres y posesivos (tú, tu,
tus, te, ti, contigo, tuyo) y una lista de verbos en segunda persona que el
sitio usó. El inglés no dispara nada.

Uso, desde la raíz del repo:

    node tools/usted.js                        # index.html, js/, aprende/index.html, láminas y const.js
    node tools/usted.js otro-archivo.md      # cualquier .html, .md o .js

Acepta `.html`, `.md` y `.js`. Sale con código 1 si encuentra algo. Primera
corrida sobre el sitio convertido (30 sep 2026): sin tuteo. Una clase o una
variable que se llame como una marca (`.tu`, `tuyo`) también dispara; se
renombra, porque el chequeo no distingue código de texto dentro de un literal.
El medidor de estilo de la newsletter, que vive fuera de este repo, usa la misma lista.

## voz.js

Comprueba que la narración de `/aprende` y las láminas vengan de la misma
corrida. La voz de una lámina son tres piezas: los datos de
`aprende/laminas/voz.js` (cuánto dura la narración y en qué segundos la lámina
espera a la voz), el audio de `aprende/voz/` que suena en la página y el MP4
descargable de `aprende/videos/`. Si se cambia un tiempo de una lámina o se
vuelve a narrar y falta rehacer una de las tres, la voz y la animación se
desfasan sin que nada truene.

Por cada lámina e idioma revisa que las esperas vayan en orden, que la
narración dure lo que la lámina más lo que esperó, que el audio dure lo que
dicen los datos, y que los dos videos (16:9 y 4:5) traigan pista de sonido y
duren lo que dicen los datos. También marca un audio que ninguna lámina usa y
un video con sonido sin narración declarada. Lee la duración en las cajas del
MP4, sin ffmpeg, así que corre en el CI.

    node tools/voz.js

Sale con código 1 si algo no coincide, y también si ninguna lámina tiene
narración. Primera corrida (24 nov 2026), con la voz ya narrada y los videos
todavía sin ella: 96 fallas. Cómo se narra: `videos/README.md` del proyecto,
fuera de este repo.

## portada.js

Prueba la serie de la portada en Chromium con Playwright: que la serie en vivo
recorra sus escenas y vuelva a la primera (con reloj falso, sin esperar el
minuto real); que con `?demo=video` se monte un video mudo, en bucle, sin
controles, sin foco y sin responder al toque, y que sea el del idioma de la
página; que mientras el video no arranca la serie en vivo corra debajo; que un
video que falla al cargar se quite y la serie tome el relevo; que en escritorio
y con `?demo=js` no se monte video; que con movimiento reducido la serie
avance sin transiciones; que cuando el video arranca la serie en vivo se
detenga y el video quede a la vista (que se detiene se mide también con reloj
falso: la prueba retiene el video, lo suelta y adelanta el reloj, así que esa
parte no depende de la velocidad de la máquina; que el video avanza se mide en
tiempo real); que al cambiar de idioma el video pase al suyo; y que cambiar de idioma con el video todavía sin arrancar repinte la
serie en vivo en el idioma nuevo sin descartar el video.

Existe porque el video del iPhone no se puede dar por bueno mirando la
computadora. El Chromium de Playwright no trae H.264 y no reproduce el MP4. Para
los casos en que el video sí arranca, la prueba graba en el propio navegador un
WebM corto y lo sirve en lugar del MP4: así se prueba el camino del código, no
el archivo. Que el MP4 arranca solo en un iPhone se revisa en el simulador de
iPhone o en el teléfono.

    node tools/portada.js

Sale con código 1 si algo falla. Corre en `npm run test:navegador`.

## render-portada.js y sello-portada.js

`render-portada.js` hace el video de la portada para el iPhone
(`portada/serie-es.mp4` y `portada/serie-en.mp4`): corre la serie real con un
reloj falso, fija cada transición CSS en su instante, fotografía la caja de la
serie cuadro por cuadro y une los cuadros con ffmpeg. Graba una vuelta completa
para que el video repita sin salto. Es el método de la portada de Anonmydoc.

    node tools/render-portada.js            # los dos idiomas, unos minutos
    node tools/render-portada.js --medir    # alto de cada escena por ancho e idioma

No corre en las pruebas ni en el CI: pide ffmpeg y tarda. Hay que correrlo cuando
cambian `js/portada.js`, `js/retencion.js`, los textos `serie.*` o los estilos
de la serie. `sello-portada.js` calcula una huella de los tres primeros;
el render la guarda en `portada/serie.json` y `unitarias.js` falla si la huella
ya no coincide o si un video pasa de 1.5 MiB. El CSS no entra en la huella: un
cambio de estilo de la serie pide renderizar a mano.

`--medir` existe porque la caja de la serie tiene alto fijo: si una escena mide
más que la caja, el titular brinca en computadora y el video queda cortado en el
teléfono. Primera medición (25 nov 2026): la escena más alta medía 441 px a 320
de ancho en inglés, y la caja 360; se subió a 420, y a 444 por debajo de 350 px.

## voz-inicio.js

Comprueba la narración de los cuatro videos de la página principal. Cada video
tiene dos versiones: la de siempre, sin pista de sonido, y la narrada
(`<video>-<idioma>[-m]-voz.mp4`), que la página solo pide con el botón
Escuchar. Los datos viven en `videos/voz.json`, que escribe el narrador (fuera
de este repo): cuánto dura cada video narrado, dónde espera a la voz y qué dice
cada frase.

Revisa que los 32 archivos existan; que los de siempre no traigan sonido y los
narrados sí; que cada uno dure lo que dicen los datos; que el narrado dure lo
que el de siempre más sus esperas; que lo que la voz dice no traiga cifras,
símbolos ni siglas (van con su nombre completo); que ningún narrado pase de
1.5 MiB; y que no haya un narrado que la página no use. Solo usa node: lee la
duración en las cajas del MP4.

    node tools/voz-inicio.js

## videos-voz.js

Prueba el botón Escuchar de la sección de videos en Chromium con Playwright:
que sin tocarlo no se pida ni suene nada; que al pedirlo el capítulo vuelva a
empezar en su versión narrada y con sonido; que el botón redondo la pause y la
reanude; que al terminar siga el capítulo siguiente, narrado y en el mismo
`<video>` (en iPhone un video con sonido solo arranca por código en el elemento
que ya recibió el toque, así que con voz no se cruza con el de reserva); que se
calle al salir de pantalla y no vuelva a sonar solo; que el cambio de idioma
quite la voz; que si la versión narrada no carga el capítulo siga sin voz; y
que con movimiento reducido no arranque solo pero sí corra con Escuchar o con
Reproducir.

El Chromium de Playwright no trae H.264 ni AAC, así que el video se sustituye
por un doble con reloj propio: se prueba la lógica de la página, no la
decodificación. Que el archivo se vea y se oiga se comprueba a mano.

La mayor parte de sus comprobaciones (48 de 67) son de la cabecera en teléfono,
a 320, 360, 390 y 430 px y en los dos idiomas: que el título de los cuatro
capítulos quepa en una línea, que la cabecera y el video no cambien de lugar
entre capítulos, que el botón Escuchar mida lo que su texto, y que un toque en el
hueco a su derecha o un poco arriba de la barra del capítulo 3 no encienda la
voz. Existen por dos fallas que llegaron a revisión el 27 de noviembre de 2026:
el botón partía el título, y su primera corrección lo estiró a todo el renglón.

    node tools/videos-voz.js

## laminas.js

Prueba los controles de las láminas en vivo de `/aprende` en Chromium con
Playwright: que cada lámina arranque sola al entrar en pantalla, se pause al
salir y siga al volver, termine en Repetir, respete la pausa hecha con el
botón y el cambio de idioma, y que con movimiento reducido quede en el
diagrama completo con Reproducir.

Existe por un bug que llegó a producción. La página daba una lámina por vista en cuanto
pedía reproducirla, aunque el iframe, que tiene carga diferida, todavía no
pudiera recibir la orden; al llegar, la lámina saltaba al final. Chromium pide
esos iframes mucho antes de que entren en pantalla y lo escondía. Safari los
pide al entrar, y en iPhone y en Safari de Mac salían todas terminadas. Por
eso la prueba sirve cada lámina cuando su marco ya está en pantalla, 400 ms
después, como WebKit. Sobre el código anterior al arreglo da 10 FALLAS.

Prueba además la voz (botón Escuchar): que la lámina vuelva a empezar y siga al
audio, que espere donde `voz.js` dice, que el botón principal y un toque en la
lámina pausen y reanuden la voz, que se calle al salir de pantalla y no vuelva a
sonar sola, que solo se oiga una lámina a la vez, que al quitar la voz o al
fallar el audio la lámina siga sola, que el cambio de idioma la quite, que la
barra siga a la voz cuando se reanuda por fuera de la página, y que con
movimiento reducido la lámina espere en el diagrama completo, siga a la voz
cuando se pide con Escuchar, se detenga donde iba al quitarla y vuelva al
diagrama completo si el audio falla. La de la barra entró tras la auditoría del
24 de noviembre de 2026. La de movimiento reducido cambió el 27 de noviembre:
hasta entonces la voz sonaba sobre el diagrama quieto, y en un iPhone con
«Reducir movimiento» parecía que la animación no corría. El Chromium de
Playwright no trae el códec AAC, así que el audio se sustituye por un doble con
reloj propio: se prueba el trato entre la página y la lámina, no la
decodificación. Que el archivo suene se comprueba a mano en un navegador.

Uso, desde la raíz del repo (necesita Playwright):

    node tools/laminas.js            # carga estilo WebKit
    node tools/laminas.js --rapido   # carga normal de Chromium

Levanta su propio servidor sobre la raíz del repo. Tarda unos tres minutos y sale con
código 1 si algo falla. Correrlo antes de cualquier push que toque el script
LÁMINAS EN VIVO de `aprende/index.html` o el modo en vivo de `laminas/motor.js`.

En modo WebKit la prueba espera `domcontentloaded`, no `load`. El evento `load`
espera los iframes que Chromium ya pidió, y la ruta que simula a WebKit retiene
hasta 20 s los que no están en pantalla: cuando Chromium los pedía antes de
`load`, la carga tardaba unos 22 s y p1, que está en pantalla desde el inicio,
se reproducía completa antes de revisarla («p1 arranca sola al entrar» con
Repetir y 100%). Medido el 1 de noviembre de 2026: con `load`, la carga duraba
~21.8 s en cada corrida que fallaba y ~0.1 s en las que pasaban; con
`domcontentloaded`, 0 fallas en 6 corridas sobre el código anterior al refactor
y 6 sobre el nuevo, alternadas.

Con `--rapido`, «p2 pausada queda pausada en inglés» falla siempre, desde antes
del refactor. Al cambiar de idioma la página recarga las láminas, y una lámina
que ya corrió (aunque esté en pausa a la mitad) vuelve en el diagrama completo
con Repetir, como dice el comentario del script. En modo WebKit la prueba pasa
solo porque revisa antes de que llegue la recarga de p2. Falta decidir cuál es
el comportamiento correcto; mientras, `npm run test:navegador` y el CI corren
el modo WebKit.
