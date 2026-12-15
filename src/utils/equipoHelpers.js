// Lógica compartida de actividad/pago del equipo técnico, extraída de
// Equipo.jsx (vista de admin) para poder reutilizarla también en MiFicha.jsx
// (vista de auto-servicio del propio técnico) sin duplicar código.

const MESES_ES = {
  enero: 1, febrero: 2, marzo: 3, abril: 4, mayo: 5, junio: 6,
  julio: 7, agosto: 8, septiembre: 9, octubre: 10, noviembre: 11, diciembre: 12,
}

const NOMBRES_MES = [
  'enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio',
  'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre',
]

// Acepta fechas en formato ISO (2026-07-08) o en texto largo en español
// (7 de junio de 2026), que es como llegan los clientes sincronizados de Notion.
export function parseFechaFlexible(value) {
  if (!value) return null
  const iso = /^(\d{4})-(\d{2})-(\d{2})/.exec(value)
  if (iso) return new Date(Number(iso[1]), Number(iso[2]) - 1, Number(iso[3]))
  const esLarga = /^(\d{1,2}) de ([a-záéíóúñ]+) de (\d{4})/i.exec(value.trim())
  if (esLarga) {
    const mes = MESES_ES[esLarga[2].toLowerCase()]
    if (mes) return new Date(Number(esLarga[3]), mes - 1, Number(esLarga[1]))
  }
  return null
}

export function mesesEntreFechas(inicio, fin) {
  if (!inicio) return []
  const start = new Date(inicio.getFullYear(), inicio.getMonth(), 1)
  const limite = fin || new Date()
  const end = new Date(limite.getFullYear(), limite.getMonth(), 1)
  if (end < start) return []
  const meses = []
  let cursor = start
  let guard = 0
  while (cursor <= end && guard < 240) {
    meses.push(`${cursor.getFullYear()}-${String(cursor.getMonth() + 1).padStart(2, '0')}`)
    cursor = new Date(cursor.getFullYear(), cursor.getMonth() + 1, 1)
    guard += 1
  }
  return meses
}

export function mesActualISO() {
  return new Date().toISOString().slice(0, 7)
}

// Mes anterior a uno dado (2026-01 -> 2025-12).
export function mesAnteriorISO(mesKey) {
  const [y, m] = (mesKey || mesActualISO()).split('-').map(Number)
  const d = new Date(y, m - 2, 1)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}

// Al equipo se le paga A MES VENCIDO: lo trabajado en agosto se abona a
// principios de septiembre. Por eso el pago "en curso" no es el mes de hoy,
// sino el anterior — el único que ya está cerrado y se puede liquidar.
export function mesAPagarISO() {
  return mesAnteriorISO(mesActualISO())
}

export function mesLabel(mesKey) {
  const [y, m] = (mesKey || '').split('-')
  const nombre = NOMBRES_MES[Number(m) - 1]
  if (!nombre) return mesKey
  return `${nombre.charAt(0).toUpperCase()}${nombre.slice(1)} ${y}`
}

export function esBaja(cliente) {
  return (cliente['Estado del cliente'] || '').toUpperCase() === 'NO ACTIVO'
}

// Tarifa por cliente activo del equipo técnico, según volumen total asignado.
export function tarifaPorClientes(n) {
  if (n <= 20) return 30
  if (n <= 40) return 35
  return 40
}

// Clientes asignados a un técnico, tarifa actual y desglose mensual de pago
// derivado en vivo de las fechas de cada cliente.
//
// Las BAJAS (NO ACTIVO) conservan sus profesionales: siguen contando en el
// pago de los meses que se trabajaron, hasta el mes de su Fecha fin incluido.
// Antes se desasignaban y desaparecían también de los meses ya trabajados, así
// que el pago a mes vencido salía corto. Pero ya no son trabajo: fuera de
// `clientesAsignados`, que alimenta contacto, seguimiento y cierres.
export function actividadTecnico(persona, clientes) {
  const conHistoricos = clientes.filter((cliente) => {
    const asignados = cliente.Trabajadores || (cliente.Trabajador ? [cliente.Trabajador] : [])
    return asignados.includes(persona.nombre)
  })
  const clientesAsignados = conHistoricos.filter((c) => !esBaja(c))
  const activos = clientesAsignados.filter((c) => (c['Estado del cliente'] || '').toUpperCase() === 'ACTIVO')
  const tarifaActual = tarifaPorClientes(activos.length)
  const totalMes = activos.length * tarifaActual

  const clientesPorMes = {}
  // Los que no se pueden imputar a ningún mes porque les falta una fecha. Se
  // enseñan en Equipo: si no, el pago sale corto sin que se sepa por qué.
  const sinFechas = []
  const hoy = new Date()
  conHistoricos.forEach((cliente) => {
    const inicio = parseFechaFlexible(cliente['Fecha inicio'])
    const baja = esBaja(cliente)
    const finBaja = baja ? parseFechaFlexible(cliente['Fecha fin']) : null
    // Una baja sin Fecha fin no puede contar: lo haría para siempre.
    if (!inicio || (baja && !finBaja)) {
      sinFechas.push(cliente)
      return
    }
    // Nunca más allá de hoy, aunque la baja tenga una fecha fin futura.
    const fin = finBaja && finBaja < hoy ? finBaja : hoy
    mesesEntreFechas(inicio, fin).forEach((mes) => {
      clientesPorMes[mes] = [...(clientesPorMes[mes] || []), cliente]
    })
  })

  const historial = Object.keys(clientesPorMes)
    .sort((a, b) => b.localeCompare(a))
    .map((mes) => {
      const n = clientesPorMes[mes].length
      const tarifa = tarifaPorClientes(n)
      return { mes, clientes: n, tarifa, total: n * tarifa, listaClientes: clientesPorMes[mes] }
    })

  return { clientesAsignados, totalAsignados: clientesAsignados.length, activos: activos.length, tarifaActual, totalMes, historial, sinFechas }
}

// Resumen del seguimiento semanal (progreso de tareas revisadas de la
// semana actual, por cliente y agregado) para los clientes de un técnico.
//
// soloPersona (opcional): si se indica, revisionesRecientes solo incluye
// los registros hechos por esa persona exacta — a petición de Raúl, para
// que cada técnico vea únicamente lo que ha registrado él mismo (no lo
// que otro compañero haya registrado en un cliente que comparten), y
// para que el admin pueda ver el registro propio de cada técnico en su
// ficha sin mezclarlos entre sí.
export function seguimientoTecnico(clientesAsignados, seguimientos, helpers, soloPersona) {
  const { semanaActualISO, progresoSemana, ultimaRevisionCliente } = helpers
  const semanaActual = semanaActualISO()
  let totalTareas = 0
  let totalRevisadas = 0
  let ultimaRevisionGeneral = null

  const resumenClientes = clientesAsignados.map((cliente) => {
    const registroActual = seguimientos.find((s) => s.clienteNombre === cliente.Nombre && s.semana === semanaActual)
    const progreso = progresoSemana(registroActual)
    const ultima = ultimaRevisionCliente(seguimientos, cliente.Nombre)
    totalTareas += progreso.total
    totalRevisadas += progreso.revisadas
    if (ultima && (!ultimaRevisionGeneral || ultima > ultimaRevisionGeneral)) ultimaRevisionGeneral = ultima
    return { cliente, progreso, ultimaRevision: ultima }
  })

  const revisionesRecientes = clientesAsignados
    .flatMap((cliente) =>
      seguimientos
        .filter((s) => s.clienteNombre === cliente.Nombre)
        .flatMap((s) => (s.revisiones || []).map((r) => ({ ...r, clienteNombre: cliente.Nombre })))
    )
    .filter((r) => !soloPersona || r.persona === soloPersona)
    // registradoEn es el momento real en que se pulsó "Registrar" (para
    // ordenar bien); fecha (solo día) es el respaldo para registros
    // antiguos que todavía no lo tenían.
    .sort((a, b) => (b.registradoEn || b.fecha || '').localeCompare(a.registradoEn || a.fecha || ''))
    .slice(0, 15)

  return {
    resumenClientes,
    porcentajeGeneral: totalTareas > 0 ? Math.round((totalRevisadas / totalTareas) * 100) : null,
    ultimaRevisionGeneral,
    revisionesRecientes,
  }
}

// Progreso agregado del contacto semanal (3 checks por cliente) de la semana actual.
export function contactoTecnico(clientesAsignados, contactosSemanales, helpers) {
  const { semanaActualISO, progresoContacto } = helpers
  const semanaActual = semanaActualISO()
  let hechos = 0
  const total = clientesAsignados.length * 3
  clientesAsignados.forEach((cliente) => {
    const registro = contactosSemanales.find((c) => c.clienteNombre === cliente.Nombre && c.semana === semanaActual)
    hechos += progresoContacto(registro).hechos
  })
  return { hechos, total, porcentaje: total > 0 ? Math.round((hechos / total) * 100) : null }
}
