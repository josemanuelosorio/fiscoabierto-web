// ==================== EVALUACION DEL DIAGNOSTICO ====================
// Contrato: entran las respuestas del diagnostico en dos ejes separados:
// categorias (origen o relacion de la operacion) y medios (como recibe el
// dinero: app, transferencia, terminal, monedero o efectivo), junto con
// cuantas fuentes selecciono, ingreso, situacion fiscal y facturacion.
// Salen el nivel de exposicion y las claves del diccionario (diag.*, pasos.*)
// de lo que el SAT ve, de las obligaciones y de los pasos a seguir.
// No toca el DOM ni el idioma: js/diagnostico.js traduce las claves y pinta;
// tools/unitarias.js lo prueba en node.
var evaluarDiagnostico = (function () {
    // Puntos de exposicion. Es una escala del sitio para ordenar casos, no una
    // regla de la ley: suma lo visible que es cada fuente de ingreso para el
    // SAT, el nivel de ingreso y la brecha de cumplimiento que declara el lector.
    const PUNTOS = {
        categoria: { marketplace: 3, transporte: 2, delivery: 2, hospedaje: 3, directo: 2, gestora: 2, contenido: 2, freelance: 2, extranjero: 2, crypto: 2 },
        ingreso: { muy_alto: 4, alto: 3, umbral: 3, medio: 2 }, // cualquier otro ingreso suma 1
        fiscal: { ninguna: 4, alta_sin_declarar: 3, declaro_parcial: 2, no_se: 3 },
        factura: { no: 2, no_se: 2, algunas: 1 }
    };
    // Con 8 puntos o mas la exposicion es alta; de 5 a 7, media; abajo, baja.
    const ALTA = 8, MEDIA = 5;
    const VISIBLES = ['marketplace', 'transporte', 'delivery', 'hospedaje', 'directo', 'gestora', 'contenido', 'freelance', 'extranjero', 'crypto'];
    const MEDIOS_VISIBLES = {
        transferencia: 'diag.ve.mTransferencia',
        terminal: 'diag.ve.mTerminal',
        monedero: 'diag.ve.mMonedero',
        efectivo: 'diag.ve.mEfectivo'
    };

    function evaluar(r) {
        const cat = new Set(r.categorias || []);
        const med = new Set(r.medios || []);
        const tiene = function (c) { return cat.has(c); };
        const tieneMedio = function (m) { return med.has(m); };
        let puntos = 0;
        const visibilidad = [], obligaciones = [];

        // --- Visibilidad por origen o relacion ---
        VISIBLES.forEach(function (c) {
            if (tiene(c)) { visibilidad.push('diag.ve.' + c); puntos += PUNTOS.categoria[c]; }
        });

        // --- Visibilidad por medio de cobro (segundo eje separado) ---
        Object.keys(MEDIOS_VISIBLES).forEach(function (m) {
            if (tieneMedio(m)) visibilidad.push(MEDIOS_VISIBLES[m]);
        });

        const plataformasRegimen = tiene('marketplace') || tiene('transporte') || tiene('hospedaje') || tiene('delivery');
        // Origenes de actividad independiente confirmada fuera de plataformas de
        // intermediacion. gestora queda aparte porque su relacion (laboral,
        // asimilados o independiente) debe aclararse primero sin preclasificar.
        const cobroDirectoOIndep = tiene('directo') || tiene('freelance') || tiene('extranjero');
        const independienteConfirmado = cobroDirectoOIndep || tiene('contenido') || tiene('otro');
        const otrosExcluyenConfirmado = tiene('crypto') || tiene('contenido') || cobroDirectoOIndep;
        const tieneOtrasFuentes = independienteConfirmado || tiene('gestora') || tiene('crypto');
        const soloGestora = tiene('gestora') && !plataformasRegimen && !independienteConfirmado && !tiene('crypto');
        const excedeUmbral = r.ingreso === 'umbral' || r.ingreso === 'alto' || r.ingreso === 'muy_alto';
        const cobroDirectoEnPlat = plataformasRegimen && (tieneMedio('transferencia') || tieneMedio('terminal') || tieneMedio('monedero') || tieneMedio('efectivo'));

        // Si gestora es el unico origen, orienta primero a aclarar la relacion
        // antes de mostrar avisos fiscales generales.
        if (soloGestora) {
            obligaciones.push('diag.ob.gestoraRelacion');
            obligaciones.push('diag.ob.gestoraAsimilados');
            obligaciones.push('diag.ob.gestoraIndependiente');
        }

        // --- Ingresos ---
        puntos += PUNTOS.ingreso[r.ingreso] || 1;
        // Umbral de $300,000 del Art. 113-B LISR: solo aplica a quienes tienen
        // ingresos por plataformas de intermediacion (Seccion III). Si hay otras
        // fuentes mezcladas, el rango conjunto no basta para decidir el limite.
        if (plataformasRegimen && excedeUmbral) {
            if (tieneOtrasFuentes) obligaciones.push('diag.ob.umbralMixto');
            else if (r.ingreso === 'alto' || r.ingreso === 'muy_alto') obligaciones.push('diag.ob.umbralRebasado');
            else obligaciones.push('diag.ob.umbralCerca');
        }

        // --- Situacion fiscal ---
        puntos += PUNTOS.fiscal[r.fiscal] || 0;
        const porFiscal = { ninguna: 'diag.ob.alta', alta_sin_declarar: 'diag.ob.pendientes', declaro_parcial: 'diag.ob.revisaIngresos', no_se: 'diag.ob.revisaSituacion' };
        if (soloGestora) {
            // Sin preclasificar el caso laboral/asimilados/independiente: solo
            // sugiere revisar constancia si reporta alguna brecha o duda fiscal.
            if (r.fiscal !== 'al_corriente') obligaciones.push('diag.ob.revisaSituacion');
        } else if (porFiscal[r.fiscal]) {
            obligaciones.push(porFiscal[r.fiscal]);
        }

        // --- Facturacion ---
        puntos += PUNTOS.factura[r.factura] || 0;
        if (!soloGestora) {
            if (r.factura === 'no' || r.factura === 'no_se') obligaciones.push('diag.ob.facturar');
            if (r.factura === 'algunas') obligaciones.push('diag.ob.facturarTodo');
        }

        // --- Obligaciones por origen/relacion y medio de cobro ---
        // El 113-B solo admite ingresos de plataformas mas sueldo o asimilados
        // (cap. I) e intereses (cap. VI). Si ademas hay gestora sin otro origen
        // independiente confirmado, la elegibilidad queda condicionada.
        if (plataformasRegimen && !excedeUmbral) {
            if (otrosExcluyenConfirmado) obligaciones.push('diag.ob.definitivoNo');
            else if (tiene('gestora')) obligaciones.push('diag.ob.definitivoGestora');
            else obligaciones.push('diag.ob.definitivo');
        }

        // Una venta pactada en plataforma y cobrada directamente al cliente por
        // transferencia o efectivo sigue dentro del regimen de intermediacion
        // (Art. 113-A, parrafo cuarto LISR y art. 18-M, parrafo segundo LIVA).
        if (cobroDirectoEnPlat) {
            obligaciones.push('diag.ob.platCobroDirecto');
        }

        // Caso de pagos periodicos con factura a empresa o gestora cuando viene
        // mezclado con otros origenes.
        if (tiene('gestora') && !soloGestora) {
            obligaciones.push('diag.ob.gestoraRelacion');
            obligaciones.push('diag.ob.gestoraAsimilados');
            obligaciones.push('diag.ob.gestoraIndependiente');
        }

        // Servicios contratados por un cliente en el extranjero: ISR en Mexico
        // y reglas de exportacion de servicios (art. 29, fr. IV, inciso i) LIVA).
        if (tiene('extranjero')) {
            obligaciones.push('diag.ob.extranjero');
        }

        // Cobro directo o servicios independientes confirmados sin plataformas:
        // informa sobre RESICO si reune los requisitos del art. 113-E LISR.
        if (cobroDirectoOIndep && !plataformasRegimen) {
            obligaciones.push('diag.ob.resico');
        }

        // Cripto de persona fisica fuera de actividad empresarial es enajenacion
        // de bienes (pago por operacion, Art. 126 LISR), no pagos mensuales.
        // Cuando gestora es el unico origen o viene mezclada con plataforma sin
        // otro origen independiente confirmado, el rango conjunto no impone
        // declaraciones mensuales ni anual (umbralMixto expresa la condicion).
        const umbralSoloPlataformas = plataformasRegimen && excedeUmbral && !tieneOtrasFuentes;
        const mensuales = umbralSoloPlataformas || independienteConfirmado;
        if (mensuales) obligaciones.push('diag.ob.mensuales');
        if (mensuales || tiene('crypto')) obligaciones.push('diag.ob.anual');
        if ((tiene('contenido') || cobroDirectoOIndep) && r.factura === 'si_todas') obligaciones.push('diag.ob.sigueFacturando');
        if (tiene('crypto')) obligaciones.push('diag.ob.enajenacion');

        // --- Pasos ---
        // Cada paso es un tramite de la rama del panel (01 a 06), la factura o
        // la orientacion laboral gratuita en PROFEDET; nota es una clave del
        // diccionario o 'plazo' (agrega la fecha limite).
        const pasos = [];
        function paso(n, nota) {
            if (pasos.some(function (x) { return x.n === n; })) return;
            pasos.push({ n: n, nota: nota });
        }
        if (soloGestora) {
            // Solo pasos neutrales de aclaracion de relacion y constancia, sin
            // imponer facturar (cfdi) ni declarar (06) antes de definir el vinculo.
            paso('profedet');
            if (r.fiscal === 'no_se') { paso('04', 'pasos.revisa'); paso('02', 'pasos.sinPass'); }
            else if (r.fiscal === 'alta_sin_declarar' || r.fiscal === 'declaro_parcial') { paso('04', 'pasos.revisa'); paso('03'); }
            else if (r.fiscal === 'ninguna') { paso('04', 'pasos.revisa'); }
            else { paso('03'); }
        } else {
            if (r.fiscal === 'ninguna') { paso('01'); paso('02'); paso('05', 'pasos.oblig'); paso('04'); paso('03'); }
            else if (r.fiscal === 'no_se') { paso('04', 'pasos.revisa'); paso('02', 'pasos.sinPass'); }
            else if (r.fiscal === 'alta_sin_declarar') { paso('04'); paso('06', 'plazo'); paso('03'); }
            else if (r.fiscal === 'declaro_parcial') { paso('04'); paso('05', 'pasos.oblig'); paso('06', 'plazo'); }
            else { if (mensuales || cobroDirectoEnPlat) paso('06', 'plazo'); paso('03'); }
            if (r.factura === 'no' || r.factura === 'no_se' || r.factura === 'algunas') paso('cfdi');
            if (tiene('gestora')) paso('profedet');
        }
        const notas = [];
        if (r.fiscal === 'ninguna' || r.fiscal === 'alta_sin_declarar' || r.fiscal === 'no_se') notas.push('pasos.contador');
        if (r.nPlataformas > 2) notas.push('pasos.mapea');

        // --- Nivel final ---
        // La visibilidad sola no es exposicion: sin brecha de cumplimiento, el nivel es bajo.
        const sinBrecha = r.fiscal === 'al_corriente' && r.factura === 'si_todas';
        const nivel = sinBrecha ? 'bajo' : puntos >= ALTA ? 'alto' : puntos >= MEDIA ? 'medio' : 'bajo';

        return { nivel: nivel, puntos: puntos, visibilidad: visibilidad, obligaciones: obligaciones, pasos: pasos, notas: notas };
    }

    evaluar.PUNTOS = PUNTOS;
    evaluar.ALTA = ALTA;
    evaluar.MEDIA = MEDIA;
    return evaluar;
})();

// En node (pruebas de tools/) el mismo archivo se puede cargar con require.
if (typeof module !== 'undefined') module.exports = evaluarDiagnostico;
