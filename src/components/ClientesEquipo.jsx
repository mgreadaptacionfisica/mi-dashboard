import { useMemo, useState } from 'react'
import SeguimientoCliente from './SeguimientoCliente'
import ValoracionCliente from './ValoracionCliente'
import FasesObjetivos from './FasesObjetivos'
import ContactoSemanal from './ContactoSemanal'
import PendientesSeguimiento from './PendientesSeguimiento'
import ResumenesSemanales from './ResumenesSemanales'
import PropuestasProgresion from './PropuestasProgresion'
import PropuestasSesion from './PropuestasSesion'
import { propuestasCliente, sesionesHarbizDeCliente, HARBIZ_PRUEBA_TRABAJADORES, estadoEnHarbiz, falloEnHarbiz, esRespondible, pendientesHarbizDeCliente, enSuperserie } from '../utils/progresion'
import { upsertRespuestaPropuestaRemote, deleteRespuestaPropuestaRemote, marcarEnHarbizRemote } from '../lib/queries/propuestasProgresion'
import {
  semanaActualISO,
  formatRangoSemana,
  resumenRevisionesSemana,
  DIAS_SEMANA,
  mondayOf,
  toISO,
  semanaVacia,
  diaVacio,
  progresoSemana,
  pendientesDeCliente,
  normalizarParaCliente,
} from '../utils/seguimientoHelpers'
import { parseFechaFlexible, formatFechaISO } from '../utils/fechasEsp'
import { crearProblema, problemaDeSesion, contarAbiertos, esAbierto } from '../utils/problemasCliente'
import { upsertSeguimientoRemote } from '../lib/queries/seguimientos'
import { updateClienteRemote } from '../lib/queries/clientes'
import { descartarSesionHarbizRemote } from '../lib/queries/sesionesHarbiz'
import { horaSesionHarbiz } from '../utils/sesionesHarbiz'
import DetalleHarbiz from './DetalleHarbiz'
import { upsertProblemaClienteRemote } from '../lib/queries/problemasCliente'

// Profesionales asignados a un cliente. Hay fichas antiguas con el campo
// "Trabajador" (uno solo) y las nuevas con "Trabajadores" (lista), así que
// siempre se lee por aquí para no repetir el fallback en cada sitio.
function trabajadoresDe(cliente) {
  return cliente.Trabajadores || (cliente.Trabajador ? [cliente.Trabajador] : [])
}

// Valor del filtro de admin para "clientes activos que no tienen a nadie
// asignado" — no es un nombre de persona, por eso va como constante aparte.
const SIN_ASIGNAR = '__sin_asignar__'

// Vista de "Seguimiento y Valoración" para el equipo técnico: separada a
// propósito de ClientesAdmin.jsx (sidebar item "Clientes"), que lleva toda
// la parte de contabilidad/gestión (importes, plazos, cobros, altas/bajas,
// renovaciones). Un técnico no necesita ni debe ver esos datos — solo los
// suyos: quién es, qué programa tiene, y las dos herramientas de trabajo
// real con el cliente: Seguimiento y Valoración. Se identifica quién ha
// iniciado sesión cruzando su email con su ficha en Equipo, mismo patrón
// que MuroEquipo/VideosParaEditar.
//
// Solo se muestran clientes ACTIVOS aquí: no tiene sentido hacer
// seguimiento/valoración de alguien que ya no es cliente. Los no activos
// solo se gestionan desde ClientesAdmin (altas/bajas). Los que están
// EN PAUSA (comprado pero aún sin empezar, o parados temporalmente) tampoco
// entran en la rejilla —no hay nada que registrar todavía—, pero sí se
// listan en un aviso arriba con la fecha en la que toca retomarlos: el
// técnico no tiene acceso a Clientes, así que este es su único sitio para
// enterarse. Vuelven a la rejilla solos cuando pasan a ACTIVO.
//
// La sección tiene DOS pestañas, las dos semanales y las dos operativas:
// "⚡ Registro de sesiones" (el día a día, rejilla cliente × día) y
// "🤝 Contacto semanal". Antes había además una tabla de clientes con
// servicio, fase, email, fecha de inicio... — se quitó a petición de Raúl:
// eran datos de CONSULTA que el técnico tenía delante todos los días sin
// usarlos, y ahora viven en la cabecera del modal de Seguimiento, que es
// donde se miran cuando hacen falta.
export default function ClientesEquipo({ cuestionariosPrevios = [], clientes = [], team, miEmail, rol, seguimientos = [], setSeguimientos, valoraciones = [], setValoraciones, objetivosClienteFase = [], setObjetivosClienteFase, revisionesSemanales = [], setRevisionesSemanales, contactosSemanales = [], setContactosSemanales, problemas = [], setProblemas, sesionesHarbiz = [], setSesionesHarbiz, propuestasProgresion = [], setPropuestasProgresion, setClientes, onRefrescar, refrescando, onNavigate }) {
  const [search, setSearch] = useState('')
  // Se entra directamente al registro de sesiones: es lo que el técnico
  // hace todos los días. El contacto semanal es la otra pestaña.
  const [vista, setVista] = useState('registro')
  const [seguimientoCliente, setSeguimientoCliente] = useState(null)
  // Con qué semana se abre el modal de Seguimiento: 0 = actual, -1 = la
  // anterior (para terminar de cerrar una semana pasada que quedó abierta).
  const [seguimientoOffset, setSeguimientoOffset] = useState(0)
  // Pestaña con la que se abre el modal: 'semana' normalmente, 'problemas'
  // cuando se entra desde el badge 🚨 de un cliente (o desde Pendientes),
  // para caer directamente en lo que se va a arreglar.
  const [seguimientoVista, setSeguimientoVista] = useState('semana')
  const abrirSeguimiento = (cliente, offset = 0, vista = 'semana') => {
    setSeguimientoOffset(offset)
    setSeguimientoVista(vista)
    setSeguimientoCliente(cliente)
  }
  const [valoracionCliente, setValoracionCliente] = useState(null)
  const [fasesCliente, setFasesCliente] = useState(null)
  // Celda del "Registro rápido" que está mostrando ahora mismo el formulario
  // para añadir una sesión nueva (clave "NombreCliente|diaId") y el borrador
  // de texto — para no montar un formulario por cada celda de toda la
  // rejilla, solo por la que estás usando.
  // La sesión se escribe A MANO (a petición de Raúl): se probó con el
  // desplegable de bloques fijos que había en el modal de Seguimiento, pero
  // se queda corto porque hay cosas que añadir que no están en la lista.
  const [addCell, setAddCell] = useState(null)
  const [addTexto, setAddTexto] = useState('')
  // Nota de una sesión que se está editando: `${cliente}|${dia}|${índice}`.
  const [notaCell, setNotaCell] = useState(null)
  const [notaTexto, setNotaTexto] = useState('')
  // "Esto es un problema": marcándolo, la nota deja de ser un apunte suelto
  // de la semana y abre una ficha de problema del cliente, que sigue viva
  // hasta que se resuelve (ver utils/problemasCliente.js). Es la vía normal
  // de dar de alta un problema: aquí es donde el entrenador está cuando lo ve.
  const [notaEsProblema, setNotaEsProblema] = useState(false)

  // Admin: acceso a Seguimiento/Valoración de TODOS los clientes (no solo
  // los suyos), porque necesita poder supervisar el trabajo de cualquier
  // entrenador. Técnico: solo ve los suyos, cruzando su email de login con
  // su ficha en Equipo (team.tecnico) para saber su nombre real.
  const esAdmin = rol === 'admin'

  const miPersona = useMemo(
    () => (team?.tecnico || []).find((p) => p.email && miEmail && p.email.toLowerCase() === miEmail.toLowerCase()),
    [team, miEmail]
  )
  const miNombre = miPersona?.nombre || null

  // Nombre de Raúl (admin) como responsable de clientes, buscando su email en
  // cualquier categoría del equipo (técnico, ventas, contenido) — porque como
  // admin también lleva clientes propios y quiere poder filtrar "solo los
  // míos" sin dejar de tener acceso a todo.
  const miNombreAdmin = useMemo(() => {
    if (!esAdmin) return null
    const todos = [...(team?.tecnico || []), ...(team?.ventas || []), ...(team?.contenido || [])]
    const p = todos.find((x) => x.email && miEmail && x.email.toLowerCase() === miEmail.toLowerCase())
    return p?.nombre || null
  }, [team, miEmail, esAdmin])

  // Filtro del admin (a petición de Raúl): "todos" (todo el equipo, como
  // siempre), el nombre de UN trabajador concreto para revisar de golpe solo
  // sus clientes, o SIN_ASIGNAR para cazar activos que no tienen a nadie
  // detrás. Para el técnico no aplica: él solo ve los suyos.
  const [filtroAdmin, setFiltroAdmin] = useState('todos')

  // Los trabajadores entre los que puede filtrar el admin, con cuántos
  // clientes ACTIVOS lleva cada uno (los que salen en la rejilla). Se cruzan
  // dos fuentes: las fichas de Equipo (para que aparezca también quien tiene
  // 0 clientes ahora mismo, que es un dato en sí) y los nombres que hay
  // realmente asignados en clientes (por si alguien ya no está en Equipo pero
  // sigue apareciendo en fichas antiguas).
  const trabajadoresFiltro = useMemo(() => {
    if (!esAdmin) return []
    const activos = clientes.filter((c) => (c['Estado del cliente'] || '').toUpperCase() === 'ACTIVO')
    const conteo = new Map()
    for (const p of team?.tecnico || []) {
      if (p.nombre) conteo.set(p.nombre, 0)
    }
    for (const c of activos) {
      for (const nombre of trabajadoresDe(c)) {
        conteo.set(nombre, (conteo.get(nombre) || 0) + 1)
      }
    }
    return [...conteo.entries()]
      .map(([nombre, activos]) => ({ nombre, activos }))
      .sort((a, b) => a.nombre.localeCompare(b.nombre))
  }, [clientes, team, esAdmin])

  const sinAsignarCount = useMemo(() => {
    if (!esAdmin) return 0
    return clientes.filter((c) => (c['Estado del cliente'] || '').toUpperCase() === 'ACTIVO' && trabajadoresDe(c).length === 0).length
  }, [clientes, esAdmin])

  const misClientesTodos = useMemo(() => {
    if (!esAdmin) {
      return miNombre ? clientes.filter((c) => trabajadoresDe(c).includes(miNombre)) : []
    }
    if (filtroAdmin === 'todos') return clientes
    if (filtroAdmin === SIN_ASIGNAR) return clientes.filter((c) => trabajadoresDe(c).length === 0)
    return clientes.filter((c) => trabajadoresDe(c).includes(filtroAdmin))
  }, [clientes, miNombre, esAdmin, filtroAdmin])

  // Solo activos: seguimiento/valoración no aplica a quien ya no es cliente,
  // ni a quien está EN PAUSA (todavía no ha empezado o está parado). Los de
  // la pausa vuelven aquí solos en cuanto se les pone ACTIVO en Clientes.
  const misClientes = useMemo(
    () => misClientesTodos.filter((c) => (c['Estado del cliente'] || '').toUpperCase() === 'ACTIVO'),
    [misClientesTodos]
  )

  // Los que están en pausa no entran en la rejilla, pero sí se avisan arriba:
  // así el técnico sabe que existen y qué día toca retomarlos, sin tener que
  // entrar en Clientes (a la que ni siquiera tiene acceso).
  const misClientesEnPausa = useMemo(
    () => misClientesTodos
      .filter((c) => (c['Estado del cliente'] || '').toUpperCase() === 'EN PAUSA')
      .map((c) => ({ cliente: c, fecha: parseFechaFlexible(c['Fecha fin de pausa']) }))
      .sort((a, b) => (a.fecha || '9999').localeCompare(b.fecha || '9999')),
    [misClientesTodos]
  )

  // Clientes compartidos con otro entrenador: a petición de Raúl, para
  // distinguir de un vistazo cuáles reviso yo sí o sí y cuáles comparto (y
  // con quién) para no pisarnos con el otro entrenador. "otros" son los
  // profesionales asignados distintos a mí; si soy admin y estoy filtrando
  // por un trabajador concreto, el "yo" pasa a ser ese trabajador (estoy
  // mirando su lista, así que lo interesante es con quién la comparte él).
  // Sin filtro y sin ficha propia se muestran todos los asignados.
  const perspectiva = miNombre || ((esAdmin && filtroAdmin !== 'todos' && filtroAdmin !== SIN_ASIGNAR) ? filtroAdmin : null)
  const compartidoCon = (cliente) => {
    const trabajadores = trabajadoresDe(cliente)
    if (trabajadores.length < 2) return []
    return perspectiva ? trabajadores.filter((w) => w !== perspectiva) : trabajadores
  }

  // "Semana pasada sin cerrar" (opción A/C a petición de Raúl): cuando pasa
  // el lunes, la semana nueva se vacía y los avisos de lo que quedó pendiente
  // desaparecían. Esto busca CUALQUIER semana pasada (de las últimas ~6) de
  // un cliente que aún tenga tareas sin revisar o cambios sin hacer y que no
  // se haya cerrado (check final), para seguir avisando hasta cerrarla. No
  // se limita solo a la semana inmediatamente anterior, porque lo pendiente
  // puede venir de un poco más atrás. Devuelve el lunes (ISO) de la semana
  // pendiente más antigua, o null si no hay nada pendiente.
  const limitePasadas = (() => {
    const d = new Date(`${semanaActualISO()}T00:00:00`)
    d.setDate(d.getDate() - 7 * 6)
    const p = (n) => String(n).padStart(2, '0')
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
  })()
  const semanaPasadaPendiente = (cliente) => {
    const actual = semanaActualISO()
    const pasadas = seguimientos
      .filter((s) => s.clienteNombre === cliente.Nombre && s.semana < actual && s.semana >= limitePasadas)
      .sort((a, b) => a.semana.localeCompare(b.semana))
    for (const seg of pasadas) {
      // Se avisa por la semana pasada si tuvo actividad (tareas o cambios) y
      // NO está cerrada (check final). Cubre las dos cosas que quiere Raúl:
      // que queden tareas por hacer/revisar, y que la semana no se haya
      // cerrado aunque las tareas ya estén revisadas.
      const tuvoActividad = progresoSemana(seg).total > 0 || (seg.cambiosPendientes || []).length > 0
      if (!tuvoActividad) continue
      const cerrada = revisionesSemanales.some((r) => r.clienteNombre === cliente.Nombre && r.semana === seg.semana && r.revisado)
      if (!cerrada) return seg.semana
    }
    return null
  }
  // Offset (número de semanas hacia atrás, negativo) para abrir el modal en
  // esa semana concreta.
  const offsetSemana = (weekISO) => {
    const a = new Date(`${semanaActualISO()}T00:00:00`)
    const b = new Date(`${weekISO}T00:00:00`)
    return Math.round((b - a) / (7 * 86400000))
  }
  const clientesSemanaAnterior = misClientes
    .map((c) => ({ cliente: c, semana: semanaPasadaPendiente(c) }))
    .filter((x) => x.semana)

  const filtrados = useMemo(() => {
    const term = search.toLowerCase().trim()
    if (!term) return misClientes
    return misClientes.filter((c) => [c.Nombre, c.Email, c['Servicio contratado']]
      .some((value) => (value || '').toLowerCase().includes(term)))
  }, [misClientes, search])

  // "Check final" del seguimiento semanal, POR CLIENTE (a petición de
  // Raúl): el check en sí se marca desde el modal de Seguimiento de cada
  // cliente (ver SeguimientoCliente.jsx) — aquí solo se lleva la cuenta de
  // cuántos de MIS clientes (los del técnico, o todos si es admin) ya
  // tienen ese check puesto para la semana actual, para saber de un
  // vistazo si queda alguien por revisar antes de cerrar la semana.
  const semanaActual = semanaActualISO()
  const resumen = useMemo(
    () => resumenRevisionesSemana(misClientes, revisionesSemanales, semanaActual),
    [misClientes, revisionesSemanales, semanaActual]
  )
  const todoRevisado = resumen.total > 0 && resumen.revisados === resumen.total

  // El contacto semanal (3 checks: inicio/mitad/fin) ya NO se marca con
  // puntitos dentro de la tabla de clientes: tiene su propia pestaña, que
  // reutiliza el componente ContactoSemanal que ya existía para Equipo.
  // Importante: el rol "tecnico" no tiene acceso a la sección Equipo (ver
  // SECCIONES_POR_ROL en lib/auth.js), así que esta pestaña es su ÚNICA
  // forma de marcar el contacto — no se puede quitar sin dejarlo sin ella.

  // Semana que se está viendo/editando en el "Registro rápido": 0 = la
  // actual. Como el día a día solo se registra aquí (en el modal es un
  // resumen de solo lectura), hace falta poder ir a una semana pasada para
  // corregirla o terminarla antes de cerrarla.
  const [registroOffset, setRegistroOffset] = useState(0)
  const semanaRegistro = useMemo(() => {
    const base = mondayOf(new Date())
    base.setDate(base.getDate() + registroOffset * 7)
    return toISO(base)
  }, [registroOffset])

  // "Registro rápido": editar las tareas de la semana de un cliente sin
  // abrir su modal de Seguimiento. Es exactamente el mismo dato (dias ->
  // tareas -> { texto, revisado }) que se ve dentro de SeguimientoCliente,
  // solo que en una rejilla cliente × día para repasar en bloque. mutarDias
  // recibe el objeto de días actual y devuelve el nuevo. Escribe siempre en
  // semanaRegistro (la semana que se está viendo), no en la actual.
  const actualizarSeguimientoSemana = (clienteNombre, mutarDias) => {
    if (typeof setSeguimientos !== 'function') return
    const semana = semanaRegistro
    const existente = seguimientos.find((s) => s.clienteNombre === clienteNombre && s.semana === semana)
    const base = existente
      ? { ...existente, dias: { ...(existente.dias || semanaVacia()) } }
      : { clienteNombre, semana, dias: semanaVacia(), comentarios: '', cambiosPendientes: [], revisiones: [] }
    const actualizado = { ...base, dias: mutarDias(base.dias) }
    setSeguimientos((prev) => {
      const existe = prev.some((s) => s.clienteNombre === clienteNombre && s.semana === semana)
      if (existe) return prev.map((s) => (s.clienteNombre === clienteNombre && s.semana === semana ? actualizado : s))
      return [...prev, actualizado]
    })
    upsertSeguimientoRemote(actualizado)
  }

  const toggleTareaRapida = (clienteNombre, diaId, index) => {
    actualizarSeguimientoSemana(clienteNombre, (dias) => {
      const dia = dias[diaId] || diaVacio()
      const tareas = dia.tareas.map((t, i) => (
        i === index ? { ...t, revisado: !t.revisado, revisadoEn: !t.revisado ? new Date().toISOString() : null } : t
      ))
      return { ...dias, [diaId]: { tareas } }
    })
  }

  // ✅ Check automático de la sesión (Raúl, 2026-11-15): al responder la
  // ÚLTIMA propuesta de una sesión de Harbiz, la sesión queda revisada sola
  // (revisar las propuestas ES revisar la sesión). Solo marca, nunca
  // desmarca, y va por el mismo camino que el check a mano (la semana
  // entera con actualizarSeguimientoSemana), buscando la sesión por su
  // harbizId. Las sesiones sin propuestas (movilidad, cardio, sin datos,
  // clientes ⏸️) se siguen marcando a mano.
  // Recibe VARIOS harbizId y los marca en un solo guardado: dos guardados
  // seguidos partirían de la misma semana y el segundo pisaría al primero.
  const marcarSesionRevisadaAuto = (clienteNombre, harbizIds) => {
    const ids = new Set(harbizIds)
    const seg = seguimientos.find((x) => x.clienteNombre === clienteNombre && x.semana === semanaRegistro)
    const pendiente = Object.values(seg?.dias || {}).some((d) => (d?.tareas || []).some((t) => ids.has(t.harbizId) && !t.revisado))
    if (!pendiente) return
    const ahora = new Date().toISOString()
    actualizarSeguimientoSemana(clienteNombre, (dias) => Object.fromEntries(Object.entries(dias).map(([id, d]) => [id, {
      ...d,
      tareas: (d?.tareas || []).map((t) => (ids.has(t.harbizId) && !t.revisado ? { ...t, revisado: true, revisadoEn: ahora, revisadoAuto: true } : t)),
    }])))
  }

  const addTareaRapida = (clienteNombre, diaId, texto) => {
    const limpio = (texto || '').trim()
    if (!limpio) return
    actualizarSeguimientoSemana(clienteNombre, (dias) => {
      const dia = dias[diaId] || diaVacio()
      return { ...dias, [diaId]: { tareas: [...dia.tareas, { texto: limpio, revisado: false, revisadoEn: null }] } }
    })
  }

  // Borrar una sesión mal puesta sin abrir el modal (antes solo se podía
  // desde el modal de Seguimiento, que ahora es de solo lectura).
  // Si la sesión vino de Harbiz, además se marca descartada: si no, el
  // volcado la volvería a poner en la próxima carga.
  const removeTareaRapida = (clienteNombre, diaId, index, harbizId) => {
    if (harbizId) {
      descartarSesionHarbizRemote(harbizId)
      if (typeof setSesionesHarbiz === 'function') {
        setSesionesHarbiz((prev) => prev.map((s) => (s.id === harbizId ? { ...s, descartada: true } : s)))
      }
    }
    actualizarSeguimientoSemana(clienteNombre, (dias) => {
      const dia = dias[diaId] || diaVacio()
      return { ...dias, [diaId]: { tareas: dia.tareas.filter((_, i) => i !== index) } }
    })
  }

  // Nota de una sesión (a petición de Raúl): solo cuando hay algo que
  // contar — un ejercicio cambiado, una molestia, lo que el cliente haya
  // dicho por WhatsApp… Una sesión normal no lleva nota. Se guarda dentro de
  // la propia sesión (dias -> tareas[i].nota) y sale en el resumen semanal.
  const setNotaTareaRapida = (clienteNombre, diaId, index, nota) => {
    actualizarSeguimientoSemana(clienteNombre, (dias) => {
      const dia = dias[diaId] || diaVacio()
      const tareas = dia.tareas.map((t, i) => (i === index ? { ...t, nota: (nota || '').trim() } : t))
      return { ...dias, [diaId]: { tareas } }
    })
  }

  const abrirNota = (clienteNombre, diaId, index, notaActual) => {
    setNotaCell(`${clienteNombre}|${diaId}|${index}`)
    setNotaTexto(notaActual || '')
    // El check empieza siempre desmarcado: la mayoría de notas no son
    // problemas, y si esta sesión ya tiene uno abierto no se enseña el check
    // sino un enlace a su ficha (no se abren dos problemas por la misma cosa).
    setNotaEsProblema(false)
    setAddCell(null)
  }

  const cerrarNota = () => {
    setNotaCell(null)
    setNotaTexto('')
    setNotaEsProblema(false)
  }

  // Quién firma lo que se apunta: el nombre real del técnico si lo tenemos,
  // y si no el email.
  const miIdentidad = miPersona?.nombre || miNombreAdmin || miEmail || ''

  // 🤖 Propuestas de la semana que se ve en la rejilla, por cliente. Cada
  // propuesta lleva el `sesionId` de la sesión de Harbiz de la que sale, y
  // se enseña debajo de esa sesión: se responde al revisarla (petición de
  // Raúl, para no acumular todo a final de semana). Sale de misClientes, así
  // que respeta el filtro por trabajador.
  const propuestasRegistro = useMemo(() => {
    const mapa = new Map()
    misClientes.forEach((c) => {
      // Cliente con las propuestas apagadas (migración 75): ni se calculan.
      if (c['Sin propuestas']) return
      const sesiones = sesionesHarbizDeCliente(c, sesionesHarbiz, clientes)
      if (sesiones.length > 0) mapa.set(c.Nombre, propuestasCliente(c.Nombre, sesiones, semanaRegistro).propuestas)
    })
    return mapa
  }, [misClientes, sesionesHarbiz, clientes, semanaRegistro])

  // Respuesta del fisio a una propuesta (✅ aplicada / ❌ con motivo). Se
  // guarda con una foto del texto para poder leer el motivo con contexto
  // aunque la regla cambie después (ver migración 70).
  // 📲 Prueba de escritura en Harbiz: solo los clientes de los trabajadores
  // de HARBIZ_PRUEBA_TRABAJADORES y solo propuestas con opciones (las de un
  // ejercicio concreto). Hace falta el id de Harbiz del cliente, que se saca
  // de la sesión de la que sale la propuesta (es la misma persona por
  // construcción).
  const vaAHarbiz = (clienteNombre, propuesta) => {
    if (!propuesta?.opciones?.length) return null
    const cliente = clientes.find((c) => c.Nombre === clienteNombre)
    if (!cliente || !trabajadoresDe(cliente).some((t) => HARBIZ_PRUEBA_TRABAJADORES.includes(t))) return null
    // En superserie la rutina no puede escribir: va a mano desde el principio.
    if (enSuperserie(clienteNombre, propuesta, propuestasProgresion)) return null
    const sesion = (sesionesHarbiz || []).find((s) => s.id === propuesta.sesionId)
    return sesion?.harbizClienteId || null
  }

  // `eleccion` (si la propuesta tiene opciones): la opción elegida y lo que
  // cambia en Harbiz, ya limpio (ver eleccionLimpia en PropuestasSesion).
  // Solo va al robot si cambia algo; las opciones "manuales" (cambio de
  // ejercicio, hablarlo) se guardan sin más.
  const construirRespuesta = (clienteNombre, propuesta, estado, motivo = '', eleccion = null) => {
    const cambia = Boolean(eleccion && (eleccion.nota || eleccion.objetivo || eleccion.series))
    const harbizClienteId = estado === 'aplicada' && cambia ? vaAHarbiz(clienteNombre, propuesta) : null
    return {
      id: propuesta.id,
      clienteNombre,
      semana: semanaRegistro,
      ejercicio: propuesta.ejercicio,
      tipo: propuesta.tipo,
      texto: propuesta.texto,
      estado,
      motivo: (motivo || '').trim(),
      respondidoPor: miIdentidad,
      respondidoEn: new Date().toISOString(),
      opcion: eleccion?.opcion || '',
      // Se guardan aunque no vaya al robot: así se ve qué hay que pasar a mano.
      notaHarbiz: eleccion?.nota || '',
      objetivoHarbiz: eleccion?.objetivo || '',
      seriesHarbiz: eleccion?.series || '',
      harbizClienteId: harbizClienteId || '',
      harbizEstado: harbizClienteId ? 'pendiente' : null,
      harbizDetalle: '',
      harbizEn: null,
    }
  }
  // Varias respuestas a la vez (una sola, o "✅ Aceptar las recomendadas").
  // `items` = [{ propuesta, estado, motivo, eleccion }]. Van juntas para que
  // el check automático de la sesión vea TODAS las nuevas: con llamadas
  // sueltas, cada una vería el estado de antes de las otras.
  const responderPropuestas = (clienteNombre, items) => {
    if (typeof setPropuestasProgresion !== 'function' || !items.length) return
    const nuevas = items.map((x) => construirRespuesta(clienteNombre, x.propuesta, x.estado, x.motivo, x.eleccion))
    const ids = new Set(nuevas.map((r) => r.id))
    setPropuestasProgresion((prev) => [...(prev || []).filter((x) => !ids.has(x.id)), ...nuevas])
    nuevas.forEach((r) => upsertRespuestaPropuestaRemote(r))
    // ¿Quedan sesiones con todas sus propuestas respondidas? Entonces se
    // marcan revisadas solas (ver marcarSesionRevisadaAuto).
    const respondidas = new Set([...(propuestasProgresion || []).map((x) => x.id), ...ids])
    const sesiones = [...new Set(items.map((x) => x.propuesta.sesionId).filter(Boolean))]
    const completas = sesiones.filter((sesionId) => (propuestasRegistro.get(clienteNombre) || [])
      .filter((p) => p.sesionId === sesionId && esRespondible(p))
      .every((p) => respondidas.has(p.id)))
    if (completas.length) marcarSesionRevisadaAuto(clienteNombre, completas)
  }
  const responderPropuesta = (clienteNombre, propuesta, estado, motivo = '', eleccion = null) =>
    responderPropuestas(clienteNombre, [{ propuesta, estado, motivo, eleccion }])
  // Apagar/encender las 🤖 Propuestas de un cliente (migración 75): para los
  // que cambian de rutina cada semana. Se toca el estado de App (la lista de
  // clientes es suya) y la ficha en Supabase.
  const cambiarPropuestasCliente = (cliente, apagar) => {
    if (typeof setClientes === 'function') {
      setClientes((prev) => (prev || []).map((c) => (c.id === cliente.id ? { ...c, 'Sin propuestas': apagar } : c)))
    }
    updateClienteRemote(cliente.id, { 'Sin propuestas': apagar })
  }
  // ✍️ "Ya está en Harbiz": lo aceptado que se ha pasado a mano.
  const marcarEnHarbiz = (id) => {
    if (typeof setPropuestasProgresion !== 'function') return
    const detalle = `✍️ pasado a mano${miIdentidad ? ` por ${miIdentidad}` : ''}`
    setPropuestasProgresion((prev) => (prev || []).map((x) => (x.id === id ? { ...x, harbizEstado: 'escrita', harbizDetalle: detalle } : x)))
    marcarEnHarbizRemote(id, detalle)
  }
  const deshacerPropuesta = (id) => {
    if (typeof setPropuestasProgresion !== 'function') return
    setPropuestasProgresion((prev) => (prev || []).filter((x) => x.id !== id))
    deleteRespuestaPropuestaRemote(id)
  }
  const pendientesPropuestas = (clienteNombre) => {
    const respondidas = new Set((propuestasProgresion || []).map((r) => r.id))
    return (propuestasRegistro.get(clienteNombre) || []).filter((p) => p.tipo !== 'nota' && !respondidas.has(p.id)).length
  }
  // Aceptadas de esta semana que aún hay que pasar a Harbiz a mano.
  const aManoPropuestas = (clienteNombre) => {
    const ids = new Set((propuestasRegistro.get(clienteNombre) || []).map((p) => p.id))
    return (propuestasProgresion || []).filter((r) => ids.has(r.id) && estadoEnHarbiz(r) === 'a_mano').length
  }
  const fallosPropuestas = (clienteNombre) => {
    const ids = new Set((propuestasRegistro.get(clienteNombre) || []).map((p) => p.id))
    return (propuestasProgresion || []).filter((r) => ids.has(r.id) && falloEnHarbiz(r)).length
  }

  // Abre un problema a partir de una sesión. Se guarda una foto del origen
  // (semana, día y texto de la sesión) para poder decir después "salió en la
  // sesión del martes": es una copia, no una referencia viva, así que si esa
  // sesión se borra o se renombra el problema sigue entendiéndose.
  const abrirProblemaDesdeSesion = (clienteNombre, diaId, index, textoSesion, texto) => {
    if (typeof setProblemas !== 'function') return
    const limpio = (texto || '').trim()
    if (!limpio) return
    // Si esa sesión ya tiene un problema, no se duplica: se entiende que se
    // está corrigiendo la nota, no abriendo otro.
    if (problemaDeSesion(problemas, clienteNombre, semanaRegistro, diaId, index)) return
    const nuevo = crearProblema({
      clienteNombre,
      problema: limpio,
      por: miIdentidad,
      origen: 'sesion',
      origenRef: { semana: semanaRegistro, dia: diaId, indice: index, sesion: textoSesion || '' },
    })
    setProblemas((prev) => [...prev, nuevo])
    upsertProblemaClienteRemote(nuevo)
  }

  // 📣 Puntos para explicar al cliente que se apuntaron al cerrar la semana
  // ANTERIOR a la que enseña la rejilla y aún no están marcados como
  // explicados: badge junto al nombre para que nadie se olvide de
  // contárselo. Misma cuenta de semanas que semanaRegistro (offset − 1).
  const porExplicarPorCliente = useMemo(() => {
    const base = mondayOf(new Date())
    base.setDate(base.getDate() + (registroOffset - 1) * 7)
    const anterior = toISO(base)
    const map = {}
    seguimientos.forEach((s) => {
      if (s.semana !== anterior) return
      const pendientes = normalizarParaCliente(s.paraClienteLista).filter((p) => !p.explicado).length
      if (pendientes > 0) map[s.clienteNombre] = pendientes
    })
    return map
  }, [seguimientos, registroOffset])

  // Problemas abiertos por cliente, para el badge 🚨 de la rejilla.
  const abiertosDe = (clienteNombre) => contarAbiertos(problemas, clienteNombre)

  const cerrarAddCell = () => {
    setAddCell(null)
    setAddTexto('')
  }

  // Texto de "aquí no hay nada": con el filtro por trabajador puesto, decir
  // "no hay clientes asignados" a secas despista (los hay, pero no de esa
  // persona), así que se nombra a quién se está mirando.
  const mensajeSinClientes = (() => {
    if (!esAdmin || filtroAdmin === 'todos') return 'No hay clientes activos asignados.'
    if (filtroAdmin === SIN_ASIGNAR) return 'No hay clientes activos sin asignar. 👌'
    return `${filtroAdmin} no tiene clientes activos asignados ahora mismo.`
  })()

  // Pestaña "🚨 Pendientes" (solo admin, a petición de Raúl): el repaso de un
  // vistazo de todo lo que le falta al equipo por hacer. Se calcula aquí y no
  // dentro del componente para poder pintar también el contador de la propia
  // pestaña sin repetir el trabajo. Sale de misClientes, así que respeta el
  // filtro por trabajador igual que el resto de la sección.
  const pendientes = useMemo(() => {
    if (!esAdmin) return []
    return misClientes
      .map((c) => ({
        ...pendientesDeCliente(c, { seguimientos, revisionesSemanales, contactos: contactosSemanales, problemas, semanaActual, extra: pendientesHarbizDeCliente(c.Nombre, propuestasProgresion, semanaActual) }),
        responsables: trabajadoresDe(c),
      }))
      .filter((p) => p.items.length > 0)
      // Primero lo atrasado y, dentro, quien más cosas acumula: es el orden en
      // el que conviene ponerse a revisar.
      .sort((a, b) => {
        if (a.atrasado !== b.atrasado) return a.atrasado ? -1 : 1
        if (a.items.length !== b.items.length) return b.items.length - a.items.length
        return (a.cliente.Nombre || '').localeCompare(b.cliente.Nombre || '')
      })
  }, [esAdmin, misClientes, seguimientos, revisionesSemanales, contactosSemanales, problemas, semanaActual, propuestasProgresion])

  // El badge de la pestaña solo cuenta lo ATRASADO (semanas ya terminadas):
  // si contara también lo de la semana en curso marcaría a casi todo el mundo
  // cada lunes y dejaría de significar nada.
  const pendientesAtrasados = pendientes.filter((p) => p.atrasado).length

  // Desde el panel de pendientes se salta al sitio exacto donde se arregla
  // cada cosa, ya colocado en la semana correspondiente.
  const irARegistroSemana = (semana) => {
    if (semana) setRegistroOffset(offsetSemana(semana))
    cerrarAddCell()
    setVista('registro')
  }
  const abrirSeguimientoEnSemana = (cliente, semana) => {
    abrirSeguimiento(cliente, semana ? offsetSemana(semana) : 0)
  }
  // El contacto semanal no se puede abrir en una semana concreta: la tabla
  // lleva su propio navegador interno y siempre entra por la actual, así que
  // desde un contacto atrasado se llega a la pestaña y se retrocede con
  // "← Semana anterior" (lo dice el propio aviso del chip).
  const irAContactoSemanal = () => setVista('contacto')

  return (
    <>
      <header className="topbar">
        <div>
          <div className="topbar-title">Seguimiento y Valoración</div>
          <div className="topbar-subtitle">
            {!esAdmin && 'Tus clientes activos'}
            {esAdmin && filtroAdmin === 'todos' && 'Clientes activos de todo el equipo'}
            {esAdmin && filtroAdmin === SIN_ASIGNAR && 'Clientes activos sin trabajador asignado'}
            {esAdmin && filtroAdmin !== 'todos' && filtroAdmin !== SIN_ASIGNAR && `Clientes activos de ${filtroAdmin}`}
          </div>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          {typeof onNavigate === 'function' && (
            <button type="button" className="secondary-action" onClick={() => onNavigate('mi-ficha')}>🧑 Mi Ficha</button>
          )}
          {typeof onRefrescar === 'function' && (
            <button
              type="button"
              className="secondary-action"
              onClick={onRefrescar}
              disabled={refrescando}
              title="El panel no se actualiza solo: si un compañero acaba de marcar algo, pulsa aquí para verlo sin recargar la página."
            >
              {refrescando ? '⏳ Actualizando…' : '🔄 Actualizar'}
            </button>
          )}
        </div>
      </header>

      <main className="page-content">
        {!esAdmin && !miPersona && (
          <p className="lead-log-empty">
            No encontramos tu ficha en Equipo con este email — pídele a Raúl que revise que el email de tu ficha coincida con el de tu cuenta.
          </p>
        )}

        {(esAdmin || miPersona) && (
          <>
            {/* Filtro por trabajador (solo admin): al supervisar, lo rápido es
                repasar entrenador por entrenador en vez de la lista entera del
                equipo. Afecta a TODA la sección (rejilla de sesiones, avisos,
                contacto semanal y contadores), no solo a la tabla. */}
            {esAdmin && (
              <div className="seguimiento-filtro-trabajador">
                <span className="seguimiento-filtro-label">Ver clientes de:</span>
                <div className="seguimiento-filtro-chips">
                  <button type="button" className={`period-btn ${filtroAdmin === 'todos' ? 'active' : ''}`} onClick={() => setFiltroAdmin('todos')}>
                    👥 Todo el equipo
                  </button>
                  {trabajadoresFiltro.map((t) => (
                    <button
                      key={t.nombre}
                      type="button"
                      className={`period-btn ${filtroAdmin === t.nombre ? 'active' : ''}`}
                      onClick={() => setFiltroAdmin(t.nombre)}
                      title={`Revisar solo los clientes activos de ${t.nombre}`}
                    >
                      {t.nombre === miNombreAdmin ? '🙋' : '🧑'} {t.nombre} <span className="seguimiento-filtro-conteo">{t.activos}</span>
                    </button>
                  ))}
                  {sinAsignarCount > 0 && (
                    <button
                      type="button"
                      className={`period-btn ${filtroAdmin === SIN_ASIGNAR ? 'active' : ''}`}
                      onClick={() => setFiltroAdmin(SIN_ASIGNAR)}
                      title="Clientes activos que no tienen ningún profesional asignado"
                    >
                      ⚠️ Sin asignar <span className="seguimiento-filtro-conteo">{sinAsignarCount}</span>
                    </button>
                  )}
                </div>
              </div>
            )}
            <div className="tabs-bar">
              <button type="button" className={`tab-btn ${vista === 'registro' ? 'tab-btn-active' : ''}`} onClick={() => setVista('registro')}>
                ⚡ Registro de sesiones
              </button>
              {/* Índice de propuestas sin responder (se responden en la
                  rejilla, debajo de cada sesión). Para admin y técnicos. */}
              <button type="button" className={`tab-btn ${vista === 'propuestas' ? 'tab-btn-active' : ''}`} onClick={() => setVista('propuestas')}>
                🤖 Propuestas
              </button>
              <button type="button" className={`tab-btn ${vista === 'contacto' ? 'tab-btn-active' : ''}`} onClick={() => setVista('contacto')}>
                🤝 Contacto semanal
              </button>
              {/* Solo admin: es una pestaña de supervisión (qué le falta al
                  equipo por hacer), no una herramienta de trabajo diario. El
                  técnico ya tiene sus avisos en la propia rejilla. */}
              {esAdmin && (
                <button type="button" className={`tab-btn ${vista === 'pendientes' ? 'tab-btn-active' : ''}`} onClick={() => setVista('pendientes')}>
                  🚨 Pendientes
                  {pendientesAtrasados > 0 && <span className="tab-btn-badge">{pendientesAtrasados}</span>}
                </button>
              )}
              {/* Solo admin: el feedback semanal de cada trabajador, para leer. */}
              {esAdmin && (
                <button type="button" className={`tab-btn ${vista === 'resumenes' ? 'tab-btn-active' : ''}`} onClick={() => setVista('resumenes')}>
                  📝 Resúmenes
                </button>
              )}
            </div>

            {misClientesEnPausa.length > 0 && (
              <div className="clientes-pausa-banner">
                <strong>⏸️ {misClientesEnPausa.length} cliente{misClientesEnPausa.length === 1 ? '' : 's'} en pausa</strong>
                <span> — no {misClientesEnPausa.length === 1 ? 'aparece' : 'aparecen'} en el registro hasta que {misClientesEnPausa.length === 1 ? 'pase' : 'pasen'} a ACTIVO: </span>
                {misClientesEnPausa.map(({ cliente, fecha }, i) => (
                  <span key={cliente.Nombre}>
                    <strong>{cliente.Nombre}</strong>
                    {fecha ? ` (retomar el ${formatFechaISO(fecha)})` : ' (sin fecha)'}
                    {cliente['Motivo de la pausa'] ? ` · ${cliente['Motivo de la pausa']}` : ''}
                    {i < misClientesEnPausa.length - 1 ? ', ' : '.'}
                  </span>
                ))}
              </div>
            )}

            {/* En la pestaña de Pendientes este aviso sobra: allí está lo
                mismo con más detalle y cliente por cliente. */}
            {clientesSemanaAnterior.length > 0 && vista !== 'pendientes' && (
              <div className="seguimiento-semana-pasada-banner">
                <strong>⚠️ Quedan tareas pendientes de la semana anterior y por cerrar la semana en {clientesSemanaAnterior.length} cliente{clientesSemanaAnterior.length === 1 ? '' : 's'}.</strong>
                <span> Recomendamos hacerlo antes de empezar esta semana. Ábrelos y termínalos tal cual quedaron: </span>
                {clientesSemanaAnterior.map((x, i) => (
                  <span key={x.cliente.Nombre}>
                    <button type="button" className="seguimiento-semana-pasada-link" onClick={() => abrirSeguimiento(x.cliente, offsetSemana(x.semana))}>
                      {x.cliente.Nombre}
                    </button>{i < clientesSemanaAnterior.length - 1 ? ', ' : '.'}
                  </span>
                ))}
              </div>
            )}
          </>
        )}


        {(esAdmin || miPersona) && vista === 'registro' && (
          <>
            {misClientes.length > 0 && (
              <div className={`seguimiento-cierre-banner${todoRevisado ? ' seguimiento-cierre-banner-cerrado' : ''}`}>
                <div>
                  <strong>Semana del {formatRangoSemana(semanaActual)}</strong>
                  {todoRevisado ? (
                    <span> — ✅ Todos los clientes tienen el seguimiento de esta semana revisado.</span>
                  ) : (
                    <span style={{ color: 'var(--color-text-secondary)' }}>
                      {' '}— faltan {resumen.total - resumen.revisados} de {resumen.total} clientes por revisar. El
                      aviso <span className="semana-pendiente-badge" style={{ verticalAlign: 'middle' }}>⏳</span> junto
                      al nombre marca quién falta; el check se marca desde el "📋 Seguimiento" de cada cliente.
                    </span>
                  )}
                </div>
              </div>
            )}

            <div className="table-card">
              <div className="card-header">
                <div>
                  <div className="card-title">Registro de sesiones</div>
                  <div className="card-subtitle">
                    Aquí se registra el día a día: añade, marca y quita sesiones. En el "📋 Seguimiento" de cada cliente esto se ve como resumen (no se edita).
                  </div>
                </div>
                <div className="registro-rapido-header-acciones">
                  <input
                    className="filter-input"
                    placeholder="Buscar cliente..."
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    style={{ maxWidth: 220 }}
                  />
                </div>
              </div>

              <div className="seguimiento-week-nav registro-rapido-week-nav">
                <button type="button" className="secondary-action" onClick={() => setRegistroOffset((w) => w - 1)}>← Semana anterior</button>
                <strong>
                  Semana del {formatRangoSemana(semanaRegistro)}{registroOffset === 0 ? ' (actual)' : ''}
                </strong>
                {registroOffset === 0 ? (
                  <button type="button" className="secondary-action" onClick={() => setRegistroOffset((w) => w + 1)}>Semana siguiente →</button>
                ) : (
                  <button type="button" className="secondary-action" onClick={() => setRegistroOffset(0)}>Volver a esta semana →</button>
                )}
              </div>

              {registroOffset !== 0 && (
                <div className="seguimiento-cerrar-antes-banner" style={{ margin: '0 20px 12px' }}>
                  📅 Estás editando la semana del <strong>{formatRangoSemana(semanaRegistro)}</strong>, no la actual. Todo lo que marques aquí se guarda en esa semana.
                </div>
              )}

              <div className="registro-rapido-leyenda">
                <span><span className="registro-rapido-chip registro-rapido-chip-hecho" style={{ pointerEvents: 'none' }}>✅ Hecho</span></span>
                <span><span className="registro-rapido-chip" style={{ pointerEvents: 'none' }}>⬜ Pendiente</span></span>
                <span style={{ color: 'var(--color-text-secondary)' }}>Clic en una sesión para marcarla / desmarcarla · 💬 para apuntar un cambio, una molestia o lo que diga el cliente (y marcarlo como 🚨 problema si hay que resolverlo) · ✕ para quitarla · 🤖 debajo de una sesión de Harbiz: lo que toca cambiar la semana que viene, respóndelo al revisarla</span>
              </div>

              <div className="table-wrapper">
                <table className="registro-rapido-tabla">
                  <thead>
                    <tr>
                      <th>Cliente</th>
                      {DIAS_SEMANA.map((d) => <th key={d.id}>{d.label}</th>)}
                    </tr>
                  </thead>
                  <tbody>
                    {filtrados.map((cliente, index) => {
                      const registroSemana = seguimientos.find((s) => s.clienteNombre === cliente.Nombre && s.semana === semanaRegistro)
                      const dias = registroSemana?.dias || {}
                      const otros = compartidoCon(cliente)
                      const semPend = semanaPasadaPendiente(cliente)
                      // Contadores de los badges de los botones y del ⏳: van
                      // siempre por la semana que se está VIENDO (semanaRegistro),
                      // no por la actual, para que cuadren con lo que hay en la
                      // rejilla cuando se navega a una semana pasada.
                      const progresoTareas = progresoSemana(registroSemana)
                      const tareasPendientes = progresoTareas.total - progresoTareas.revisadas
                      const cambiosSinHacer = (registroSemana?.cambiosPendientes || []).filter((c) => !c.hecho).length
                      const semanaCerrada = revisionesSemanales.some((r) => r.clienteNombre === cliente.Nombre && r.semana === semanaRegistro && r.revisado)
                      // Solo para admin: de quién es el cliente. El técnico no lo
                      // necesita (todos los que ve son suyos), pero al supervisar
                      // "👥 Todos del equipo" es el dato que dice quién responde.
                      const responsables = trabajadoresDe(cliente)
                      return (
                        <tr key={`reg-${cliente.id || cliente.Nombre}-${index}`}>
                          <td className={`registro-rapido-cliente ${otros.length ? 'registro-rapido-compartido' : ''}`}>
                            <button
                              type="button"
                              className="registro-rapido-nombre"
                              onClick={() => abrirSeguimiento(cliente, registroOffset)}
                              title="Abrir seguimiento completo (resumen, cambios y cierre de semana)"
                            >
                              {cliente.Nombre || '—'}
                            </button>
                            {!semanaCerrada && (
                              <span className="semana-pendiente-badge" title="Semana sin revisar y cerrar todavía">⏳</span>
                            )}
                            {abiertosDe(cliente.Nombre) > 0 && (
                              <button
                                type="button"
                                className="problemas-abiertos-badge"
                                title="Problemas abiertos de este cliente — pulsa para ver qué le pasa y qué hemos hecho"
                                onClick={() => abrirSeguimiento(cliente, registroOffset, 'problemas')}
                              >
                                🚨 {abiertosDe(cliente.Nombre)}
                              </button>
                            )}
                            {porExplicarPorCliente[cliente.Nombre] > 0 && (
                              <button
                                type="button"
                                className="para-explicar-badge"
                                title="Cosas apuntadas la semana pasada para explicarle al cliente y que aún no están marcadas como explicadas — pulsa para verlas y marcarlas"
                                onClick={() => abrirSeguimiento(cliente, registroOffset)}
                              >
                                📣 {porExplicarPorCliente[cliente.Nombre]}
                              </button>
                            )}
                            {pendientesPropuestas(cliente.Nombre) > 0 && (
                              <span className="propuestas-pendientes-badge" title="Propuestas para la semana que viene sin responder (están debajo de cada sesión, botón 🤖)">
                                🤖 {pendientesPropuestas(cliente.Nombre)}
                              </span>
                            )}
                            {aManoPropuestas(cliente.Nombre) > 0 && (fallosPropuestas(cliente.Nombre) > 0 ? (
                              <span className="propuestas-pendientes-badge propuestas-fallo-badge" title="La rutina no pudo pasar algún cambio aceptado a Harbiz (superserie, sin sesión…): mira el ⚠️ debajo de la sesión, pásalo a mano y márcalo">
                                ⚠️ {aManoPropuestas(cliente.Nombre)}
                              </span>
                            ) : (
                              <span className="propuestas-pendientes-badge propuestas-amano-badge" title="Propuestas aceptadas que hay que pasar a Harbiz a mano (y marcar «Ya está en Harbiz» debajo de la sesión)">
                                ✍️ {aManoPropuestas(cliente.Nombre)}
                              </span>
                            ))}
                            {semPend && (
                              <button
                                type="button"
                                className="semana-pasada-badge"
                                // Aquí el badge NO abre el modal (que ya no deja tocar el
                                // día a día): lleva la propia rejilla a esa semana para
                                // poder terminarla, y luego se cierra desde el modal.
                                title="Una semana pasada quedó sin cerrar — pulsa para traer esa semana a la rejilla y terminarla"
                                onClick={() => { setRegistroOffset(offsetSemana(semPend)); cerrarAddCell() }}
                              >
                                ⚠️ Semana pasada
                              </button>
                            )}
                            {esAdmin && responsables.length > 0 && (
                              <div className="registro-rapido-responsable">{responsables.join(', ')}</div>
                            )}
                            {otros.length > 0 && (
                              <div className="registro-compartido-badge" title={`Cliente compartido — coordina con ${otros.join(', ')} quién lo revisa`}>
                                🤝 Compartido con {otros.join(', ')}
                              </div>
                            )}
                            {/* Las tres herramientas del cliente, aquí mismo: antes
                                estaban en la columna "Acciones" de la tabla que se
                                quitó, y son el único motivo real para salir de esta
                                rejilla. */}
                            <div className="registro-rapido-acciones">
                              <button type="button" className="row-action-btn" onClick={() => abrirSeguimiento(cliente, registroOffset)} title="Resumen de la semana, cambios y cierre">
                                📋
                                {tareasPendientes > 0 && (
                                  <span className="tareas-pendientes-badge" title={`${tareasPendientes} sesión${tareasPendientes === 1 ? '' : 'es'} sin marcar esta semana`}>
                                    {tareasPendientes}
                                  </span>
                                )}
                                {cambiosSinHacer > 0 && (
                                  <span className="cambios-pendientes-badge" title={`${cambiosSinHacer} cambio${cambiosSinHacer === 1 ? '' : 's'} sin marcar como hecho`}>
                                    {cambiosSinHacer}
                                  </span>
                                )}
                              </button>
                              <button type="button" className="row-action-btn" onClick={() => setValoracionCliente(cliente)} title="Valoración">📈</button>
                              <button type="button" className="row-action-btn" onClick={() => setFasesCliente(cliente)} title="Fases y objetivos">🎯</button>
                            </div>
                          </td>
                          {DIAS_SEMANA.map((d) => {
                            const tareas = dias[d.id]?.tareas || []
                            const cellKey = `${cliente.Nombre}|${d.id}`
                            // Los clientes hacen 3 sesiones al día como mucho, así
                            // que no dejamos añadir más de 3 por día (a petición
                            // de Raúl): al llegar a 3 desaparece el "＋ sesión".
                            const lleno = tareas.length >= 3
                            return (
                              <td key={d.id} className="registro-rapido-celda">
                                <div className="registro-rapido-celda-inner">
                                  {tareas.map((t, i) => {
                                    const notaKey = `${cliente.Nombre}|${d.id}|${i}`
                                    const problemaSesion = problemaDeSesion(problemas, cliente.Nombre, semanaRegistro, d.id, i)
                                    const problemaVivo = problemaSesion && esAbierto(problemaSesion)
                                    return (
                                    <div key={i} className="registro-rapido-sesion">
                                      {/* Chip + 💬 + ✕ como botones hermanos (no anidados:
                                          un <button> dentro de otro no es HTML válido). */}
                                      <div className="registro-rapido-chip-row">
                                        <button
                                          type="button"
                                          className={`registro-rapido-chip ${t.revisado ? 'registro-rapido-chip-hecho' : ''}`}
                                          onClick={() => toggleTareaRapida(cliente.Nombre, d.id, i)}
                                          title={[
                                            t.harbizId ? `Completado por el cliente en Harbiz${horaSesionHarbiz(t.harbizHechaEn) ? ` a las ${horaSesionHarbiz(t.harbizHechaEn)}` : ''}` : '',
                                            t.revisado ? 'Hecho — clic para desmarcar' : 'Clic para marcar hecho',
                                          ].filter(Boolean).join(' · ')}
                                        >
                                          {t.revisado ? '✅' : '⬜'} {t.harbizId && <span className="registro-rapido-chip-harbiz">🔗</span>}{t.texto}
                                        </button>
                                        <button
                                          type="button"
                                          className={`registro-rapido-chip-nota ${t.nota ? 'registro-rapido-chip-nota-llena' : ''}${problemaVivo ? ' registro-rapido-chip-nota-problema' : ''}`}
                                          onClick={() => abrirNota(cliente.Nombre, d.id, i, t.nota)}
                                          title={problemaVivo
                                            ? `Esta sesión tiene un problema abierto: ${problemaSesion.problema}`
                                            : (t.nota ? 'Editar la nota de esta sesión' : 'Añadir nota: cambio de ejercicio, molestia, comentario del cliente…')}
                                        >
                                          {problemaVivo ? '🚨' : '💬'}
                                        </button>
                                        <button
                                          type="button"
                                          className="registro-rapido-chip-del"
                                          onClick={() => removeTareaRapida(cliente.Nombre, d.id, i, t.harbizId)}
                                          title={t.harbizId ? 'Quitar esta sesión (no volverá a traerse de Harbiz)' : 'Quitar esta sesión'}
                                        >
                                          ✕
                                        </button>
                                      </div>
                                      {/* Lo que dejó escrito el cliente en Harbiz (solo lectura). */}
                                      <DetalleHarbiz detalle={t.harbizDetalle} />
                                      {/* Lo que toca cambiar la semana que viene por lo que
                                          ha apuntado en ESTA sesión; se responde aquí. */}
                                      {t.harbizId && (
                                        <PropuestasSesion
                                          propuestas={(propuestasRegistro.get(cliente.Nombre) || []).filter((p) => p.sesionId === t.harbizId)}
                                          respuestas={propuestasProgresion}
                                          aHarbiz={(p) => Boolean(vaAHarbiz(cliente.Nombre, p))}
                                          enSuperserie={(p) => enSuperserie(cliente.Nombre, p, propuestasProgresion)}
                                          onResponder={(p, estado, motivo, eleccion) => responderPropuesta(cliente.Nombre, p, estado, motivo, eleccion)}
                                          onResponderVarias={(items) => responderPropuestas(cliente.Nombre, items)}
                                          onDeshacer={deshacerPropuesta}
                                          onMarcarEnHarbiz={marcarEnHarbiz}
                                        />
                                      )}
                                      {notaCell === notaKey ? (
                                        <form
                                          className="registro-rapido-notaform"
                                          onSubmit={(e) => {
                                            e.preventDefault()
                                            setNotaTareaRapida(cliente.Nombre, d.id, i, notaTexto)
                                            if (notaEsProblema) abrirProblemaDesdeSesion(cliente.Nombre, d.id, i, t.texto, notaTexto)
                                            cerrarNota()
                                          }}
                                        >
                                          <textarea
                                            autoFocus
                                            rows={3}
                                            value={notaTexto}
                                            placeholder="Qué ha cambiado, molestias, lo que ha dicho por WhatsApp…"
                                            onChange={(e) => setNotaTexto(e.target.value)}
                                            onKeyDown={(e) => {
                                              // Enter guarda; Mayús+Enter hace salto de línea.
                                              if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); e.currentTarget.form.requestSubmit() }
                                              if (e.key === 'Escape') cerrarNota()
                                            }}
                                          />
                                          {/* El salto de "nota suelta" a "problema del cliente":
                                              marcándolo, esto deja de morir con la semana y pasa a
                                              tener ficha propia, donde se apunta qué hemos hecho
                                              para resolverlo. Si ya la tiene, se enlaza en vez de
                                              ofrecer abrir otra. */}
                                          {problemaSesion ? (
                                            <button
                                              type="button"
                                              className="registro-rapido-nota-problema-link"
                                              onClick={() => { cerrarNota(); abrirSeguimiento(cliente, registroOffset, 'problemas') }}
                                            >
                                              {problemaVivo ? '🚨 Problema abierto' : '✅ Problema resuelto'} — ver y apuntar qué hemos hecho →
                                            </button>
                                          ) : (
                                            <label className="registro-rapido-nota-problema">
                                              <input
                                                type="checkbox"
                                                checked={notaEsProblema}
                                                onChange={(e) => setNotaEsProblema(e.target.checked)}
                                              />
                                              🚨 Esto es un problema (se le abre ficha hasta que se resuelva)
                                            </label>
                                          )}
                                          <div className="registro-rapido-addform-btns">
                                            <button type="submit" className="registro-rapido-add-ok" title="Guardar nota">✓</button>
                                            <button type="button" className="registro-rapido-add-cancel" onClick={cerrarNota} title="Cancelar">✕</button>
                                          </div>
                                        </form>
                                      ) : t.nota ? (
                                        <button
                                          type="button"
                                          className="registro-rapido-nota"
                                          onClick={() => abrirNota(cliente.Nombre, d.id, i, t.nota)}
                                          title={t.nota}
                                        >
                                          {t.nota}
                                        </button>
                                      ) : null}
                                    </div>
                                    )
                                  })}
                                  {!lleno && addCell === cellKey && (
                                    <form
                                      className="registro-rapido-addform"
                                      onSubmit={(e) => {
                                        e.preventDefault()
                                        // Sin texto no se añade nada (evita sesiones vacías
                                        // si se pulsa ＋ o Enter por error).
                                        if (!addTexto.trim()) return
                                        addTareaRapida(cliente.Nombre, d.id, addTexto.trim())
                                        // El formulario se queda abierto para poder encadenar
                                        // las 2-3 sesiones del día sin volver a pulsar "＋ sesión".
                                        setAddTexto('')
                                      }}
                                    >
                                      <input
                                        autoFocus
                                        type="text"
                                        value={addTexto}
                                        placeholder="Escribe la sesión…"
                                        onChange={(e) => setAddTexto(e.target.value)}
                                      />
                                      <div className="registro-rapido-addform-btns">
                                        <button type="submit" className="registro-rapido-add-ok" title="Añadir sesión">＋</button>
                                        <button type="button" className="registro-rapido-add-cancel" onClick={cerrarAddCell} title="Cerrar">✕</button>
                                      </div>
                                    </form>
                                  )}
                                  {!lleno && addCell !== cellKey && (
                                    <button
                                      type="button"
                                      className="registro-rapido-add"
                                      onClick={() => { setAddCell(cellKey); setAddTexto('') }}
                                    >
                                      ＋ sesión
                                    </button>
                                  )}
                                </div>
                              </td>
                            )
                          })}
                        </tr>
                      )
                    })}
                    {filtrados.length === 0 && (
                      <tr><td colSpan={DIAS_SEMANA.length + 1} className="lead-log-empty">
                        {misClientes.length === 0 ? mensajeSinClientes : 'Sin resultados con ese filtro.'}
                      </td></tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </>
        )}

        {esAdmin && vista === 'pendientes' && (
          <PendientesSeguimiento
            pendientes={pendientes}
            totalClientes={misClientes.length}
            onAbrirSeguimiento={abrirSeguimientoEnSemana}
            onAbrirProblemas={(cliente) => abrirSeguimiento(cliente, 0, 'problemas')}
            onIrRegistro={irARegistroSemana}
            onIrContacto={irAContactoSemanal}
          />
        )}

        {esAdmin && vista === 'resumenes' && (
          <ResumenesSemanales
            clientes={misClientes}
            seguimientos={seguimientos}
            contactos={contactosSemanales}
            problemas={problemas}
            revisionesSemanales={revisionesSemanales}
            trabajadoresDe={trabajadoresDe}
            onAbrirSeguimiento={abrirSeguimientoEnSemana}
          />
        )}

        {(esAdmin || miPersona) && vista === 'propuestas' && (
          <PropuestasProgresion
            clientes={misClientes}
            todosLosClientes={clientes}
            sesionesHarbiz={sesionesHarbiz}
            respuestas={propuestasProgresion}
            onCambiarPropuestasCliente={cambiarPropuestasCliente}
            esAdmin={esAdmin}
            onIrSesiones={(cliente, offset) => {
              // Lleva a la rejilla, en esa semana y con el cliente buscado,
              // que es donde se responden.
              setRegistroOffset(offset)
              setSearch(cliente.Nombre)
              cerrarAddCell()
              setVista('registro')
            }}
          />
        )}

        {(esAdmin || miPersona) && vista === 'contacto' && (
          <div className="table-card">
            <div className="card-header">
              <div>
                <div className="card-title">Contacto semanal</div>
                <div className="card-subtitle">
                  Tres contactos por cliente y semana. Marca cada uno cuando lo hayas hecho; puedes moverte a semanas anteriores para completarlas.
                </div>
              </div>
            </div>
            <div className="contacto-semanal-panel">
              {misClientes.length === 0 ? (
                <p className="lead-log-empty">{mensajeSinClientes}</p>
              ) : (
                <ContactoSemanal
                  clientes={misClientes}
                  contactos={contactosSemanales}
                  setContactos={setContactosSemanales}
                  seguimientos={seguimientos}
                  setSeguimientos={setSeguimientos}
                />
              )}
            </div>
          </div>
        )}
      </main>

      {seguimientoCliente && (
        <SeguimientoCliente
          cliente={seguimientoCliente}
          seguimientos={seguimientos}
          sesionesHarbiz={sesionesHarbiz}
          clientes={clientes}
          setSeguimientos={setSeguimientos}
          valoraciones={valoraciones}
          objetivosClienteFase={objetivosClienteFase}
          revisionesSemanales={revisionesSemanales}
          setRevisionesSemanales={setRevisionesSemanales}
          contactosSemanales={contactosSemanales}
          problemas={problemas}
          setProblemas={setProblemas}
          propuestasProgresion={propuestasProgresion}
          miEmail={miEmail}
          miNombre={miIdentidad}
          weekOffsetInicial={seguimientoOffset}
          vistaInicial={seguimientoVista}
          onClose={() => { setSeguimientoCliente(null); setSeguimientoOffset(0); setSeguimientoVista('semana') }}
        />
      )}

      {valoracionCliente && (
        <ValoracionCliente
          cuestionariosPrevios={cuestionariosPrevios}
          cliente={valoracionCliente}
          valoraciones={valoraciones}
          setValoraciones={setValoraciones}
          objetivosClienteFase={objetivosClienteFase}
          onClose={() => setValoracionCliente(null)}
        />
      )}

      {fasesCliente && (
        <FasesObjetivos
          cliente={fasesCliente}
          objetivosClienteFase={objetivosClienteFase}
          setObjetivosClienteFase={setObjetivosClienteFase}
          valoraciones={valoraciones}
          onClose={() => setFasesCliente(null)}
        />
      )}
    </>
  )
}
