// 🤖 Propuestas de progresión: qué cambiar la semana que viene en cada
// ejercicio, a partir de lo que el cliente apuntó en Harbiz.
//
// Por qué existe: lo que más tiempo le cuesta al equipo es revisar cada
// sesión y decidir, ejercicio a ejercicio, si se progresa, se mantiene o se
// regresa. Las reglas son las de Raúl (acordadas el 2026-11-07, probadas con
// datos reales de 4 clientes) y viven TODAS aquí, con los números arriba en
// REGLAS, para poder pulirlas cambiando una línea.
//
// Reparto de trabajo, a propósito:
// - El ROBOT de Harbiz solo lee y traduce: copia reps, kilos y objetivo de
//   cada ejercicio y, como lee el comentario entero, le pone una
//   `valoracion` ('sin' | 'molestia' | 'dolor' | 'nota') y una `clase`
//   ('fuerza' | 'movilidad'). Llega en `detalle.registro` de sesiones_harbiz.
// - El PANEL decide con estas reglas. Así el robot no se inventa nada,
//   decide siempre igual y la regla se ve y se cambia en el código.
// - El FISIO responde (aplicada / descartada con motivo) y, de momento,
//   pasa él el cambio a Harbiz. Las respuestas van a propuestas_progresion
//   (migración 70) y son la base para pulir las reglas.
//
// El dolor NO se cuantifica (decisión de Raúl: "a veces mejor no
// cuantificar"): el robot interpreta el texto y aquí solo se usa la
// categoría. El RPE tampoco se usa: los clientes no lo saben manejar.

import { semanaYDiaDeFecha, clienteDeHarbiz } from './sesionesHarbiz'

export const REGLAS = {
  // Subida de carga cuando toca progresar: entre el 10 y el 15 %, y se
  // propone como rango ("16–17 kg"), que es como lo pauta Raúl.
  SUBIDA_MIN: 0.10,
  SUBIDA_MAX: 0.15,
  // Por debajo de este peso se redondea de medio en medio kilo (mancuernas
  // pequeñas: 7,5 → 8–8,5); por encima, a kilos enteros (15 → 16–17).
  KG_PASO_FINO: 10,
  // "Cerca del tope": a cuántas reps del tope del rango, y cuántas semanas
  // seguidas así cuentan como progresar aunque no llegue del todo.
  MARGEN_CERCA: 1,
  SEMANAS_CERCA: 2,
  // Movilidad: no tiene propuestas de carga. Solo avisa si hay molestia o
  // dolor, y de que toca cambiarla cuando lleva estas semanas igual.
  MOVILIDAD_SEMANAS_PRONTO: 3,
  MOVILIDAD_SEMANAS_CAMBIAR: 4,
  // Opción "subir el rango" (Raúl, 2026-11-10): el rango nuevo empieza en
  // el tope del anterior y sube esto (8-12 → 12-15, 6-8 → 8-11).
  RANGO_SUBE: 3,
  // Opción "subir peso y bajar el rango" (Raúl, 2026-11-10): lo contrario,
  // el rango nuevo termina en el inicio del anterior y baja esto (8-12 →
  // 5-8, 12-15 → 9-12). El peso sube lo mismo que en "subir peso" (10–15 %).
  // No se ofrece si el rango nuevo empezaría por debajo de REPS_MIN (son
  // sobre todo hombros en readaptación); si hace falta, a mano.
  RANGO_BAJA: 3,
  REPS_MIN: 5,
  // Opción "más cerca del fallo": el RIR (el número entre paréntesis del
  // objetivo, "8-12 (3)") baja de uno en uno y nunca por debajo de esto.
  // Si el objetivo no trae RIR, la opción no sale.
  RIR_MIN: 1,
}

// Tipos de propuesta, en el orden en que se enseñan (lo urgente primero).
export const TIPOS = {
  dolor: { emoji: '🔴', titulo: 'Al fisio: dolor', ayuda: 'El robot lee dolor en el comentario. No se propone carga: decide el fisio.' },
  molestia: { emoji: '🟡', titulo: 'Misma carga: molestia', ayuda: 'Cualquier molestia → misma carga, y preguntar si sigue.' },
  subir: { emoji: '🟢', titulo: 'Subir carga', ayuda: 'Llega al tope del rango (o lleva 2 semanas cerca) y sin molestias.' },
  propioPeso: { emoji: '🟢', titulo: 'Propio peso: progresar', ayuda: 'Llega al tope sin carga: subir reps, añadir peso, pasar a un ejercicio con peso o uno más difícil (criterio del fisio).' },
  reps: { emoji: '🔵', titulo: 'Mantener carga: más reps', ayuda: 'Va dentro del rango (o acaba de subir de peso) y aún no llega al tope: se mantiene el peso y se buscan más reps (doble progresión). Al llegar al tope, sale subir.' },
  igual: { emoji: '⚪', titulo: '2 semanas igual', ayuda: 'Mismas reps y misma carga dos semanas: hablar con la persona. Siempre tiene que haber progresión.' },
  revisar: { emoji: '🔍', titulo: 'Revisar', ayuda: 'Ninguna regla pide cambiar nada (va dentro del rango o faltan datos): el fisio confirma que sigue igual o elige un cambio.' },
  movilidad: { emoji: '🔁', titulo: 'Cambiar la movilidad', ayuda: 'La movilidad lleva semanas igual.' },
  nota: { emoji: '📝', titulo: 'Notas del cliente', ayuda: 'Sustituciones, máquina distinta, peso que no había… Ese día el dato no es comparable.' },
}
export const ORDEN_TIPOS = ['dolor', 'molestia', 'subir', 'propioPeso', 'reps', 'igual', 'movilidad', 'revisar', 'nota']

// 🧭 OPCIONES (2026-11-10). Cada propuesta de un ejercicio trae varias
// formas de progresar y el fisio elige la que le cuadra a ESE ejercicio (no
// es lo mismo un press que un ejercicio de control): "esto depende mucho
// del ejercicio", y eso no lo sabe la regla. La primera de la lista es la
// que se recomienda; de momento, subir peso siempre que se pueda. Se guarda
// cuál se eligió (`opcion` en propuestas_progresion, migración 73) para ver
// más adelante qué elige el equipo y ordenarlas con datos.
// Cada opción dice qué cambia en Harbiz: `objetivo` (la casilla de reps,
// con el RIR entre paréntesis), `series` y la `nota` para el cliente. El
// peso no tiene casilla en Harbiz, por eso los kilos van en la nota.
// `manual`: no se escribe nada en Harbiz (lo hace o lo habla el fisio).
export const OPCIONES = {
  // Solo en las de 🔍 Revisar (2026-11-12): confirmar que ese ejercicio
  // sigue como está. No escribe nada en Harbiz, pero deja constancia de que
  // alguien lo ha mirado (antes, sin propuesta, no se sabía).
  seguir: { emoji: '✔️', titulo: 'Seguir igual (no cambio nada)', manual: true },
  peso: { emoji: '🏋️', titulo: 'Subir peso, mismo rango' },
  pesoRango: { emoji: '⬇️', titulo: 'Subir peso y bajar el rango' },
  reps: { emoji: '🔁', titulo: 'Mismo peso, buscar más repeticiones' },
  carga: { emoji: '🟡', titulo: 'Misma carga' },
  rango: { emoji: '📈', titulo: 'Mismo peso, subir el rango' },
  rir: { emoji: '🎯', titulo: 'Más cerca del fallo (baja el RIR)' },
  serie: { emoji: '➕', titulo: 'Añadir una serie' },
  libre: { emoji: '✍️', titulo: 'Mismo ejercicio, con una indicación mía' },
  // Solo en 🟢 Propio peso (Raúl, 2026-11-17): si ya llega a las reps sin
  // carga, empezar a meterle peso en el mismo ejercicio o pasar a uno con peso.
  anadirPeso: { emoji: '🏋️', titulo: 'Añadir peso (mismo ejercicio)' },
  ejercicioPeso: { emoji: '🔀', titulo: 'Pasar a un ejercicio con peso (lo cambio yo en Harbiz)', manual: true },
  cambio: { emoji: '🔄', titulo: 'Cambio de ejercicio (lo cambio yo en Harbiz)', manual: true },
  hablar: { emoji: '🗣️', titulo: 'Lo hablo con la persona', manual: true },
}

// 📲 Escribir en Harbiz lo aceptado (prueba desde el 2026-11-08). Cuando el
// fisio elige una opción y da ✅, lo que cambia esa opción (nota, objetivo,
// series) se escribe en ese ejercicio en las sesiones de la semana
// siguiente (rutina en la nube "Panel → Harbiz", migraciones 71-73). Las
// propuestas sin opciones (movilidad, comentario general de la sesión) no
// van: no son de un ejercicio concreto.
// De momento solo con los clientes de estos trabajadores: para comprobar
// que funciona antes de abrirlo al equipo, se amplía añadiendo nombres
// (tal cual salen como trabajador asignado en la ficha del cliente).
// 2026-11-30: abierto también a Borja y Pedro.
export const HARBIZ_PRUEBA_TRABAJADORES = ['Raúl Morales', 'Borja Angoso', 'Pedro Álamo']

// 🔃 Ejercicios ASISTIDOS (dominada asistida, fondos asistidos…; Raúl,
// 2026-11-10): el peso que apunta el cliente es la AYUDA de la máquina o la
// goma, así que progresar es BAJARLO. Todas las reglas que hablan de "subir
// peso" se dan la vuelta (también la doble progresión: lo que cuenta es que
// haya bajado la asistencia) y las notas hablan de "asistencia". Se detecta
// por el nombre del ejercicio en Harbiz.
const PATRON_ASISTIDO = /asistid|asistencia/i
export const esAsistido = (nombre) => PATRON_ASISTIDO.test(String(nombre || ''))

// Si el robot no trajo `clase` (sesiones viejas), se deduce del nombre. Es
// solo un respaldo: en cuanto un ejercicio lleva carga, es de fuerza.
const PATRON_MOVILIDAD = /estiramiento|movilidad|moviliza|gato|camello|rotaci[oó]n|respira|asistid|isom[eé]tric|anteversi|retroversi|90.?90|expansi[oó]n|estabilidad|^test /i
// Fuerza o movilidad de un ejercicio del historial (la misma regla que usan
// las propuestas): con carga es fuerza; si no, lo que dijo el robot o el nombre.
export function claseEjercicio(nombre, apariciones = []) {
  if (apariciones.some((a) => a.kgMax > 0)) return 'fuerza'
  const ultima = apariciones[apariciones.length - 1]
  return ultima?.clase || (PATRON_MOVILIDAD.test(String(nombre || '')) ? 'movilidad' : 'fuerza')
}

const num = (v) => {
  const n = Number(String(v ?? '').replace(',', '.'))
  return Number.isFinite(n) ? n : 0
}

// "8-12 (3)" → { lo: 8, hi: 12 }; "10reps" → { lo: 10, hi: 10 }. Los
// segundos ('30"', '20seg') y los ciclos de respiración no son un rango de
// reps: null.
export function rangoDeObjetivo(objetivo) {
  const t = String(objetivo || '').trim()
  if (!t || /["”]|seg|ciclo|min/i.test(t)) return null
  let m = t.match(/^(\d+)\s*-\s*(\d+)/)
  if (m) return { lo: Number(m[1]), hi: Number(m[2]) }
  // Reps fijas ("10", "10reps"): hacer 10 de 10 es CUMPLIR, no llegar al
  // tope de un rango. Se marca `fijo` para que solo cuente superarlas.
  m = t.match(/^(\d+)\s*(?:reps?)?$/i)
  if (m) return { lo: Number(m[1]), hi: Number(m[1]), fijo: true }
  return null
}

const fmtKg = (kg) => String(kg).replace('.', ',')

// "8-12 (3)" → "12-15 (3)"; "10reps" → "10-13". Conserva lo que va detrás
// del rango (el RIR). null si el objetivo no es de reps.
export function objetivoSubeRango(objetivo) {
  const t = String(objetivo || '').trim()
  const r = rangoDeObjetivo(t)
  if (!r) return null
  const m = t.match(/^\d+\s*(?:-\s*\d+)?\s*(?:reps?)?/i)
  const resto = t.slice(m[0].length).trim()
  return `${r.hi}-${r.hi + REGLAS.RANGO_SUBE}${resto ? ` ${resto}` : ''}`
}

// "8-12 (3)" → "5-8 (3)"; "10" → "7-10". null si el rango nuevo
// empezaría por debajo de REGLAS.REPS_MIN o el objetivo no es de reps.
export function objetivoBajaRango(objetivo) {
  const t = String(objetivo || '').trim()
  const r = rangoDeObjetivo(t)
  if (!r) return null
  const lo = r.lo - REGLAS.RANGO_BAJA
  if (lo < REGLAS.REPS_MIN) return null
  const m = t.match(/^\d+\s*(?:-\s*\d+)?\s*(?:reps?)?/i)
  const resto = t.slice(m[0].length).trim()
  return `${lo}-${r.lo}${resto ? ` ${resto}` : ''}`
}

// "8-12 (3)" → { objetivo: "8-12 (2)", rir: 2 }. null si no trae RIR o ya
// está en el mínimo.
export function objetivoBajaRir(objetivo) {
  const t = String(objetivo || '').trim()
  if (!rangoDeObjetivo(t)) return null
  const m = t.match(/\((\d+)\)/)
  if (!m) return null
  const rir = Number(m[1]) - 1
  if (rir < REGLAS.RIR_MIN) return null
  return { objetivo: t.replace(m[0], `(${rir})`), rir }
}

// Las opciones de un ejercicio, en el orden de `claves`. Las que no se
// pueden calcular (subir peso sin carga, RIR sin paréntesis…) no salen.
// `notas` trae las frases ya hechas de las opciones que vienen de la regla
// de siempre (reps, carga) y el peso nuevo.
function construirOpciones(claves, u, notas = {}) {
  const kg = u.kgMax
  const asistido = Boolean(notas.asistido)
  const mantener = kg > 0 ? `Mantén ${asistido ? 'la asistencia' : 'el peso'} (${fmtKg(kg)} kg)` : ''
  const nuevoPeso = notas.peso || cargaNueva(kg, asistido).texto
  const subePeso = asistido ? `Baja la asistencia a ${nuevoPeso}.` : `Sube a ${nuevoPeso}.`
  const con = (txt) => (mantener ? `${mantener} y ${txt}.` : `${txt.charAt(0).toUpperCase()}${txt.slice(1)}.`)
  const objetivoActual = u.objetivo || ''
  const seriesActual = u.series.length ? String(u.series.length) : ''
  const out = []
  claves.forEach((clave) => {
    const o = { clave, ...OPCIONES[clave], nota: '', objetivo: null, series: null, objetivoActual, seriesActual }
    if (clave === 'peso') {
      if (!(kg > 0)) return
      o.nota = subePeso
      if (asistido) o.titulo = 'Bajar asistencia, mismo rango'
    } else if (clave === 'pesoRango') {
      const obj = objetivoBajaRango(objetivoActual)
      if (!(kg > 0) || !obj) return
      o.objetivo = obj
      o.nota = subePeso
      if (asistido) o.titulo = 'Bajar asistencia y bajar el rango'
    } else if (clave === 'reps' || clave === 'carga') {
      if (!notas[clave]) return
      o.nota = notas[clave]
      if (asistido && clave === 'reps') o.titulo = 'Misma asistencia, buscar más repeticiones'
    } else if (clave === 'rango') {
      const obj = objetivoSubeRango(objetivoActual)
      if (!obj) return
      o.objetivo = obj
      o.nota = mantener ? `${mantener}.` : 'Mismo ejercicio, con más repeticiones.'
      if (asistido) o.titulo = 'Misma asistencia, subir el rango'
    } else if (clave === 'rir') {
      const x = objetivoBajaRir(objetivoActual)
      if (!x) return
      o.objetivo = x.objetivo
      o.nota = con(`quédate a ${x.rir} repetici${x.rir === 1 ? 'ón' : 'ones'} del fallo`)
    } else if (clave === 'serie') {
      if (!seriesActual) return
      o.series = String(u.series.length + 1)
      o.nota = con('añade una serie')
    } else if (clave === 'anadirPeso') {
      // Sin kilos de referencia: la nota pide que elija un peso con el que
      // llegue justo al rango y lo apunte. Objetivo editable por si se baja.
      if (kg > 0) return
      const r = rangoDeObjetivo(objetivoActual)
      const reps = r ? (r.lo === r.hi ? `${r.hi}` : `${r.lo}-${r.hi}`) : ''
      o.objetivo = objetivoActual || null
      o.nota = `Añade peso: coge uno con el que ${reps ? `hagas ${reps} repeticiones` : 'llegues a las repeticiones'} y que las últimas cuesten. Apunta los kg que uses.`
    } else if (clave === 'libre') {
      // Lo escribe el fisio: más lento, más rango de movimiento… El
      // objetivo sale relleno con el de ahora por si también lo quiere tocar.
      o.libre = true
      o.objetivo = objetivoActual || null
    }
    out.push(o)
  })
  return out
}

// Rango de la carga nueva: +10 % redondeado hacia abajo y +15 % redondeado
// al paso más cercano, siempre por encima de la carga actual.
export function rangoCargaNueva(kg) {
  const paso = kg < REGLAS.KG_PASO_FINO ? 0.5 : 1
  let lo = Math.floor((kg * (1 + REGLAS.SUBIDA_MIN)) / paso) * paso
  let hi = Math.round((kg * (1 + REGLAS.SUBIDA_MAX)) / paso) * paso
  if (lo <= kg) lo = kg + paso
  if (hi < lo) hi = lo
  return { lo, hi, texto: lo === hi ? `${fmtKg(lo)} kg` : `${fmtKg(lo)}–${fmtKg(hi)} kg` }
}

// 🔃 Asistidos: la asistencia BAJA lo mismo que sube el peso normal (10–15
// %), con el mismo redondeo, siempre por debajo de la actual. Se enseña de
// menos a más ("13–14 kg"). Si se quedaría en 0, es "sin asistencia".
export function rangoAsistenciaNueva(kg) {
  const paso = kg < REGLAS.KG_PASO_FINO ? 0.5 : 1
  let hi = Math.ceil((kg * (1 - REGLAS.SUBIDA_MIN)) / paso) * paso
  let lo = Math.round((kg * (1 - REGLAS.SUBIDA_MAX)) / paso) * paso
  if (hi >= kg) hi = kg - paso
  if (lo > hi) lo = hi
  if (hi <= 0) return { lo: 0, hi: 0, texto: '0 kg (sin asistencia)' }
  if (lo <= 0) lo = paso
  return { lo, hi, texto: lo === hi ? `${fmtKg(lo)} kg` : `${fmtKg(lo)}–${fmtKg(hi)} kg` }
}

const cargaNueva = (kg, asistido) => (asistido ? rangoAsistenciaNueva(kg) : rangoCargaNueva(kg))

// Semana anterior a una dada, con la misma clave que la rejilla. Ojo: según
// la zona horaria esa clave puede caer en domingo (ver formatRangoSemana), y
// restar 7 días a un domingo da el domingo de la semana de ANTES de la
// anterior. Por eso se va al jueves (mitad de semana, siempre dentro) y se
// resta desde ahí.
function semanaMenos(semanaISO, n = 1) {
  const d = new Date(`${semanaISO}T12:00:00`)
  d.setDate(d.getDate() + 3 - 7 * n)
  return semanaYDiaDeFecha(d.toISOString().slice(0, 10)).semana
}

// Lo que apuntó el cliente en cada ejercicio, ejercicio por ejercicio y con
// su semana. Solo sesiones de Harbiz con `detalle.registro` (el robot lo
// manda desde el 2026-11-07; las anteriores no lo tienen y no cuentan).
export function historialEjercicios(sesionesDelCliente) {
  const porEjercicio = new Map()
  ;(sesionesDelCliente || []).forEach((s) => {
    if (s.descartada) return
    const registro = s.detalle?.registro
    if (!Array.isArray(registro)) return
    const { semana } = semanaYDiaDeFecha(s.fecha)
    registro.forEach((e) => {
      const nombre = String(e?.nombre || '').trim()
      if (!nombre) return
      const series = (Array.isArray(e.series) ? e.series : []).map((x) => ({ reps: num(x?.reps), kg: num(x?.kg) }))
      const clave = nombre.toLowerCase()
      if (!porEjercicio.has(clave)) porEjercicio.set(clave, { nombre, apariciones: [] })
      porEjercicio.get(clave).apariciones.push({
        sesionId: s.id,
        semana,
        fecha: s.fecha,
        hechaEn: s.hechaEn || '',
        rango: rangoDeObjetivo(e.objetivo),
        objetivo: String(e.objetivo || '').trim(),
        series,
        kgMax: Math.max(0, ...series.map((x) => x.kg)),
        comentario: String(e.comentario || '').trim(),
        valoracion: ['sin', 'molestia', 'dolor', 'nota'].includes(e.valoracion) ? e.valoracion : null,
        clase: e.clase === 'fuerza' || e.clase === 'movilidad' ? e.clase : null,
        // Va dentro de una superserie en Harbiz (el robot lo marca desde el
        // 2026-11-15). El conector de Harbiz no deja escribir dentro de una
        // superserie, así que lo aceptado de este ejercicio va a mano.
        superserie: e.superserie === true,
      })
    })
  })
  porEjercicio.forEach((v) => v.apariciones.sort((a, b) => (a.fecha + a.hechaEn).localeCompare(b.fecha + b.hechaEn)))
  return porEjercicio
}

const repsValidas = (ap) => ap.series.map((x) => x.reps).filter((r) => r > 0)

// "10/10/9 × 12 kg" (o "de asistencia"): lo hecho en una aparición.
const hecho_ = (u, reps, asistido) => `${reps.join('/')}${u.kgMax > 0 ? ` × ${fmtKg(u.kgMax)} kg${asistido ? ' de asistencia' : ''}` : ''}`

// Semanas seguidas (contando la actual hacia atrás) en las que aparece.
function semanasSeguidas(apariciones, semana) {
  const semanas = new Set(apariciones.map((a) => a.semana))
  let n = 0
  let s = semana
  while (semanas.has(s)) { n += 1; s = semanaMenos(s) }
  return n
}

// Propuestas de UN cliente para la semana que viene, mirando lo que hizo en
// `semana` (lunes ISO) y la anterior. Devuelve:
//   { nivel: 'rojo' | 'ambar' | 'verde' | 'sin-datos', propuestas: [...] }
// Cada propuesta: { id, tipo, ejercicio, texto, cita, sesionId, opciones }. El id es
// estable (cliente|semana|tipo|ejercicio) para casarla con su respuesta
// guardada. `sesionId` es la sesión de Harbiz de la que sale (la ÚLTIMA de la
// semana con ese ejercicio): es donde se enseña en ⚡ Registro, porque la
// propuesta se hace al revisar cada sesión, no toda junta el viernes. Si el
// ejercicio se repite el jueves, la propuesta "se muda" a la sesión del
// jueves; como el id no lleva la sesión, si ya se respondió el lunes sale
// respondida, y solo vuelve a pendiente si lo del jueves cambia el tipo
// (p. ej. el lunes tocaba subir y el jueves aparece una molestia).
export function propuestasCliente(clienteNombre, sesionesDelCliente, semana) {
  const historial = historialEjercicios(sesionesDelCliente)
  const anterior = semanaMenos(semana)
  const propuestas = []
  const movilidad = { cambiar: [], pronto: [], resto: [] }
  // `clave` solo hace falta cuando el nombre no basta para que el id sea
  // único (dos sesiones el mismo día con comentario general).
  // `opciones` (ver OPCIONES): entre qué elige el fisio. Las notas de cada
  // opción son lo que leería el CLIENTE en Harbiz: en segunda persona y sin
  // la explicación de la regla, que es para el fisio.
  const nueva = (tipo, ejercicio, texto, cita = '', clave = ejercicio, sesionId = null, opciones = null, superserie = false) => propuestas.push({
    id: `${clienteNombre}|${semana}|${tipo}|${clave.toLowerCase()}`,
    tipo, ejercicio, texto, cita, sesionId, opciones, superserie,
  })

  historial.forEach(({ nombre, apariciones }) => {
    const esta = apariciones.filter((a) => a.semana === semana)
    if (esta.length === 0) return
    const u = esta[esta.length - 1]
    // Todas las propuestas de este ejercicio cuelgan de su última sesión.
    const propone = (tipo, texto, cita = '', claves = null, notas = {}) => nueva(tipo, nombre, texto, cita, nombre, u.sesionId, claves ? construirOpciones(claves, u, notas) : null, u.superserie)
    const previa = apariciones.filter((a) => a.semana === anterior)
    const p = previa[previa.length - 1] || null
    const valoraciones = esta.map((a) => a.valoracion)
    // La cita es el último comentario que importa de la semana.
    const conCita = (tipos) => [...esta].reverse().find((a) => tipos.includes(a.valoracion) && a.comentario)?.comentario || ''
    const conCarga = apariciones.some((a) => a.kgMax > 0)
    const asistido = esAsistido(nombre)
    const clase = conCarga ? 'fuerza' : (u.clase || (PATRON_MOVILIDAD.test(nombre) ? 'movilidad' : 'fuerza'))

    if (valoraciones.includes('nota')) propone('nota', '', conCita(['nota']))

    // Dolor: siempre al fisio, sea fuerza o movilidad.
    if (valoraciones.includes('dolor')) {
      propone('dolor', 'Dolor: decide el fisio (cambio de ejercicio, rango o carga).', conCita(['dolor']), ['libre', 'cambio', 'hablar'])
      return
    }

    if (clase === 'movilidad') {
      if (valoraciones.includes('molestia')) {
        propone('molestia', 'Movilidad con molestia: revisar.', conCita(['molestia']), ['libre', 'cambio', 'hablar'])
        return
      }
      const n = semanasSeguidas(apariciones, semana)
      const m = { nombre, semanas: n, ultima: u }
      if (n >= REGLAS.MOVILIDAD_SEMANAS_CAMBIAR) movilidad.cambiar.push(m)
      else if (n >= REGLAS.MOVILIDAD_SEMANAS_PRONTO) movilidad.pronto.push(m)
      else movilidad.resto.push(m)
      return
    }

    // Fuerza con molestia: misma carga, y si ya venía de la semana pasada,
    // toca preguntar.
    if (valoraciones.includes('molestia')) {
      const sigue = previa.some((a) => a.valoracion === 'molestia')
      const carga = u.kgMax > 0 ? ` (${asistido ? 'asistencia ' : ''}${fmtKg(u.kgMax)} kg)` : ''
      propone('molestia',
        sigue ? `Misma carga${carga}. 2ª semana con molestia: preguntar cómo va.` : `Misma carga${carga}. Preguntar si sigue la semana que viene.`,
        conCita(['molestia']), ['carga', 'libre', 'cambio', 'hablar'],
        { asistido, carga: `${u.kgMax > 0 ? `Mantén ${asistido ? 'la asistencia' : 'el peso'} (${fmtKg(u.kgMax)} kg).` : 'Mantén la misma carga.'} Si sigues notando molestia, cuéntanoslo en el comentario.` })
      return
    }

    // 🔍 Revisar (Raúl, 2026-11-12): TODOS los ejercicios llevan propuesta
    // y el fisio decide si cambia algo. Antes, un ejercicio que no cumplía
    // ninguna regla se quedaba sin nada y nadie lo miraba: pasaban semanas
    // sin cambios. Aquí caen los que van dentro del rango y los que no
    // traen datos para aplicar las reglas. "Seguir igual" va la primera.
    const revisar = (texto) => propone('revisar', texto, '',
      ['seguir', 'peso', 'pesoRango', 'rango', 'rir', 'serie', 'libre', 'cambio', 'hablar'], { asistido })

    const reps = repsValidas(u)
    // "Probar" en el objetivo de Harbiz = ejercicio nuevo a prueba. Lo que
    // toca es decidir si se queda y ponerle un objetivo de verdad, así que
    // la primera opción es la indicación propia (con el objetivo editable).
    if (/prob/i.test(u.objetivo)) {
      const hizo = reps.length > 0 ? `hizo ${hecho_(u, reps, asistido)}` : 'sin reps apuntadas'
      propone('revisar', `Era para probar (${hizo}): ¿se queda? Ponle objetivo y carga.`, '',
        ['libre', 'seguir', 'cambio', 'hablar'], { asistido })
      return
    }
    if (!u.rango || reps.length === 0) {
      const falta = !u.rango
        ? (u.objetivo ? `el objetivo «${u.objetivo}» no es de repeticiones` : 'no tiene objetivo en Harbiz')
        : 'no apuntó las repeticiones'
      revisar(`Sin propuesta automática (${falta}). ¿Cambiar algo?`)
      return
    }
    const { hi, fijo } = u.rango
    // Con reps fijas solo progresa si las supera; con rango, al llegar al
    // tope o al estar 2 semanas a MARGEN_CERCA de él.
    const llegaAlTope = fijo ? reps.every((r) => r > hi) : reps.every((r) => r >= hi)
    const cerca = (ap) => ap && ap.rango && !ap.rango.fijo && repsValidas(ap).length > 0 && repsValidas(ap).every((r) => r >= ap.rango.hi - REGLAS.MARGEN_CERCA)
    // SEMANAS_CERCA = 2: esta semana y la anterior.
    const dosSemanasCerca = !fijo && cerca(u) && cerca(p)
    const rango = fijo ? `${hi} reps` : `${u.rango.lo}-${u.rango.hi}`
    const hecho = `${reps.join('/')}${u.kgMax > 0 ? ` × ${fmtKg(u.kgMax)} kg${asistido ? ' de asistencia' : ''}` : ''}`

    if (llegaAlTope || dosSemanasCerca) {
      const motivo = llegaAlTope ? `llega al tope de ${rango}` : `2 semanas cerca del tope de ${rango}`
      if (u.kgMax > 0) {
        const nuevo = cargaNueva(u.kgMax, asistido).texto
        // Ya no se repite el rango en la nota ("(8-12 repeticiones)"): está
        // en su casilla de Harbiz, y si cambia es con la opción "rango".
        propone('subir', `${asistido ? 'Asistencia ' : ''}${fmtKg(u.kgMax)} kg → ${nuevo} (${motivo}: ${hecho})`, '',
          ['peso', 'pesoRango', 'rango', 'rir', 'serie', 'libre', 'cambio'], { peso: nuevo, asistido })
      }
      else propone('propioPeso', `Sin carga, ${motivo} (${hecho}): subir reps, añadir peso o un ejercicio con peso o más difícil.`, '',
        ['rango', 'anadirPeso', 'ejercicioPeso', 'rir', 'serie', 'libre', 'cambio'])
      return
    }

    // Doble progresión (caso de Alicia, 2026-11-07): se le propuso subir,
    // subió de peso y, como es normal, las reps bajan del tope. Lo que toca
    // es mantener el peso nuevo y buscar reps hasta el tope; al llegar, ya
    // saldrá "subir" otra vez. Se compara con la aparición anterior que
    // tenga carga, sea de la semana pasada o de antes en esta misma semana
    // (si el lunes hizo 15 y el jueves 16, la subida es del jueves).
    const antes = [...apariciones].filter((a) => (a.fecha + a.hechaEn) < (u.fecha + u.hechaEn) && a.kgMax > 0).pop()
    // En un asistido, lo que cuenta es que haya BAJADO la asistencia.
    const acabaDeSubir = antes && (asistido ? u.kgMax < antes.kgMax : u.kgMax > antes.kgMax)

    const igual = p && JSON.stringify(p.series) === JSON.stringify(u.series)
    // Siempre tiene que haber progresión: aquí salen todas las formas de
    // progresar, y "hablarlo" como una más.
    if (!acabaDeSubir && igual) {
      propone('igual', `${hecho} dos semanas seguidas: hablar con la persona.`, '',
        ['peso', 'pesoRango', 'rango', 'rir', 'serie', 'libre', 'cambio', 'hablar'], { asistido })
      return
    }

    // Dentro del rango y sin llegar al tope (Raúl, 2026-11-15, caso de
    // Gerai): antes esto salía como 🔍 Revisar con "Seguir igual" primero,
    // y no es verdad que no cambie nada. Si la semana pasada se le subió el
    // peso, en Harbiz se queda la nota de entonces ("Sube a 16–17 kg") y la
    // persona no sabe qué buscar ahora. Lo normal es mantener el peso y
    // sumar repeticiones hasta el tope (doble progresión), así que esa es
    // la recomendada y la nota se reescribe; subir peso va de segunda por
    // si el fisio lo ve claro. Vale tanto si la subida es de esta semana
    // como si ya lleva más semanas con ese peso.
    // La nota NO marca hasta cuántas reps (Raúl, 2026-11-15): solo que haga
    // más que la última semana, y le recuerda cuántas hizo para que tenga
    // la referencia al entrenar (lo lee la semana que viene, en Harbiz). El
    // tope ya está en el objetivo de Harbiz.
    const meta = 'sumar repeticiones respecto a la última semana'
    const queMantiene = asistido ? 'la asistencia' : 'el peso'
    const mantiene = u.kgMax > 0 ? `Mantén ${queMantiene} (${fmtKg(u.kgMax)} kg) e ` : ''
    const notaReps = `${mantiene}intenta hacer más repeticiones que la última semana (hiciste ${reps.join('/')}).`
    const previo = p && repsValidas(p).length > 0
      ? `semana pasada ${repsValidas(p).join('/')}${p.kgMax > 0 ? ` × ${fmtKg(p.kgMax)} kg` : ''}`
      : 'sin semana anterior para comparar'
    const porQue = acabaDeSubir
      ? `${asistido ? 'Bajó la asistencia' : 'Subió'} de ${fmtKg(antes.kgMax)} a ${fmtKg(u.kgMax)} kg (${hecho})`
      : `${hecho} en ${rango} (${previo})`
    propone('reps', `${porQue}: ${u.kgMax > 0 ? `mantener ${fmtKg(u.kgMax)} kg y ` : ''}${meta}.`, '',
      ['reps', 'peso', 'pesoRango', 'rango', 'rir', 'serie', 'libre', 'cambio', 'hablar'],
      { asistido, reps: `${notaReps.charAt(0).toUpperCase()}${notaReps.slice(1)}` })
  })

  // Hay clientes que no comentan por ejercicio sino al final de la sesión
  // ("un poco de molestia en el hombro"). El robot valora también ese
  // comentario (`detalle.valoracion`); si habla de molestia o dolor, sale
  // como una línea más para que no se pierda, aunque no se sepa de qué
  // ejercicio es.
  ;(sesionesDelCliente || []).forEach((s) => {
    if (s.descartada || semanaYDiaDeFecha(s.fecha).semana !== semana) return
    const v = s.detalle?.valoracion
    const texto = String(s.detalle?.comentario || '').trim()
    if ((v !== 'dolor' && v !== 'molestia') || !texto) return
    const dia = new Date(`${s.fecha}T12:00:00`).toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric' })
    nueva(v, `Sesión del ${dia}`, v === 'dolor' ? 'Comentario general con dolor: decide el fisio.' : 'Comentario general con molestia: preguntar a qué ejercicio se refiere.', texto, `sesion ${s.id}`, s.id)
  })

  // La movilidad va agrupada en UNA línea por cliente (petición de Raúl):
  // once líneas de "lleva 4 semanas" no se leen.
  // La línea agrupada cuelga de la última sesión de la semana con movilidad.
  const ultimaSesion = (lista) => [...lista].sort((a, b) => (a.ultima.fecha + a.ultima.hechaEn).localeCompare(b.ultima.fecha + b.ultima.hechaEn)).pop()?.ultima.sesionId || null
  if (movilidad.cambiar.length > 0) {
    const maxSem = Math.max(...movilidad.cambiar.map((m) => m.semanas))
    nueva('movilidad', 'movilidad',
      `La movilidad lleva ${maxSem >= 6 ? '6+' : maxSem} semanas igual: toca cambiarla (${movilidad.cambiar.length} ejercicio${movilidad.cambiar.length === 1 ? '' : 's'}).`,
      movilidad.cambiar.map((m) => m.nombre).join(' · '), 'movilidad', ultimaSesion(movilidad.cambiar))
  } else if (movilidad.pronto.length > 0) {
    nueva('movilidad', 'movilidad',
      `La movilidad lleva ${REGLAS.MOVILIDAD_SEMANAS_PRONTO} semanas: cambiarla la semana que viene (${movilidad.pronto.length} ejercicio${movilidad.pronto.length === 1 ? '' : 's'}).`,
      movilidad.pronto.map((m) => m.nombre).join(' · '), 'movilidad', ultimaSesion(movilidad.pronto))
  }

  // El resto de la movilidad (sin molestia y sin semanas de más), también
  // en UNA línea: el fisio confirma con ✅ que sigue o lo cambia.
  if (movilidad.resto.length > 0) {
    nueva('revisar', 'Movilidad',
      `${movilidad.resto.length} ejercicio${movilidad.resto.length === 1 ? '' : 's'} sin cambios pendientes: ¿seguir igual? (${movilidad.resto.map((m) => m.nombre).join(' · ')})`,
      '', 'movilidad-revisar', ultimaSesion(movilidad.resto))
  }

  propuestas.sort((a, b) => ORDEN_TIPOS.indexOf(a.tipo) - ORDEN_TIPOS.indexOf(b.tipo))
  const hayDatos = [...historial.values()].some((h) => h.apariciones.some((a) => a.semana === semana))
  let nivel = 'sin-datos'
  if (hayDatos) {
    if (propuestas.some((x) => x.tipo === 'dolor')) nivel = 'rojo'
    // 🔍 Revisar no pone al cliente en ámbar: es confirmar, no un aviso.
    else if (propuestas.some((x) => x.tipo !== 'nota' && x.tipo !== 'revisar')) nivel = 'ambar'
    else nivel = 'verde'
  }
  return { nivel, propuestas }
}

// Sesiones de Harbiz de un cliente del panel (mismo emparejamiento que el
// volcado: Harbiz ID o email, nunca por nombre).
export function sesionesHarbizDeCliente(cliente, sesionesHarbiz, clientes) {
  return (sesionesHarbiz || []).filter((s) => clienteDeHarbiz(clientes, s.harbizClienteId, s.harbizEmail)?.Nombre === cliente.Nombre)
}

// 📲 ¿Está ya en Harbiz lo aceptado? (Raúl, 2026-11-15). Aceptar no es el
// final: el cambio tiene que llegar a la sesión de la semana que viene. El
// check se queda abierto hasta entonces:
//   null       → no hay nada que pasar (descartada, opción manual como
//                "lo hablo", o sin nota/objetivo/series)
//   'hecho'    → está en Harbiz: lo escribió la rutina o alguien marcó
//                "☐ Ya está en Harbiz" (harbiz_estado = 'escrita' en los dos
//                casos; el detalle dice quién)
//   'esperando'→ la rutina Panel → Harbiz lo escribirá en la próxima pasada
//   'a_mano'   → la rutina no puede o no le toca (superserie, sin sesión,
//                error, cliente fuera de la prueba): hay que pasarlo a mano
//                y marcarlo
export function estadoEnHarbiz(r) {
  if (!r || r.estado !== 'aplicada') return null
  if (r.opcion && OPCIONES[r.opcion]?.manual) return null
  if (!(r.notaHarbiz || r.objetivoHarbiz || r.seriesHarbiz)) return null
  if (r.harbizEstado === 'escrita') return 'hecho'
  if (r.harbizEstado === 'pendiente') return 'esperando'
  return 'a_mano'
}

// ⚠️ La rutina INTENTÓ escribirla y no pudo (superserie, sin sesión, error).
// Es un 'a_mano' más, pero se avisa en naranja (Raúl, 2026-11-15, caso de
// Rubén Guirado): no es lo mismo "esto va a mano" que "esto ha fallado".
export function falloEnHarbiz(r) {
  return estadoEnHarbiz(r) === 'a_mano' && (r.harbizEstado === 'error' || r.harbizEstado === 'sin_sesion')
}

// 🚨 Lo de Harbiz que falta, como pendientes de 🚨 Pendientes y del
// Dashboard (Raúl, 2026-11-15). Vive aquí y no en seguimientoHelpers para
// no hacer un círculo de imports (progresion → sesionesHarbiz →
// seguimientoHelpers). Devuelve items con la misma forma que
// pendientesDeCliente(), que los mezcla con los suyos (`extra`):
//   - ⚠️ lo que la rutina intentó y no pudo → atrasado (ya ha fallado)
//   - ✍️ lo aceptado para pasar a mano: atrasado si es de una semana ya
//     terminada (sus sesiones ya han empezado), si no, de esta semana
// `semana` es la de las sesiones de las que salió la propuesta.
export function pendientesHarbizDeCliente(clienteNombre, respuestas, semanaActual) {
  const porSemana = new Map()
  ;(respuestas || []).forEach((r) => {
    if (r.clienteNombre !== clienteNombre || estadoEnHarbiz(r) !== 'a_mano') return
    const x = porSemana.get(r.semana) || { fallos: 0, aMano: 0 }
    if (falloEnHarbiz(r)) x.fallos += 1
    else x.aMano += 1
    porSemana.set(r.semana, x)
  })
  const items = []
  const plural = (n) => (n === 1 ? 'cambio' : 'cambios')
  porSemana.forEach(({ fallos, aMano }, semana) => {
    if (fallos > 0) {
      items.push({ tipo: 'harbiz', nivel: 'atrasado', semana, cantidad: fallos, texto: `⚠️ ${fallos} ${plural(fallos)} que la rutina no pudo pasar a Harbiz: pásalos a mano` })
    }
    if (aMano > 0) {
      items.push({ tipo: 'harbiz', nivel: semana < semanaActual ? 'atrasado' : 'semana', semana, cantidad: aMano, texto: `✍️ ${aMano} ${plural(aMano)} aceptado${aMano === 1 ? '' : 's'} por pasar a Harbiz a mano` })
    }
  })
  return items
}

// 🔗 ¿Va este ejercicio dentro de una superserie en Harbiz? (Raúl,
// 2026-11-15, caso de Rubén Guirado: mientras Harbiz no deje escribir ahí,
// que se avise ANTES de aceptar y no se mande a la rutina, que fallaría).
// Dos fuentes: la marca del robot (`superserie`, desde el 2026-11-15) y,
// para lo de antes, que ya fallara alguna vez por eso con ese cliente y
// ese ejercicio (el detalle de la rutina dice "superserie").
export function enSuperserie(clienteNombre, propuesta, respuestas) {
  if (!propuesta) return false
  if (propuesta.superserie) return true
  const ej = String(propuesta.ejercicio || '').trim().toLowerCase()
  return (respuestas || []).some((r) => r.clienteNombre === clienteNombre
    && String(r.ejercicio || '').trim().toLowerCase() === ej
    && r.harbizEstado === 'error' && /superserie/i.test(r.harbizDetalle || ''))
}

// Una propuesta está "pendiente" si nadie le ha respondido todavía. Las
// notas del cliente son informativas: no se responden.
export function esRespondible(propuesta) {
  return propuesta.tipo !== 'nota'
}
