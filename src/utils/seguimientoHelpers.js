// Utilidades compartidas para el seguimiento semanal de clientes,
// usadas tanto desde Clientes.jsx (ficha del cliente) como desde
// Equipo.jsx (resumen por profesional).

import { parseFechaFlexible } from './fechasEsp'
import {
  problemasDeCliente,
  problemasDeSemana,
  problemasSinAccionDeSemana,
  entradasHistorialProblemas,
  diasSinAccion,
  DIAS_SIN_ACCION_AVISO,
} from './problemasCliente'

export const BLOQUES_SESION = ['DIA', 'A/1', 'B/2', 'C/3', 'D/4', 'E/5', 'F/6', 'Cardio', 'Entrenamiento', 'Evaluación', 'Semanal', 'Mensual', 'Otra']

export const DIAS_SEMANA = [
  { id: 'lunes', label: 'Lunes' },
  { id: 'martes', label: 'Martes' },
  { id: 'miercoles', label: 'Miércoles' },
  { id: 'jueves', label: 'Jueves' },
  { id: 'viernes', label: 'Viernes' },
  { id: 'sabado', label: 'Sábado' },
  { id: 'domingo', label: 'Domingo' },
]

export function mondayOf(date) {
  const d = new Date(date)
  const day = d.getDay()
  const diff = day === 0 ? -6 : 1 - day
  d.setDate(d.getDate() + diff)
  d.setHours(0, 0, 0, 0)
  return d
}

export function toISO(date) {
  return date.toISOString().slice(0, 10)
}

export function semanaActualISO() {
  return toISO(mondayOf(new Date()))
}

// Lunes de la semana anterior a un lunes ISO dado (para avisar de semanas
// que quedaron sin cerrar cuando ya se ha pasado a la semana nueva).
export function semanaAnteriorISO(mondayISO) {
  const d = new Date(`${mondayISO}T00:00:00`)
  d.setDate(d.getDate() - 7)
  return toISO(d)
}

// Texto "3 ago – 9 ago" de una semana, a partir de su clave.
//
// OJO con la clave: se genera con toISO() (toISOString), que pasa la hora a
// UTC. Desde España, que va por delante de UTC, las 00:00 del lunes son las
// 22:00 del domingo en UTC, así que la clave que se guarda cae en DOMINGO,
// un día antes del lunes real. No es un problema de datos —todo el panel usa
// la misma función para leer y para escribir, así que todos hablan de la
// misma semana—, pero el texto sí tiene que enseñar la semana de verdad:
// de lunes a domingo. Por eso, si la clave cae en domingo, se empieza a
// contar desde el día siguiente. Cambiar la clave en sí obligaría a migrar
// todo el histórico ya guardado (seguimientos, contactos, revisiones), y no
// aporta nada mientras solo se consulte desde aquí.
export function formatRangoSemana(mondayISO) {
  const inicio = new Date(`${mondayISO}T00:00:00`)
  if (inicio.getDay() === 0) inicio.setDate(inicio.getDate() + 1)
  const fin = new Date(inicio)
  fin.setDate(fin.getDate() + 6)
  const fmt = (d) => `${d.getDate()} ${d.toLocaleString('es-ES', { month: 'short' })}`
  return `${fmt(inicio)} – ${fmt(fin)}`
}

export function diaVacio() {
  return { tareas: [] }
}

export function semanaVacia() {
  const dias = {}
  DIAS_SEMANA.forEach((d) => { dias[d.id] = diaVacio() })
  return dias
}

// Progreso de una semana concreta (registro puede ser undefined si no existe aún).
export function progresoSemana(registro) {
  if (!registro) return { total: 0, revisadas: 0, porcentaje: null }
  let total = 0
  let revisadas = 0
  DIAS_SEMANA.forEach((d) => {
    const tareas = registro.dias?.[d.id]?.tareas || []
    total += tareas.length
    revisadas += tareas.filter((t) => t.revisado).length
  })
  return { total, revisadas, porcentaje: total > 0 ? Math.round((revisadas / total) * 100) : null }
}

// Resumen del "check final" semanal, POR CLIENTE (a petición de Raúl): de
// una lista de clientes ya filtrada (los propios de un técnico, o todos
// para el admin), cuenta cuántos tienen marcado a mano el check de
// "semana revisada" (revisiones_semanales_cliente) para una semana
// concreta. El check es manual — lo marca el técnico/admin desde el modal
// de Seguimiento de cada cliente cuando ya está todo revisado, hechos los
// cambios oportunos, y preparada la semana siguiente. No se calcula solo a
// partir de las tareas: sirve justo para llevar la cuenta de cuántos
// clientes le faltan por repasar y cerrar antes de terminar la semana.
export function resumenRevisionesSemana(clientes, revisiones, semanaISO) {
  const total = clientes.length
  const revisados = clientes.filter((c) =>
    revisiones.some((r) => r.clienteNombre === c.Nombre && r.semana === semanaISO && r.revisado)
  ).length
  return { total, revisados }
}

// Los 3 puntos de contacto semanal con el cliente por parte del técnico.
// "hint" es lo que se le debe preguntar/decir al cliente en ese mensaje.
export const PUNTOS_CONTACTO = [
  {
    id: 'inicio',
    label: 'Inicio de semana',
    dia: 'Lunes',
    hint: 'Preguntarle qué tal ha ido el fin de semana y cómo empezamos la semana.',
  },
  {
    id: 'mitad',
    label: 'Mitad de semana',
    dia: 'Miércoles o jueves',
    hint: 'Preguntarle cómo va la semana.',
  },
  {
    id: 'fin',
    label: 'Fin de semana',
    dia: 'Viernes o sábado',
    hint: 'Preguntarle qué tal ha ido la semana en general, si hay algo que revisar de cara al fin de semana o la semana que viene, y desearle buen fin de semana.',
  },
]

export function contactoVacio() {
  return {
    inicio: { hecho: false, fecha: null, comentario: '' },
    mitad: { hecho: false, fecha: null, comentario: '' },
    fin: { hecho: false, fecha: null, comentario: '' },
  }
}

// Progreso de contacto semanal (0-3) para un registro concreto (puede ser undefined).
export function progresoContacto(registro) {
  if (!registro) return { total: 3, hechos: 0, porcentaje: 0 }
  const hechos = PUNTOS_CONTACTO.filter((p) => registro[p.id]?.hecho).length
  return { total: 3, hechos, porcentaje: Math.round((hechos / 3) * 100) }
}

// ————————————————————————————————————————————————————————————————
// Panel "Pendientes" (pestaña de admin en Seguimiento y Valoración)
// ————————————————————————————————————————————————————————————————
// Reúne en una sola lista TODO lo que queda por hacer de cada cliente
// (sesiones sin marcar, cambios sin hacer, semanas sin cerrar y contacto
// semanal incompleto), para verlo de un vistazo sin entrar cliente por
// cliente. A petición de Raúl: control de admin, no una herramienta más.
//
// Cada pendiente lleva un nivel, y la diferencia importa:
//   - 'atrasado': viene de semanas que YA han terminado. Es lo que de verdad
//     se ha escapado y hay que recuperar → es lo que cuenta el badge rojo.
//   - 'semana': es de la semana en curso; todavía hay tiempo de hacerlo, así
//     que informa pero no alarma.
// La semana EN CURSO no genera aviso de "sin cerrar": es lo normal hasta el
// domingo y ya se ve en el banner de la rejilla y en el ⏳ de cada cliente.
export const SEMANAS_PENDIENTES_ATRAS = 6

// Claves de las N semanas anteriores a una dada, de la más antigua a la más
// reciente. La fecha se formatea en horario LOCAL a propósito: toISO()
// (toISOString) desplazaría un día más y saldrían claves de semana que no
// cuadran con las que ya hay guardadas en la base de datos.
export function semanasPreviasISO(semanaISO, n = SEMANAS_PENDIENTES_ATRAS) {
  const dosDigitos = (x) => String(x).padStart(2, '0')
  const semanas = []
  for (let i = n; i >= 1; i -= 1) {
    const d = new Date(`${semanaISO}T00:00:00`)
    d.setDate(d.getDate() - 7 * i)
    semanas.push(`${d.getFullYear()}-${dosDigitos(d.getMonth() + 1)}-${dosDigitos(d.getDate())}`)
  }
  return semanas
}

// Todo lo pendiente de UN cliente. Devuelve { cliente, items, atrasado }.
// Cada item es { tipo, nivel, semana, cantidad, texto }, y el tipo es lo que
// decide a dónde te lleva al pulsarlo en el panel.
export function pendientesDeCliente(cliente, { seguimientos = [], revisionesSemanales = [], contactos = [], problemas = [], semanaActual, semanasAtras = SEMANAS_PENDIENTES_ATRAS, extra = [] }) {
  const nombre = cliente.Nombre
  const items = []

  // A un cliente que acaba de empezar no se le reclama nada de antes de su
  // alta: si no, todo cliente nuevo aparecería con semanas "sin cerrar" que
  // nunca llegaron a existir. Sin fecha de inicio no se filtra nada.
  const inicio = parseFechaFlexible(cliente['Fecha inicio'])
  const yaEraCliente = (semana) => !inicio || inicio <= semana

  const segDe = (semana) => seguimientos.find((s) => s.clienteNombre === nombre && s.semana === semana)
  const contactoDe = (semana) => contactos.find((c) => c.clienteNombre === nombre && c.semana === semana)
  const cerrada = (semana) => revisionesSemanales.some((r) => r.clienteNombre === nombre && r.semana === semana && r.revisado)
  const plural = (n, singular, pluralTxt) => `${n} ${n === 1 ? singular : pluralTxt}`

  // 1) Semanas ya terminadas que quedaron abiertas (lo grave).
  const previas = semanasPreviasISO(semanaActual, semanasAtras)
  for (const semana of previas) {
    if (!yaEraCliente(semana)) continue
    const seg = segDe(semana)
    const progreso = progresoSemana(seg)
    const cambios = seg?.cambiosPendientes || []
    // Solo se reclama una semana pasada si tuvo algo de actividad: una semana
    // completamente vacía suele ser una semana en la que ese cliente no
    // entrenaba (vacaciones, parón...), no un olvido del entrenador.
    const tuvoActividad = progreso.total > 0 || cambios.length > 0
    if (!tuvoActividad || cerrada(semana)) continue

    const rango = formatRangoSemana(semana)
    items.push({ tipo: 'semana', nivel: 'atrasado', semana, cantidad: 1, texto: `Semana del ${rango} sin cerrar` })

    const sinMarcar = progreso.total - progreso.revisadas
    if (sinMarcar > 0) {
      items.push({ tipo: 'sesiones', nivel: 'atrasado', semana, cantidad: sinMarcar, texto: `${plural(sinMarcar, 'sesión', 'sesiones')} sin marcar · ${rango}` })
    }
    const cambiosSinHacer = cambios.filter((c) => !c.hecho).length
    if (cambiosSinHacer > 0) {
      items.push({ tipo: 'cambios', nivel: 'atrasado', semana, cantidad: cambiosSinHacer, texto: `${plural(cambiosSinHacer, 'cambio', 'cambios')} sin hacer · ${rango}` })
    }
  }

  // 2) Contacto semanal de la semana pasada: se mira SOLO la inmediatamente
  // anterior. Más atrás no se recupera un contacto y solo sería ruido.
  const semanaAnterior = previas[previas.length - 1]
  if (semanaAnterior && yaEraCliente(semanaAnterior)) {
    const progreso = progresoContacto(contactoDe(semanaAnterior))
    if (progreso.hechos < progreso.total) {
      items.push({ tipo: 'contacto', nivel: 'atrasado', semana: semanaAnterior, cantidad: progreso.total - progreso.hechos, texto: `Contacto de la semana pasada ${progreso.hechos}/${progreso.total}` })
    }
  }

  // 3) La semana en curso: informa de lo que aún se puede hacer a tiempo.
  const segActual = segDe(semanaActual)
  const progresoActual = progresoSemana(segActual)
  if (progresoActual.total === 0) {
    items.push({ tipo: 'sin-registro', nivel: 'semana', semana: semanaActual, cantidad: 1, texto: 'Sin ninguna sesión registrada esta semana' })
  } else {
    const sinMarcar = progresoActual.total - progresoActual.revisadas
    if (sinMarcar > 0) {
      items.push({ tipo: 'sesiones', nivel: 'semana', semana: semanaActual, cantidad: sinMarcar, texto: `${plural(sinMarcar, 'sesión', 'sesiones')} sin marcar esta semana` })
    }
  }
  const cambiosActual = (segActual?.cambiosPendientes || []).filter((c) => !c.hecho).length
  if (cambiosActual > 0) {
    items.push({ tipo: 'cambios', nivel: 'semana', semana: semanaActual, cantidad: cambiosActual, texto: `${plural(cambiosActual, 'cambio', 'cambios')} sin hacer esta semana` })
  }
  const contactoActual = progresoContacto(contactoDe(semanaActual))
  if (contactoActual.hechos < contactoActual.total) {
    items.push({ tipo: 'contacto', nivel: 'semana', semana: semanaActual, cantidad: contactoActual.total - contactoActual.hechos, texto: `Contacto de esta semana ${contactoActual.hechos}/${contactoActual.total}` })
  }

  // 3b) 📣 Lo apuntado al cerrar la semana pasada para explicarle al cliente
  // y que aún no está marcado como explicado. Informativo (nivel 'semana'):
  // se explica en el contacto de esta semana, que es donde se marca.
  if (semanaAnterior) {
    const porExplicar = normalizarParaCliente(segDe(semanaAnterior)?.paraClienteLista).filter((p) => !p.explicado).length
    if (porExplicar > 0) {
      items.push({ tipo: 'explicar', nivel: 'semana', semana: semanaActual, cantidad: porExplicar, texto: `${plural(porExplicar, 'punto', 'puntos')} por explicarle esta semana` })
    }
  }

  // 4) Problemas abiertos parados. No se reclama "problema abierto" a secas
  // —hay cosas que tardan semanas en resolverse y no es culpa de nadie—,
  // sino el problema al que NO se le ha hecho nada en más de una semana:
  // eso sí es que se ha quedado olvidado. Un problema nunca "caduca", así
  // que no cuelga de una semana concreta; al pulsarlo se abre la pestaña
  // 🚨 Problemas del cliente.
  const { abiertos } = problemasDeCliente(problemas, nombre)
  abiertos.forEach((p) => {
    const parado = diasSinAccion(p)
    if (parado < DIAS_SIN_ACCION_AVISO) return
    const sinNada = (p.acciones || []).length === 0
    items.push({
      tipo: 'problema',
      // Sin un solo cambio apuntado es lo grave (nadie ha hecho nada);
      // si ya se probó algo y lleva tiempo parado, informa sin alarmar.
      nivel: sinNada ? 'atrasado' : 'semana',
      semana: null,
      problemaId: p.id,
      cantidad: 1,
      texto: sinNada
        ? `Problema sin ningún cambio hace ${parado} días: "${p.problema}"`
        : `Problema abierto y parado hace ${parado} días: "${p.problema}"`,
    })
  })

  // 5) Lo que viene de fuera ya calculado (p. ej. los cambios aceptados que
  // faltan en Harbiz: pendientesHarbizDeCliente() en progresion.js).
  items.push(...extra)

  return { cliente, items, atrasado: items.some((i) => i.nivel === 'atrasado') }
}

// Totales del panel: lo de arriba del todo, para saber el tamaño del problema
// antes de mirar cliente por cliente.
export function resumenPendientes(pendientes = []) {
  const total = { clientes: pendientes.length, clientesAtrasados: 0, semanasSinCerrar: 0, sesiones: 0, cambios: 0, contactos: 0, problemas: 0, harbiz: 0 }
  for (const p of pendientes) {
    if (p.atrasado) total.clientesAtrasados += 1
    for (const item of p.items) {
      if (item.tipo === 'semana') total.semanasSinCerrar += 1
      if (item.tipo === 'sesiones') total.sesiones += item.cantidad
      if (item.tipo === 'cambios') total.cambios += item.cantidad
      if (item.tipo === 'contacto') total.contactos += item.cantidad
      if (item.tipo === 'problema') total.problemas += item.cantidad
      if (item.tipo === 'harbiz') total.harbiz += item.cantidad
    }
  }
  return total
}

// Última vez que se marcó como revisada cualquier tarea de un cliente,
// mirando todas las semanas guardadas (no solo la actual).
export function ultimaRevisionCliente(seguimientos, clienteNombre) {
  let ultima = null
  seguimientos
    .filter((s) => s.clienteNombre === clienteNombre)
    .forEach((registro) => {
      DIAS_SEMANA.forEach((d) => {
        const tareas = registro.dias?.[d.id]?.tareas || []
        tareas.forEach((t) => {
          if (t.revisado && t.revisadoEn && (!ultima || t.revisadoEn > ultima)) {
            ultima = t.revisadoEn
          }
        })
      })
    })
  return ultima
}

// ————————————————————————————————————————————————————————————————
// Cierre de semana con condiciones + resumen semanal (a petición de Raúl)
// ————————————————————————————————————————————————————————————————
// Antes el check "Semana revisada y cerrada" se podía marcar a mano en
// cualquier momento. Ahora solo se deja cerrar cuando la semana está de
// verdad terminada, y si no se puede, se dice exactamente POR QUÉ, para que
// el trabajador sepa qué le falta rellenar. Desmarcar (reabrir) una semana
// sigue estando siempre permitido.
//
// Cada sesión puede llevar una `nota` opcional (texto libre): cambios de
// ejercicio, molestias, lo que el cliente haya contado por WhatsApp… Solo se
// rellena cuando hay algo que contar; una sesión normal no necesita nota.
// Vive dentro de dias -> tareas, así que no necesita columna nueva.
//
// El comentario semanal del trabajador (feedback para Raúl) usa la columna
// `comentarios` de `seguimientos`, que ya existía y no se estaba usando.

// Nombres de los puntos de contacto que faltan, para el mensaje de bloqueo.
function puntosContactoPendientes(contacto) {
  return PUNTOS_CONTACTO.filter((p) => !contacto?.[p.id]?.hecho).map((p) => p.label.toLowerCase())
}

// Lista de motivos por los que una semana NO se puede cerrar todavía. Vacía
// = se puede cerrar. Cada motivo lleva `donde` para decir en qué pestaña se
// arregla (el modal no deja editar sesiones ni contacto: solo cambios y
// comentario).
// "✔️ Nada que comentar" (Raúl, 2026-11-15): hay semanas en las que el
// trabajador no tiene nada que contarle a Raúl. En vez de quitar la
// obligación del comentario (y no saber si fue un olvido), un botón deja
// este texto fijo: es un clic, queda apuntado y se lee así en 📝 Resúmenes.
// NO vale para una semana sin sesiones: ahí hay que explicar por qué.
export const NADA_QUE_COMENTAR = 'Nada que comentar.'

export function motivosNoCierre({ seguimiento, contacto, problemas = [], clienteNombre, semana }) {
  const motivos = []
  const progreso = progresoSemana(seguimiento)
  const comentario = (seguimiento?.comentarios || '').trim()
  const nadaQueComentar = comentario === NADA_QUE_COMENTAR
  const plural = (n, s, p) => `${n} ${n === 1 ? s : p}`

  // Una semana sin ninguna sesión se puede cerrar (vacaciones, parón…), pero
  // solo explicándolo en el comentario semanal: así no se cierra "en blanco"
  // por olvido de registrar.
  if (progreso.total === 0) {
    if (!comentario || nadaQueComentar) {
      motivos.push({ donde: 'comentario', texto: 'No hay ninguna sesión registrada. Si no ha entrenado esta semana (vacaciones, parón…), explícalo en el comentario semanal («Nada que comentar» no vale aquí).' })
    }
  } else if (progreso.revisadas < progreso.total) {
    const faltan = progreso.total - progreso.revisadas
    // Se dice CUÁLES son (día + sesión): con solo el número, cuando el
    // trabajador ve todo en verde en la rejilla no hay forma de encontrar
    // la que falta (p. ej. si mira otra semana o su pantalla está desfasada).
    const cuales = []
    DIAS_SEMANA.forEach((d) => {
      ;(seguimiento?.dias?.[d.id]?.tareas || []).forEach((t) => {
        if (!t.revisado) cuales.push(`${d.label}${(t.texto || '').trim() ? ` «${t.texto.trim()}»` : ' (sesión sin nombre)'}`)
      })
    })
    motivos.push({ donde: 'registro', texto: `${plural(faltan, 'sesión', 'sesiones')} sin marcar como hecha: ${cuales.join(', ')} (⚡ Registro de sesiones).` })
  }

  const cambiosSinHacer = (seguimiento?.cambiosPendientes || []).filter((c) => !c.hecho).length
  if (cambiosSinHacer > 0) {
    motivos.push({ donde: 'cambios', texto: `${plural(cambiosSinHacer, 'cambio', 'cambios')} de la semana sin marcar como hecho (aquí abajo).` })
  }

  const faltanContacto = puntosContactoPendientes(contacto)
  if (faltanContacto.length > 0) {
    motivos.push({ donde: 'contacto', texto: `Contacto semanal ${3 - faltanContacto.length}/3: falta ${faltanContacto.join(', ')} (🤝 Contacto semanal).` })
  }

  // Un problema detectado ESTA semana al que no se le ha hecho nada todavía
  // impide cerrar: es justo lo que no puede perderse de vista (a petición de
  // Raúl — si aparece un problema, tiene que quedar apuntado qué hemos hecho
  // por él). Los problemas de semanas anteriores que siguen abiertos NO
  // bloquean: hay cosas que tardan semanas en resolverse y bloquearían el
  // cierre para siempre; esos se reclaman desde 🚨 Pendientes.
  if (clienteNombre && semana) {
    const sinAccion = problemasSinAccionDeSemana(problemas, clienteNombre, semana)
    if (sinAccion.length > 0) {
      motivos.push({
        donde: 'problemas',
        texto: `${plural(sinAccion.length, 'problema detectado', 'problemas detectados')} esta semana sin ningún cambio apuntado: di qué habéis hecho (🚨 Problemas).`,
      })
    }
  }

  // (La semana sin sesiones ya lo ha pedido arriba, con su motivo.)
  if (!comentario && progreso.total > 0) {
    motivos.push({ donde: 'comentario', texto: 'Falta el comentario semanal para Raúl (aquí abajo). Si no hay nada que contar, pulsa «✔️ Nada que comentar».' })
  }
  return motivos
}

// Todo lo que ha pasado con un cliente en una semana, junto, para leerlo de
// un tirón: sesiones, notas de sesión, cambios, contacto y el comentario del
// trabajador. Lo usan el modal de Seguimiento y la pestaña 📝 Resúmenes.
export function resumenSemanaCliente({ seguimiento, contacto, problemas = [], clienteNombre, semana }) {
  const sesiones = progresoSemana(seguimiento)
  const notas = []
  const comentariosCliente = []
  DIAS_SEMANA.forEach((d) => {
    ;(seguimiento?.dias?.[d.id]?.tareas || []).forEach((t) => {
      if ((t.nota || '').trim()) notas.push({ dia: d.label, sesion: t.texto, nota: t.nota.trim(), hecha: Boolean(t.revisado) })
      // Lo que escribió el cliente en Harbiz al completarla (ya limpio en el
      // volcado, ver utils/sesionesHarbiz.js).
      const det = t.harbizDetalle
      if (det && (det.comentario || (det.ejercicios || []).length > 0)) {
        comentariosCliente.push({ dia: d.label, sesion: t.texto, rpe: det.rpe || '', comentario: det.comentario || '', ejercicios: det.ejercicios || [] })
      }
    })
  })
  const contactoPuntos = PUNTOS_CONTACTO.map((p) => ({
    label: p.label,
    hecho: Boolean(contacto?.[p.id]?.hecho),
    comentario: (contacto?.[p.id]?.comentario || '').trim(),
  }))
  const cambios = seguimiento?.cambiosPendientes || []
  const comentario = (seguimiento?.comentarios || '').trim()
  // Problemas: los que han aparecido o se han resuelto esta semana, más los
  // que siguen abiertos de antes. Es lo primero que hay que leer de una
  // semana, por delante de cuántas sesiones se han hecho.
  const problemasSemana = (clienteNombre && semana)
    ? problemasDeSemana(problemas, clienteNombre, semana)
    : { nuevos: [], resueltos: [], acciones: [], abiertos: [] }
  return {
    sesiones,
    notas,
    comentariosCliente,
    cambios,
    contacto: { hechos: contactoPuntos.filter((p) => p.hecho).length, puntos: contactoPuntos },
    comentario,
    problemas: problemasSemana,
    // ¿Hay algo que leer? Sirve para ordenar la pestaña de resúmenes y poner
    // arriba los clientes con novedades.
    tieneContenido: notas.length > 0 || comentariosCliente.length > 0 || cambios.length > 0 || Boolean(comentario) || contactoPuntos.some((p) => p.comentario)
      || problemasSemana.nuevos.length > 0 || problemasSemana.resueltos.length > 0 || problemasSemana.acciones.length > 0,
  }
}

// ————————————————————————————————————————————————————————————————
// Historial del cliente (📜 en el modal de Seguimiento)
// ————————————————————————————————————————————————————————————————
// Todo lo apuntado de un cliente, semana a semana y con fecha: notas de
// sesión, cambios, lo que contó en el contacto y el comentario semanal. No es
// un dato nuevo: son las mismas filas de `seguimientos` y
// `contactos_semanales` de siempre (nada se borra al cambiar de semana), solo
// que juntas y ordenadas para poder buscar "¿cuándo le dolió?" o "¿cuándo se
// le cambió tal ejercicio?".

// Clave de semana (la misma que usan seguimientos y contactos) a partir de
// una fecha suelta en ISO. Hace falta para colocar en su semana cosas que se
// guardan con fecha propia y no por semana, como los problemas del cliente.
export function semanaDeFechaISO(iso) {
  if (!iso) return null
  return toISO(mondayOf(new Date(`${iso}T00:00:00`)))
}

// Fecha real (Date local) de un día de una semana. Tiene en cuenta el desfase
// de la clave de semana explicado en formatRangoSemana(): si la clave cae en
// domingo, el lunes real es el día siguiente.
function fechaDiaSemana(semanaISO, indiceDia) {
  const d = new Date(`${semanaISO}T00:00:00`)
  if (d.getDay() === 0) d.setDate(d.getDate() + 1)
  d.setDate(d.getDate() + indiceDia)
  return d
}

const fechaCorta = (d) => d.toLocaleDateString('es-ES', { weekday: 'short', day: 'numeric', month: 'short' })

// Devuelve las semanas con algo apuntado, de la más reciente a la más
// antigua: [{ semana, rango, cerrada, cerradaPor, entradas: [...] }]. Cada
// entrada: { tipo: 'nota'|'cambio'|'contacto'|'comentario', fecha (texto),
// titulo, texto, hecho? }.
export function historialCliente({ clienteNombre, seguimientos = [], contactos = [], revisionesSemanales = [], problemas = [] }) {
  // Los problemas (y sus acciones) llevan fecha propia, no semana: se
  // reparten a la semana en la que cayó cada una, para que se lean junto a
  // lo que pasó esos días. Una semana puede existir en el historial solo por
  // un problema, sin ninguna sesión registrada.
  const entradasProblemas = entradasHistorialProblemas(problemas, clienteNombre)
    .map((e) => ({ ...e, semana: semanaDeFechaISO(e.fechaISO) }))
    .filter((e) => e.semana)

  const semanas = new Set([
    ...seguimientos.filter((s) => s.clienteNombre === clienteNombre).map((s) => s.semana),
    ...contactos.filter((c) => c.clienteNombre === clienteNombre).map((c) => c.semana),
    ...entradasProblemas.map((e) => e.semana),
  ])
  return [...semanas]
    .sort((a, b) => (a < b ? 1 : -1))
    .map((semana) => {
      const seg = seguimientos.find((s) => s.clienteNombre === clienteNombre && s.semana === semana)
      const contacto = contactos.find((c) => c.clienteNombre === clienteNombre && c.semana === semana)
      const revision = revisionesSemanales.find((r) => r.clienteNombre === clienteNombre && r.semana === semana && r.revisado)
      const entradas = []

      DIAS_SEMANA.forEach((d, i) => {
        ;(seg?.dias?.[d.id]?.tareas || []).forEach((t) => {
          if ((t.nota || '').trim()) {
            const dia = fechaDiaSemana(semana, i)
            entradas.push({ tipo: 'nota', ts: dia.getTime(), fecha: fechaCorta(dia), titulo: `Sesión ${t.texto}`, texto: t.nota.trim() })
          }
          const det = t.harbizDetalle
          if (det && (det.comentario || (det.ejercicios || []).length > 0)) {
            const dia = fechaDiaSemana(semana, i)
            const lineas = [
              ...(det.comentario ? [det.comentario] : []),
              ...(det.ejercicios || []).map((e) => `${e.nombre}: ${e.comentario}`),
            ]
            entradas.push({ tipo: 'cliente', ts: dia.getTime(), fecha: fechaCorta(dia), titulo: `El cliente en Harbiz · ${t.texto}${det.rpe ? ` (RPE ${det.rpe})` : ''}`, texto: lineas.join(' · ') })
          }
        })
      })
      const inicioSemana = fechaDiaSemana(semana, 0).getTime()
      entradasProblemas.filter((e) => e.semana === semana).forEach((e) => {
        const dia = new Date(`${e.fechaISO}T00:00:00`)
        entradas.push({
          tipo: e.tipo,
          ts: dia.getTime(),
          fecha: fechaCorta(dia),
          titulo: e.por ? `${e.titulo} · ${e.por}` : e.titulo,
          texto: e.texto,
        })
      })
      ;(seg?.cambiosPendientes || []).forEach((c) => {
        entradas.push({
          tipo: 'cambio',
          ts: c.hecho && c.hechoEn ? new Date(c.hechoEn).getTime() : inicioSemana,
          fecha: c.hecho && c.hechoEn ? fechaCorta(new Date(c.hechoEn)) : 'Semana',
          titulo: c.hecho ? 'Cambio hecho' : 'Cambio pendiente',
          texto: c.texto,
          hecho: Boolean(c.hecho),
        })
      })
      PUNTOS_CONTACTO.forEach((p) => {
        const punto = contacto?.[p.id]
        if ((punto?.comentario || '').trim()) {
          const fechaPunto = punto.fecha ? new Date(punto.fecha.length === 10 ? `${punto.fecha}T00:00:00` : punto.fecha) : null
          entradas.push({ tipo: 'contacto', ts: fechaPunto ? fechaPunto.getTime() : inicioSemana, fecha: fechaPunto ? fechaCorta(fechaPunto) : p.dia, titulo: `Contacto · ${p.label.toLowerCase()}`, texto: punto.comentario.trim() })
        }
      })
      if ((seg?.comentarios || '').trim()) {
        entradas.push({ tipo: 'comentario', ts: Infinity, fecha: 'Semana', titulo: 'Comentario semanal', texto: seg.comentarios.trim() })
      }
      // Dentro de la semana, por fecha; el comentario semanal, al final.
      entradas.sort((a, b) => a.ts - b.ts)

      return { semana, rango: formatRangoSemana(semana), cerrada: Boolean(revision), cerradaPor: revision?.revisadoPor || '', entradas }
    })
    .filter((s) => s.entradas.length > 0)
}

// 📣 Para explicar al cliente (migraciones 76 y 77). Raúl, 2026-11-15: que
// sea una lista con check, como 🔧 Cambios de la semana, para ir marcando lo
// que ya se le ha explicado, y que cada punto diga en qué SESIÓN está.
// Cada punto: { texto, sesion, explicado, explicadoEn }. sesion '' = general.
// Se guarda en la semana que se cierra y se marca la semana siguiente.
//
// Acepta lo que venga de la columna `para_cliente`: la lista (jsonb, desde
// la 77), la lista como texto JSON (si aún es text) o el texto libre de la
// 76, que se trocea por líneas respetando los grupos «Sesión:» que dejaba
// el botón ✨ para no perder lo ya apuntado.
export function normalizarParaCliente(valor) {
  if (Array.isArray(valor)) {
    return valor
      .filter((p) => p && String(p.texto || '').trim())
      .map((p) => ({ texto: String(p.texto).trim(), sesion: String(p.sesion || '').trim(), explicado: Boolean(p.explicado), explicadoEn: p.explicadoEn || null }))
  }
  const texto = String(valor || '').trim()
  if (!texto) return []
  if (texto.startsWith('[')) {
    try { return normalizarParaCliente(JSON.parse(texto)) } catch { /* texto libre */ }
  }
  const puntos = []
  let sesion = ''
  texto.split('\n').forEach((linea) => {
    const l = linea.trim()
    if (!l) { sesion = ''; return }
    if (!l.startsWith('•') && l.endsWith(':')) { sesion = l.slice(0, -1).trim() === 'Otros cambios' ? '' : l.slice(0, -1).trim(); return }
    puntos.push({ texto: l.replace(/^•\s*/, ''), sesion, explicado: false, explicadoEn: null })
  })
  return puntos
}

// Agrupa los puntos por sesión (los generales al final), conservando el
// índice original para poder marcarlos.
export function agruparParaCliente(lista = []) {
  const grupos = new Map()
  lista.forEach((p, index) => {
    const clave = p.sesion || ''
    if (!grupos.has(clave)) grupos.set(clave, [])
    grupos.get(clave).push({ ...p, index })
  })
  return [...grupos.entries()]
    .sort(([a], [b]) => (a === '' ? 1 : 0) - (b === '' ? 1 : 0))
    .map(([sesion, puntos]) => ({ sesion, puntos }))
}

// Marca o desmarca un punto como explicado y devuelve el registro nuevo.
export function alternarExplicado(registro, index) {
  const lista = normalizarParaCliente(registro?.paraClienteLista).map((p, i) =>
    i === index ? { ...p, explicado: !p.explicado, explicadoEn: !p.explicado ? new Date().toISOString() : null } : p
  )
  return { ...registro, paraClienteLista: lista }
}

// 💬 Comentarios semanales del equipo que Raúl aún no ha leído (Dashboard,
// 2026-11-22). Cuenta el comentario de `seguimientos.comentarios` si tiene
// texto, no es «Nada que comentar» y no hay marca de leído con ESE mismo
// texto en `comentarios_leidos` (migración 82): si el trabajador lo cambia
// después de leerlo, vuelve a salir. Solo las últimas `semanas` semanas,
// para que el primer día no salga todo el histórico de golpe (lo viejo se
// sigue leyendo en 📝 Resúmenes y en el 📜 Historial).
export function comentariosSinLeer({ seguimientos = [], leidos = [], clientes = [], semanas = 4 }) {
  const desde = new Date()
  desde.setDate(desde.getDate() - (semanas * 7 + 1))
  const desdeISO = toISO(desde)
  const leido = new Map(leidos.map((l) => [`${l.clienteNombre}|${l.semana}`, (l.texto || '').trim()]))
  const fichaDe = new Map(clientes.map((c) => [c.Nombre, c]))
  return seguimientos
    .filter((s) => {
      const texto = (s.comentarios || '').trim()
      if (!texto || texto === NADA_QUE_COMENTAR || (s.semana || '') < desdeISO) return false
      return leido.get(`${s.clienteNombre}|${s.semana}`) !== texto
    })
    .map((s) => {
      const ficha = fichaDe.get(s.clienteNombre)
      const trabajadores = ficha ? (ficha.Trabajadores || (ficha.Trabajador ? [ficha.Trabajador] : [])) : []
      return { clienteNombre: s.clienteNombre, semana: s.semana, texto: s.comentarios.trim(), trabajadores }
    })
    // Lo más reciente arriba.
    .sort((a, b) => b.semana.localeCompare(a.semana) || a.clienteNombre.localeCompare(b.clienteNombre))
}
