/*
 * Persistencia local (localStorage) y motor de repaso espaciado (sistema Leitner).
 * Todo el progreso queda en el navegador del usuario; se puede exportar/importar en JSON.
 */
(function () {
  var KEY = 'ecep-entrenador-v1';
  // Días hasta el próximo repaso según la "caja" Leitner (0 = repasar hoy)
  var INTERVALOS = [0, 1, 3, 7, 14, 30, 60];

  function hoy(d) {
    d = d || new Date();
    var m = String(d.getMonth() + 1).padStart(2, '0');
    var day = String(d.getDate()).padStart(2, '0');
    return d.getFullYear() + '-' + m + '-' + day;
  }
  function sumarDias(fechaISO, n) {
    var p = fechaISO.split('-').map(Number);
    var d = new Date(p[0], p[1] - 1, p[2]);
    d.setDate(d.getDate() + n);
    return hoy(d);
  }

  function estadoInicial() {
    return {
      version: 1,
      items: {},        // id -> { caja, vence, intentos, aciertos, hist: [{ts, ok, conf, ms, modo}] }
      errores: [],      // { id, ts, elegida, tipo, reflexion, superado }
      sims: [],         // { ts, total, correctas, seg, segLimite, porSub: {sub: [c, n]} }
      juegos: { agilidad: { record: 0, partidas: 0 }, memoria: { mejorSeg: null, mejorMov: null, partidas: 0 } },
      dias: {},         // 'YYYY-MM-DD' -> cantidad de respuestas
      reflexiones: [],  // { ts, texto }
      ajustes: { metaDiaria: 15 }
    };
  }

  var estado;
  function cargar() {
    try {
      var raw = localStorage.getItem(KEY);
      estado = raw ? Object.assign(estadoInicial(), JSON.parse(raw)) : estadoInicial();
    } catch (e) {
      estado = estadoInicial();
    }
    return estado;
  }
  function guardar() {
    try { localStorage.setItem(KEY, JSON.stringify(estado)); } catch (e) { /* almacenamiento no disponible */ }
  }

  function itemEstado(id) {
    if (!estado.items[id]) estado.items[id] = { caja: 0, vence: null, intentos: 0, aciertos: 0, hist: [] };
    return estado.items[id];
  }

  /*
   * Registra una respuesta y reprograma el ítem.
   * conf: 'seguro' | 'duda' | 'azar' (metacognición). Un acierto "seguro" avanza de caja;
   * un acierto con duda o al azar se mantiene; un error vuelve a la caja 0 (repaso hoy).
   */
  function registrar(id, ok, conf, ms, modo) {
    var it = itemEstado(id);
    it.intentos++;
    if (ok) it.aciertos++;
    it.hist.push({ ts: Date.now(), ok: ok, conf: conf || null, ms: ms || 0, modo: modo || 'practica' });
    if (it.hist.length > 12) it.hist = it.hist.slice(-12);
    if (!ok) it.caja = 0;
    else if (conf === 'seguro') it.caja = Math.min(it.caja + 1, INTERVALOS.length - 1);
    else it.caja = Math.max(it.caja, 1);
    var dias = ok ? INTERVALOS[it.caja] : 0;
    if (ok && conf === 'azar') dias = 1;
    it.vence = sumarDias(hoy(), dias);
    var k = hoy();
    estado.dias[k] = (estado.dias[k] || 0) + 1;
    guardar();
    return it;
  }

  function vencidos(banco) {
    var h = hoy();
    return banco.filter(function (q) {
      var it = estado.items[q.id];
      return it && it.vence && it.vence <= h;
    });
  }

  /* Dominio de un subeje: promedio ponderado de las últimas respuestas (las recientes pesan más). */
  function dominioSubeje(sub, banco) {
    var respuestas = [];
    banco.forEach(function (q) {
      if (q.sub !== sub) return;
      var it = estado.items[q.id];
      if (it) it.hist.forEach(function (h) { respuestas.push(h); });
    });
    if (!respuestas.length) return null;
    respuestas.sort(function (a, b) { return a.ts - b.ts; });
    respuestas = respuestas.slice(-15);
    var num = 0, den = 0;
    respuestas.forEach(function (r, i) {
      var w = 1 + i / respuestas.length;
      num += (r.ok ? 1 : 0) * w;
      den += w;
    });
    return num / den;
  }

  function racha() {
    var n = 0;
    var d = hoy();
    if (!estado.dias[d]) d = sumarDias(d, -1); // la racha sigue viva si aún no se practica hoy
    while (estado.dias[d]) { n++; d = sumarDias(d, -1); }
    return n;
  }

  function agregarError(e) {
    estado.errores.push(Object.assign({ ts: Date.now(), superado: false }, e));
    guardar();
  }

  function exportar() { return JSON.stringify(estado, null, 2); }
  function importar(txt) {
    var data = JSON.parse(txt);
    if (!data || typeof data !== 'object' || !data.items) throw new Error('Archivo no válido');
    estado = Object.assign(estadoInicial(), data);
    guardar();
  }
  function reiniciar() { estado = estadoInicial(); guardar(); }

  window.Store = {
    cargar: cargar, guardar: guardar, get estado() { return estado; },
    hoy: hoy, sumarDias: sumarDias, itemEstado: itemEstado, registrar: registrar, vencidos: vencidos,
    dominioSubeje: dominioSubeje, racha: racha, agregarError: agregarError,
    exportar: exportar, importar: importar, reiniciar: reiniciar, INTERVALOS: INTERVALOS
  };
})();
