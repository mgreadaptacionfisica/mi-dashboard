import { useMemo, useState } from 'react'
import SERVICIOS from '../data/servicios'
import Recontactar from './Recontactar'
import CalendarioVentas from './CalendarioVentas'
import ResumenSemanalVentas from './ResumenSemanalVentas'
import EmbudoVentas from './EmbudoVentas'
import LeadsLeadmagnet from './LeadsLeadmagnet'
import { pestanaVentasInicial } from '../utils/leadmagnetLeads'
import { insertLeadRemote, updateLeadRemote, deleteLeadRemote, uploadInformePrellamada, getInformePrellamadaUrl } from '../lib/queries/ventas'
import { insertClienteRemote } from '../lib/queries/clientes'
import { insertFinanzaRemote } from '../lib/queries/finanzas'
import { construirComisionCobro } from '../utils/comisionesHelpers'
import { generarPlazosPorNumero, generarPlazosDesdeFecha } from '../lib/plazos'
import { calcularEmbudo, semaforo } from '../utils/embudoVentas'
import { enlaceOnboarding, onboardingDesdeVenta } from '../utils/contrato'
import ProtocoloLlamada, { GuionLlamada, MensajesWhatsApp } from './ProtocoloLlamada'
import { PASOS_PRELLAMADA, PASOS_SEGUIMIENTO, progresoPrellamada } from '../utils/protocoloLlamada'

const ETAPAS = [
  { id: 'agendada', label: 'Agendada', hint: 'Pre-llamada' },
  { id: 'realizada', label: 'Llamada realizada', hint: '¿Compró o no?' },
  { id: 'seguimiento', label: 'Seguimiento', hint: 'Objeciones / respuesta' },
  { id: 'ganada', label: 'Ganada', hint: 'Cerrada' },
  { id: 'perdida', label: 'Perdida', hint: 'Descartada' },
]

const RESULTADO_NO_REALIZADA = [
  { id: 'no_show', label: 'No show' },
  { id: 'cancelada', label: 'Cancelada' },
  { id: 'modificada', label: 'Modificada / reagendada' },
]

const initialLeadForm = {
  nombre: '',
  telefono: '',
  email: '',
  closer: '',
  fechaAgenda: '',
  horaAgenda: '',
  canalOrigen: '',
}

// De dónde llega el lead. Se guarda en `ventas.canal_origen` (migración 61).
const CANALES_ORIGEN = [
  { id: 'instagram', label: '📸 Instagram' },
  { id: 'whatsapp', label: '💬 WhatsApp' },
]

const initialVentaForm = {
  servicioId: SERVICIOS[0]?.id ?? '',
  otroNombre: '',
  tipoCliente: 'HIGH TICKET',
  importe: SERVICIOS[0]?.precio ?? '',
  formaPago: 'Stripe',
  tipoPago: 'unico',
  numPlazos: '3',
  fechaInicio: '',
  // Día en que se cierra la venta. Manda para el mes de la comisión del
  // closer y para el mes en que Finanzas contabiliza la reserva, así que se
  // deja editable: si la venta se registra con retraso (o justo al cambiar de
  // mes) hay que poder ponerle su fecha real, no la del día que se teclea.
  fechaCierre: '',
  conReserva: false,
  importeReserva: '',
  planFinanciado: '',
}

function todayISO() {
  return new Date().toISOString().slice(0, 10)
}

function addMonthsISO(fechaISO, meses) {
  if (!fechaISO || !meses) return ''
  const [y, m, d] = fechaISO.split('-').map(Number)
  const fecha = new Date(y, (m - 1) + meses, d)
  return fecha.toISOString().slice(0, 10)
}

function addDaysISO(fechaISO, dias) {
  const [y, m, d] = fechaISO.split('-').map(Number)
  const fecha = new Date(y, m - 1, d + dias)
  return fecha.toISOString().slice(0, 10)
}

// Resumen legible de la atribución que trae GHL (66_citas_ghl.sql), solo
// con lo que haya: "facebook / paid · Campaña hombro · Anuncio vídeo 3".
function textoAtribucion(atribucion) {
  if (!atribucion) return ''
  const fuente = [atribucion.fuente, atribucion.medio].filter(Boolean).join(' / ')
  return [fuente, atribucion.campana, atribucion.conjunto, atribucion.anuncio, atribucion.contenido]
    .filter(Boolean).join(' · ')
}

function LeadCard({ lead, onOpen }) {
  return (
    <button type="button" className="lead-card" onClick={onOpen}>
      <div className="lead-card-top">
        {lead.fechaAgenda && <span className="lead-date">{lead.fechaAgenda}{lead.horaAgenda ? ` · ${lead.horaAgenda}` : ''}</span>}
        {lead.canalOrigen && (
          <span className={`lead-tag lead-tag-${lead.canalOrigen}`}>
            {lead.canalOrigen === 'instagram' ? 'Instagram' : 'WhatsApp'}
          </span>
        )}
      </div>
      <p className="lead-name">{lead.nombre}</p>
      <p className="lead-closer">👤 {lead.closer || 'Sin closer'}</p>
      {lead.ghlCitaId && (
        <p className="lead-checks">📅 Desde GHL{lead.atribucion?.campana ? ` · ${lead.atribucion.campana}` : ''}</p>
      )}
      {lead.etapa === 'agendada' && (() => {
        const progreso = progresoPrellamada(lead)
        return (
          <p className="lead-checks">
            {progreso.siguiente ? `☑ Protocolo ${progreso.hechos}/${progreso.total} · Siguiente: ${progreso.siguiente.titulo}` : '✅ Protocolo pre-llamada completo'}
          </p>
        )
      })()}
      {lead.objeciones?.length > 0 && (
        <p className="lead-objections">⚠️ {lead.objeciones.length} objeción{lead.objeciones.length === 1 ? '' : 'es'}</p>
      )}
      {lead.grabacionUrl && (
        <p className="lead-checks">🎥 Grabación disponible</p>
      )}
    </button>
  )
}

// Enlace del onboarding sacado de la propia venta: la closer lo copia y lo
// pega por WhatsApp sin volver a teclear nada. Si el plan no es de 4 o 6
// meses (p. ej. el anual), la duración va vacía y la elige el cliente.
function BotonOnboardingVenta({ lead }) {
  const [copiado, setCopiado] = useState(false)
  const { ruta, variante, datos } = onboardingDesdeVenta(lead)
  const url = enlaceOnboarding(ruta, datos)
  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(url)
      setCopiado(true)
      setTimeout(() => setCopiado(false), 1800)
    } catch (e) {
      window.prompt('Copia el enlace:', url)
    }
  }
  return (
    <div className="lead-onboarding">
      <div>
        <strong>Onboarding {variante === 'premium' ? 'high ticket + contrato' : 'low ticket'}</strong>
        <span>Con su nombre{variante === 'premium' ? ' y las condiciones de esta venta' : ''} ya puestos. Revísalo con «Abrir» antes de mandarlo.</span>
      </div>
      <div className="lead-onboarding-botones">
        <button type="button" className="primary-action" onClick={copiar}>{copiado ? '✓ Copiado' : '📋 Copiar enlace'}</button>
        <a className="secondary-action" href={url} target="_blank" rel="noopener noreferrer">Abrir ↗</a>
      </div>
    </div>
  )
}

export default function Ventas({ ventas, setVentas, team, setClientes, setIngresosEmpresa, setGastosEmpresa, tarifasPasarela = [], recontactos, setRecontactos }) {
  // Normalmente abre en Pipeline; el aviso 🧲 del Dashboard la abre en Leadmagnets.
  const [activeTab, setActiveTab] = useState(() => pestanaVentasInicial('pipeline'))
  const [showNewLead, setShowNewLead] = useState(false)
  const [leadForm, setLeadForm] = useState(initialLeadForm)
  const [activeLeadId, setActiveLeadId] = useState(null)
  const [noteDraft, setNoteDraft] = useState('')
  const [objectionDraft, setObjectionDraft] = useState('')
  const [showVentaForm, setShowVentaForm] = useState(false)
  const [ventaForm, setVentaForm] = useState(initialVentaForm)
  const [showLostForm, setShowLostForm] = useState(false)
  const [lostReason, setLostReason] = useState('')
  const [showReagendar, setShowReagendar] = useState(false)
  const [reagendarForm, setReagendarForm] = useState({ fecha: '', hora: '' })
  const [showResultadoNoRealizada, setShowResultadoNoRealizada] = useState(false)
  const [resultadoDraft, setResultadoDraft] = useState('no_show')
  const [showElegirSeguimiento, setShowElegirSeguimiento] = useState(false)
  const [uploadingInforme, setUploadingInforme] = useState(false)

  // Antes exigía que "rol" fuera exactamente "Closer", así que a alguien con
  // rol "CEO / Closer" (ej. Raúl) no le salía en el desplegable de asignar
  // closer. Mismo criterio (substring, sin importar mayúsculas) que ya se usa
  // en Equipo.jsx para distinguir closers de técnicos.
  const closers = useMemo(
    () => (team?.ventas || []).filter((p) => (p.rol || '').toLowerCase().includes('closer')),
    [team]
  )
  const activeLead = useMemo(() => ventas.find((l) => l.id === activeLeadId) || null, [ventas, activeLeadId])

  // Números de arriba del Pipeline, de todo el histórico. La tasa de cierre
  // ya NO es ganadas ÷ (ganadas + perdidas): ahí contaban como "perdidas" los
  // no shows y cancelaciones que ni llegaron a la llamada, y bajaban el cierre
  // del closer por algo que pasa antes. Ahora sale del embudo (ver
  // utils/embudoVentas.js): cierre = compraron ÷ tuvieron la llamada, y los
  // plantones van a su propio número, la asistencia. El detalle por periodo y
  // por closer está en la pestaña 🩺 Embudo.
  const stats = useMemo(() => {
    const embudo = calcularEmbudo(ventas)
    return {
      activos: ventas.filter((l) => !['ganada', 'perdida'].includes(l.etapa)).length,
      ganadas: embudo.ganadas,
      perdidas: embudo.perdidasSinLlamada + embudo.perdidasConLlamada,
      perdidasSinLlamada: embudo.perdidasSinLlamada,
      perdidasConLlamada: embudo.perdidasConLlamada,
      asistencia: embudo.tasaAsistencia,
      asistenciaColor: semaforo(embudo.tasaAsistencia, 'asistencia', embudo.resueltosAsistencia),
      cierre: embudo.tasaCierre,
      cierreColor: semaforo(embudo.tasaCierre, 'cierre', embudo.asistieron),
      llamadasHechas: embudo.asistieron,
    }
  }, [ventas])

  const updateLead = (id, patch) => {
    setVentas((prev) => prev.map((l) => (l.id === id ? { ...l, ...patch } : l)))
    updateLeadRemote(id, patch)
  }

  const resetDetailUI = () => {
    setNoteDraft('')
    setObjectionDraft('')
    setShowVentaForm(false)
    setVentaForm(initialVentaForm)
    setShowLostForm(false)
    setLostReason('')
    setShowReagendar(false)
    setReagendarForm({ fecha: '', hora: '' })
    setShowResultadoNoRealizada(false)
    setResultadoDraft('no_show')
    setShowElegirSeguimiento(false)
  }

  const closeDetail = () => {
    setActiveLeadId(null)
    resetDetailUI()
  }

  // Elimina el lead entero del pipeline (no existía ninguna forma de
  // borrar, solo de crear y mover de etapa). Pide confirmación porque es
  // irreversible, igual que el resto de "eliminar" de la app (Manuales,
  // Equipo).
  const eliminarLead = () => {
    if (!activeLead) return
    if (!window.confirm(`¿Eliminar a "${activeLead.nombre}" del pipeline? Esta acción no se puede deshacer.`)) return
    const id = activeLead.id
    setVentas((prev) => prev.filter((l) => l.id !== id))
    deleteLeadRemote(id)
    closeDetail()
  }

  // Revierte el lead a la etapa en la que estaba justo antes del último
  // cambio (por si se marcó "llamada realizada", "compró"/"no compró", etc.
  // por error). Cada acción que avanza de etapa guarda primero la etapa
  // actual en etapaAnterior; aquí simplemente se vuelve a ella y se olvida,
  // para no encadenar varios "atrás" seguidos de forma confusa.
  const volverEtapaAnterior = () => {
    if (!activeLead?.etapaAnterior) return
    const patch = { etapa: activeLead.etapaAnterior, etapaAnterior: null }

    // Caso concreto: se marcó "llamada realizada" por error. Además de volver
    // a "agendada" hay que borrar el intento que se apuntó en el historial;
    // si no, esa llamada seguiría contando como realizada en el resumen
    // semanal para siempre. Se comprueba que el último registro sea
    // exactamente ese (misma fecha que la llamada de ahora y resultado
    // "realizada") para no tocar el historial al deshacer otras cosas —
    // volver de "ganada" a "realizada", por ejemplo, no debe borrar nada.
    const historial = activeLead.historialLlamadas || []
    const ultimo = historial[historial.length - 1]
    const deshaceLlamadaRealizada = activeLead.etapa === 'realizada'
      && activeLead.etapaAnterior === 'agendada'
      && activeLead.resultadoLlamada === 'realizada'
    if (deshaceLlamadaRealizada) {
      patch.resultadoLlamada = null
      if (ultimo && ultimo.fecha === activeLead.fechaAgenda && ultimo.resultado === 'realizada') {
        patch.historialLlamadas = historial.slice(0, -1)
      }
    }

    updateLead(activeLead.id, patch)
    resetDetailUI()
  }

  const handleCreateLead = (event) => {
    event.preventDefault()
    const nuevo = {
      id: `lead-${Date.now()}`,
      nombre: leadForm.nombre,
      telefono: leadForm.telefono,
      email: leadForm.email,
      closer: leadForm.closer,
      fechaAgenda: leadForm.fechaAgenda,
      horaAgenda: leadForm.horaAgenda,
      canalOrigen: leadForm.canalOrigen || null,
      preLlamada: { whatsapp: false, prellamada: false, recordatorio: false },
      resultadoLlamada: null,
      compraEnLlamada: null,
      etapa: 'agendada',
      objeciones: [],
      seguimiento: { realizado: false, contesta: null, compraTrasSeguimiento: null },
      notasSeguimiento: [],
      grabacionUrl: '',
      creadoEn: todayISO(),
    }
    setVentas((prev) => [nuevo, ...prev])
    insertLeadRemote(nuevo)
    setLeadForm(initialLeadForm)
    setShowNewLead(false)
  }

  const toggleCheck = (key) => {
    if (!activeLead) return
    updateLead(activeLead.id, {
      preLlamada: { ...activeLead.preLlamada, [key]: !activeLead.preLlamada?.[key] },
    })
  }

  // Pasos del seguimiento de 48 h (resumen, audio, pregunta cerrada…): viven
  // dentro del jsonb `seguimiento` para no necesitar columna nueva.
  const toggleSeguimientoPaso = (key) => {
    if (!activeLead) return
    const pasos = activeLead.seguimiento?.pasos || {}
    updateLead(activeLead.id, {
      seguimiento: { ...activeLead.seguimiento, pasos: { ...pasos, [key]: !pasos[key] } },
    })
  }

  // Apunta un intento de llamada en el historial del lead (ver la migración
  // 54_historial_llamadas_ventas.sql): para cuándo estaba puesta y en qué
  // quedó. Se guarda en el momento de marcar el resultado, ANTES de que un
  // reagendado sobrescriba `fechaAgenda` — que es justo lo que antes se
  // perdía y hacía que los no shows de una semana se borraran solos. El
  // resultado "en vivo" sigue en resultadoLlamada; esto es el histórico.
  const registrarIntento = (lead, resultado) => ([
    ...(lead.historialLlamadas || []),
    {
      fecha: lead.fechaAgenda || '',
      hora: lead.horaAgenda || '',
      resultado,
      registradoEn: new Date().toISOString(),
    },
  ])

  const marcarLlamadaRealizada = () => {
    if (!activeLead) return
    updateLead(activeLead.id, {
      etapa: 'realizada',
      etapaAnterior: activeLead.etapa,
      resultadoLlamada: 'realizada',
      historialLlamadas: registrarIntento(activeLead, 'realizada'),
    })
  }

  // "Modificada / reagendada" quiere decir que ya se ha hablado de una
  // nueva fecha en el momento, así que se pasa directo al formulario de
  // reagendar (comportamiento de siempre). "No show" y "Cancelada" son
  // más ambiguos — puede que la persona quiera una nueva hora ya mismo, o
  // puede que no responda y haya que insistir en unos días — así que ahí
  // se pregunta primero qué hacer (ver showElegirSeguimiento).
  const confirmarNoRealizada = () => {
    if (!activeLead) return
    updateLead(activeLead.id, {
      resultadoLlamada: resultadoDraft,
      historialLlamadas: registrarIntento(activeLead, resultadoDraft),
    })
    setShowResultadoNoRealizada(false)
    if (resultadoDraft === 'modificada') {
      setShowReagendar(true)
    } else {
      setShowElegirSeguimiento(true)
    }
  }

  const elegirReagendarAhora = () => {
    setShowElegirSeguimiento(false)
    setShowReagendar(true)
  }

  // Pasa el lead a "seguimiento" (en vez de reagendar ya) y lo deja listo
  // para aparecer en la pestaña Recontactar con un aviso a los 2 días —
  // mismo mecanismo que ya existe ahí (fechaContacto + fila "atrasado" en
  // rojo), solo que alimentado desde una llamada cancelada/no-show en vez
  // de un seguimiento manual.
  const pasarASeguimientoPorCancelacion = () => {
    if (!activeLead) return
    const motivoTexto = RESULTADO_NO_REALIZADA.find((r) => r.id === activeLead.resultadoLlamada)?.label || 'Llamada no realizada'
    updateLead(activeLead.id, {
      etapa: 'seguimiento',
      etapaAnterior: 'agendada',
      origenSeguimiento: 'reagendar',
      seguimiento: { realizado: false, contesta: null, compraTrasSeguimiento: null },
      recontacto: {
        canal: 'WhatsApp',
        contacto: activeLead.telefono || '',
        motivo: `${motivoTexto} — reagendar`,
        fechaContacto: addDaysISO(todayISO(), 2),
        contactado: false,
        respondido: null,
        comprado: null,
      },
    })
    setShowElegirSeguimiento(false)
  }

  const confirmarReagendar = (event) => {
    event.preventDefault()
    if (!activeLead) return
    updateLead(activeLead.id, {
      fechaAgenda: reagendarForm.fecha || activeLead.fechaAgenda,
      horaAgenda: reagendarForm.hora || activeLead.horaAgenda,
      resultadoLlamada: null,
      origenSeguimiento: null,
      etapa: 'agendada',
    })
    setShowReagendar(false)
    setReagendarForm({ fecha: '', hora: '' })
  }

  // No quiso reagendar tras la llamada cancelada/no-show (a diferencia de
  // "No compró tras seguimiento", que es el motivo cuando sí se llegó a
  // dar la llamada). Un clic, igual que setCompraTrasSeguimiento(false).
  const marcarNoReagenda = () => {
    if (!activeLead) return
    updateLead(activeLead.id, {
      etapa: 'perdida',
      etapaAnterior: activeLead.etapa,
      motivoPerdida: 'No quiso reagendar tras cancelación',
    })
  }

  // Abre el formulario de venta con la fecha de cierre de hoy ya rellena (el
  // caso normal), pero dejando que se pueda cambiar antes de confirmar.
  const abrirFormularioVenta = () => {
    setVentaForm((prev) => ({ ...prev, fechaCierre: prev.fechaCierre || todayISO() }))
    setShowVentaForm(true)
  }

  const marcarCompraEnLlamada = (compro) => {
    if (!activeLead) return
    if (compro) {
      abrirFormularioVenta()
    } else {
      updateLead(activeLead.id, { compraEnLlamada: false, etapa: 'seguimiento', etapaAnterior: activeLead.etapa, origenSeguimiento: null })
    }
  }

  const addObjection = () => {
    if (!objectionDraft.trim() || !activeLead) return
    updateLead(activeLead.id, {
      objeciones: [...(activeLead.objeciones || []), { fecha: todayISO(), texto: objectionDraft.trim() }],
    })
    setObjectionDraft('')
  }

  const addSeguimiento = () => {
    if (!noteDraft.trim() || !activeLead) return
    updateLead(activeLead.id, {
      notasSeguimiento: [...(activeLead.notasSeguimiento || []), { fecha: todayISO(), nota: noteDraft.trim() }],
      seguimiento: { ...activeLead.seguimiento, realizado: true },
    })
    setNoteDraft('')
  }

  // Fecha de seguimiento/recontacto directamente desde la ficha del lead (a
  // petición de Raúl): al ponerla aquí ya aparece en la pestaña 🔁 Recontactar
  // con esa fecha, sin tener que ir allí a rellenarla. Se guarda dentro del
  // objeto recontacto del lead (el mismo que lee Recontactar.jsx), rellenando
  // por defecto canal WhatsApp y el teléfono del lead como contacto.
  const setFechaSeguimiento = (fecha) => {
    if (!activeLead) return
    const base = {
      canal: 'WhatsApp', contacto: activeLead.telefono || '', motivo: '',
      fechaContacto: '', contactado: false, respondido: null, comprado: null,
      ...(activeLead.recontacto || {}),
    }
    updateLead(activeLead.id, { recontacto: { ...base, fechaContacto: fecha || '' } })
  }

  const setContesta = (valor) => {
    if (!activeLead) return
    updateLead(activeLead.id, { seguimiento: { ...activeLead.seguimiento, contesta: valor, compraTrasSeguimiento: valor ? activeLead.seguimiento?.compraTrasSeguimiento : null } })
  }

  const setCompraTrasSeguimiento = (compro) => {
    if (!activeLead) return
    if (compro) {
      abrirFormularioVenta()
    } else {
      updateLead(activeLead.id, {
        seguimiento: { ...activeLead.seguimiento, compraTrasSeguimiento: false },
        etapa: 'perdida',
        etapaAnterior: activeLead.etapa,
        motivoPerdida: 'No compró tras seguimiento',
      })
    }
  }

  const handleServicioChange = (id) => {
    const encontrado = SERVICIOS.find((s) => s.id === id)
    setVentaForm((prev) => ({
      ...prev,
      servicioId: id,
      importe: encontrado ? encontrado.precio : prev.importe,
    }))
  }

  const confirmarVenta = (event) => {
    event.preventDefault()
    if (!activeLead) return

    const servicioSeleccionado = SERVICIOS.find((s) => s.id === ventaForm.servicioId)
    const servicioNombre = ventaForm.servicioId === 'otro'
      ? (ventaForm.otroNombre.trim() || 'Servicio personalizado')
      : (servicioSeleccionado?.nombre || '')
    const importeNum = Number(ventaForm.importe) || 0
    const pagoLabel = ventaForm.tipoPago === 'unico' ? 'PAGO ÚNICO'
      : ventaForm.tipoPago === 'financiado' ? 'FINANCIADO (HOTMART)'
      : `${ventaForm.numPlazos} PLAZOS`
    const fechaInicio = ventaForm.fechaInicio || todayISO()
    // Fecha real del cierre: la elegida en el formulario y, si se deja vacía,
    // hoy (que era el comportamiento de siempre).
    const fechaCierre = ventaForm.fechaCierre || todayISO()
    const meses = ventaForm.servicioId === 'otro' ? 0 : (servicioSeleccionado?.meses || 0)
    const fechaFin = addMonthsISO(fechaInicio, meses)
    const numPlazosNum = ventaForm.tipoPago === 'plazos' ? Number(ventaForm.numPlazos) : 1
    // Reserva: si está marcada, se paga ese importe ahora (ya cobrado) y el
    // RESTO del programa (total - reserva) es lo que se fracciona en el
    // número de plazos elegido.
    const reservaNum = ventaForm.conReserva ? (Number(ventaForm.importeReserva) || 0) : 0
    const restoAFraccionar = reservaNum > 0 ? importeNum - reservaNum : importeNum
    const importePorPlazo = numPlazosNum > 0 ? Math.round((restoAFraccionar / numPlazosNum) * 100) / 100 : restoAFraccionar

    // Plan de cobro (Plazos): si hay reserva, primero un plazo "Reserva" ya
    // pagado, y detrás el resto en 1 (pago único) o N plazos, con fechas a
    // partir de la fecha de inicio. Sin reserva, se mantiene el comportamiento
    // de siempre (plazos desde hoy).
    let plazosFinal
    if (reservaNum > 0) {
      const plazoReserva = { numero: 1, importe: reservaNum, fecha: fechaInicio, pagado: true, fechaPago: fechaCierre, concepto: 'Reserva' }
      const resto = generarPlazosDesdeFecha(numPlazosNum, restoAFraccionar, fechaInicio)
        .map((p, i) => ({ ...p, numero: i + 2 }))
      plazosFinal = [plazoReserva, ...resto]
    } else {
      plazosFinal = generarPlazosPorNumero(numPlazosNum, importeNum)
    }

    // Financiado (Hotmart/seQura): se trata como un cobro único (Hotmart te
    // adelanta el grueso y libera el resto después — eso lo refleja la
    // comisión de pasarela con su nota de reserva de seguridad, no 12 cobros
    // mensuales que en realidad no recibes). Se marca el concepto del cobro
    // con "Financiado" y el plan del cliente, solo como referencia.
    if (ventaForm.tipoPago === 'financiado') {
      const etiqueta = `Financiado (Hotmart)${ventaForm.planFinanciado.trim() ? ' — ' + ventaForm.planFinanciado.trim() : ''}`
      plazosFinal = plazosFinal.map((p) => (p.concepto === 'Reserva' ? p : { ...p, concepto: etiqueta }))
    }

    const nuevoCliente = {
      // Sin id no había forma de guardar el cliente en Supabase
      // (insertClienteRemote exige cliente.id): la venta se quedaba solo en
      // memoria del navegador y desaparecía al refrescar, igual que pasó
      // antes con los leads de Ventas.
      id: `cliente-${Date.now()}`,
      Nombre: activeLead.nombre,
      Email: activeLead.email,
      'Tipo de cliente': ventaForm.tipoCliente,
      'Servicio contratado': servicioNombre,
      // Con reserva todavía no es cliente: entra como RESERVA (sección aparte
      // en Clientes, fuera de Seguimiento y del equipo) y pasa a ACTIVO al
      // cobrar el primer pago después de la reserva (CobrosPendientes).
      'Estado del cliente': reservaNum > 0 ? 'RESERVA' : 'ACTIVO',
      'Forma de pago': ventaForm.formaPago,
      Pago: pagoLabel,
      'Primer pago': importePorPlazo,
      'Segundo pago': ventaForm.tipoPago === 'plazos' && numPlazosNum >= 2 ? importePorPlazo : '',
      'Tercer pago': ventaForm.tipoPago === 'plazos' && numPlazosNum >= 3 ? importePorPlazo : '',
      'Fecha primer pago': fechaInicio,
      'Fecha segundo pago': ventaForm.tipoPago === 'plazos' && numPlazosNum >= 2 ? addMonthsISO(fechaInicio, 1) : '',
      'Fecha tercer pago': ventaForm.tipoPago === 'plazos' && numPlazosNum >= 3 ? addMonthsISO(fechaInicio, 2) : '',
      Renueva: 'No',
      Drive: '',
      Trabajadores: [],
      'Fecha inicio': fechaInicio,
      'Fecha fin': fechaFin,
      Teléfono: activeLead.telefono,
      // Trazabilidad del origen de la venta (no forma parte del CSV original de Notion).
      Closer: activeLead.closer || '',
      'Importe total': importeNum,
      'Nº de plazos': numPlazosNum,
      'Lead origen': activeLead.id,
      // Plan de cobro real que usa Clientes > Cobros pendientes (antes no
      // se generaba aquí, así que una venta cerrada desde el pipeline nunca
      // aparecía como cobro pendiente ni generaba el ingreso automático en
      // Finanzas > Ingresos empresa).
      Plazos: plazosFinal,
    }

    if (typeof setClientes === 'function') {
      setClientes((prev) => [nuevoCliente, ...prev])
    }
    insertClienteRemote(nuevoCliente)

    // Reserva ya pagada: se registra como ingreso en Finanzas (empresa) al
    // momento, con el mismo esquema (id determinista + comisión de pasarela)
    // que usa Cobros pendientes al marcar un plazo cobrado — así se puede
    // deshacer desde ahí sin dejar restos.
    if (reservaNum > 0 && typeof setIngresosEmpresa === 'function') {
      // Se imputa al día del cierre (no al de hoy) para que el ingreso caiga en
      // el mes que toca aunque la venta se registre con retraso.
      const hoy = fechaCierre
      const idBase = `fin-plazo-${nuevoCliente.id}-1`
      const tarifa = tarifasPasarela.find((t) => t.id === ventaForm.formaPago)
      const { gasto, notaReserva } = construirComisionCobro({ idBase, fecha: hoy, importeBruto: reservaNum, tarifa })
      const ingreso = {
        id: idBase,
        fecha: hoy,
        concepto: `Reserva — ${activeLead.nombre}${servicioNombre ? ' · ' + servicioNombre : ''}`,
        importe: reservaNum,
        notas: ['Reserva cobrada al cerrar la venta', notaReserva].filter(Boolean).join(' — '),
        origen: 'cobro_cliente',
        clienteId: nuevoCliente.id,
        plazoNumero: 1,
      }
      setIngresosEmpresa((prev) => [ingreso, ...prev])
      insertFinanzaRemote('ingresos_empresa', ingreso)
      if (gasto && typeof setGastosEmpresa === 'function') {
        setGastosEmpresa((prev) => [gasto, ...prev])
        insertFinanzaRemote('gastos_empresa', gasto)
      }
    }

    updateLead(activeLead.id, {
      etapa: 'ganada',
      etapaAnterior: activeLead.etapa,
      compraEnLlamada: activeLead.etapa === 'realizada' ? true : activeLead.compraEnLlamada,
      venta: {
        servicio: servicioNombre,
        importe: importeNum,
        tipoPago: ventaForm.tipoPago,
        numPlazos: ventaForm.tipoPago === 'plazos' ? Number(ventaForm.numPlazos) : null,
        planFinanciado: ventaForm.tipoPago === 'financiado' ? ventaForm.planFinanciado.trim() : null,
        formaPago: ventaForm.formaPago,
        fechaCierre,
        // Para sacar el enlace del onboarding con las condiciones ya puestas
        // (onboardingDesdeVenta en utils/contrato.js).
        servicioId: ventaForm.servicioId,
        tipoCliente: ventaForm.tipoCliente,
        importeReserva: ventaForm.conReserva ? (Number(ventaForm.importeReserva) || 0) : 0,
      },
    })

    setShowVentaForm(false)
    setVentaForm(initialVentaForm)
  }

  const handleInformeUpload = async (event) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file || !activeLead) return
    setUploadingInforme(true)
    const path = await uploadInformePrellamada(activeLead.id, file)
    setUploadingInforme(false)
    if (path) updateLead(activeLead.id, { informePrellamadaPath: path })
  }

  const handleVerInforme = async () => {
    if (!activeLead?.informePrellamadaPath) return
    const url = await getInformePrellamadaUrl(activeLead.informePrellamadaPath)
    if (url) window.open(url, '_blank', 'noopener,noreferrer')
  }

  const confirmarPerdida = (event) => {
    event.preventDefault()
    if (!activeLead) return
    updateLead(activeLead.id, { etapa: 'perdida', etapaAnterior: activeLead.etapa, motivoPerdida: lostReason || 'Sin motivo especificado' })
    setShowLostForm(false)
    setLostReason('')
  }

  return (
    <>
      <header className="topbar">
        <div>
          <div className="topbar-title">Ventas</div>
          <div className="topbar-subtitle">
            {activeTab === 'pipeline' && 'Pipeline comercial: de la llamada al cliente'}
            {activeTab === 'recontactar' && 'Personas a las que hay que volver a contactar'}
            {activeTab === 'calendario' && 'Llamadas agendadas, por mes o por semana'}
            {activeTab === 'resumen' && 'Cómo ha ido la semana: llamadas, cierres y dinero'}
            {activeTab === 'embudo' && 'Dónde se pierde la venta: asistencia, cierre y seguimiento'}
            {activeTab === 'leadmagnets' && 'Quién ha dejado sus datos en un leadmagnet (aún sin llamada)'}
          </div>
        </div>
        <div className="topbar-right">
          {activeTab === 'pipeline' && (
            <button className="add-client-btn" onClick={() => setShowNewLead(true)}>＋ Nuevo lead</button>
          )}
        </div>
      </header>

      <main className="page-content">
        <div className="tabs-bar">
          <button
            type="button"
            className={`tab-btn ${activeTab === 'pipeline' ? 'tab-btn-active' : ''}`}
            onClick={() => setActiveTab('pipeline')}
          >
            📞 Pipeline
          </button>
          <button
            type="button"
            className={`tab-btn ${activeTab === 'recontactar' ? 'tab-btn-active' : ''}`}
            onClick={() => setActiveTab('recontactar')}
          >
            🔁 Recontactar
          </button>
          <button
            type="button"
            className={`tab-btn ${activeTab === 'calendario' ? 'tab-btn-active' : ''}`}
            onClick={() => setActiveTab('calendario')}
          >
            🗓️ Calendario
          </button>
          <button
            type="button"
            className={`tab-btn ${activeTab === 'resumen' ? 'tab-btn-active' : ''}`}
            onClick={() => setActiveTab('resumen')}
          >
            📈 Resumen semanal
          </button>
          <button
            type="button"
            className={`tab-btn ${activeTab === 'embudo' ? 'tab-btn-active' : ''}`}
            onClick={() => setActiveTab('embudo')}
          >
            🩺 Embudo
          </button>
          <button
            type="button"
            className={`tab-btn ${activeTab === 'leadmagnets' ? 'tab-btn-active' : ''}`}
            onClick={() => setActiveTab('leadmagnets')}
          >
            🧲 Leadmagnets
          </button>
        </div>

        {activeTab === 'recontactar' && (
          <Recontactar
            ventas={ventas}
            setVentas={setVentas}
            recontactos={recontactos}
            setRecontactos={setRecontactos}
            onAbrirLead={(leadId) => { setActiveTab('pipeline'); setActiveLeadId(leadId) }}
          />
        )}

        {activeTab === 'calendario' && (
          <CalendarioVentas
            ventas={ventas}
            onAbrirLead={(leadId) => { setActiveTab('pipeline'); setActiveLeadId(leadId) }}
          />
        )}

        {activeTab === 'resumen' && (
          <ResumenSemanalVentas
            ventas={ventas}
            onAbrirLead={(leadId) => { setActiveTab('pipeline'); setActiveLeadId(leadId) }}
          />
        )}

        {activeTab === 'embudo' && (
          <EmbudoVentas
            ventas={ventas}
            onAbrirLead={(leadId) => { setActiveTab('pipeline'); setActiveLeadId(leadId) }}
          />
        )}

        {activeTab === 'leadmagnets' && (
          <LeadsLeadmagnet
            ventas={ventas}
            // Abre el «＋ Nuevo lead» de siempre con sus datos ya puestos: la
            // closer solo añade día y hora de la llamada.
            onPasarAPipeline={(l) => {
              setLeadForm({ ...initialLeadForm, nombre: l.nombre, telefono: l.telefono, email: l.email })
              setActiveTab('pipeline')
              setShowNewLead(true)
            }}
          />
        )}

        {activeTab === 'pipeline' && (
          <>
        <div className="closer-manual-banner">
          <div>
            <p className="closer-manual-title">📄 Manual del Closer</p>
            <p className="closer-manual-desc">Protocolo pre-llamada, casos de éxito, guion de la llamada, tarifas y manejo de objeciones.</p>
          </div>
          <a
            className="primary-action"
            href="/manual-closer-mg.pdf"
            target="_blank"
            rel="noopener noreferrer"
          >
            Ver / descargar PDF
          </a>
        </div>

        <div className="kpi-grid">
          <div className="kpi-card">
            <div className="kpi-card-header">
              <span className="kpi-card-label">En proceso</span>
              <div className="kpi-icon" style={{ background: 'linear-gradient(135deg, #dbeafe, #bfdbfe)' }}>📞</div>
            </div>
            <div className="kpi-card-value">{stats.activos}</div>
          </div>
          <div className="kpi-card">
            <div className="kpi-card-header">
              <span className="kpi-card-label">Ganadas</span>
              <div className="kpi-icon" style={{ background: 'linear-gradient(135deg, #d1fae5, #a7f3d0)' }}>✅</div>
            </div>
            <div className="kpi-card-value">{stats.ganadas}</div>
          </div>
          <div className="kpi-card">
            <div className="kpi-card-header">
              <span className="kpi-card-label">Perdidas</span>
              <div className="kpi-icon" style={{ background: 'linear-gradient(135deg, #fee2e2, #fecaca)' }}>✖️</div>
            </div>
            <div className="kpi-card-value">{stats.perdidas}</div>
            <div className="kpi-card-delta kpi-delta-nota">{stats.perdidasSinLlamada} sin llegar a la llamada · {stats.perdidasConLlamada} tras la llamada</div>
          </div>
          <div className="kpi-card">
            <div className="kpi-card-header">
              <span className="kpi-card-label">Asistencia</span>
              <div className="kpi-icon" style={{ background: 'linear-gradient(135deg, #dbeafe, #bfdbfe)' }}>🙋</div>
            </div>
            <div className="kpi-card-value"><span className={`embudo-texto-${stats.asistenciaColor}`}>{stats.asistencia === null ? '—' : `${stats.asistencia}%`}</span></div>
            <div className="kpi-card-delta kpi-delta-nota">de los que agendan, vienen a la llamada</div>
          </div>
          <div className="kpi-card">
            <div className="kpi-card-header">
              <span className="kpi-card-label">Tasa de cierre</span>
              <div className="kpi-icon" style={{ background: 'linear-gradient(135deg, #ede9fe, #ddd6fe)' }}>📈</div>
            </div>
            <div className="kpi-card-value"><span className={`embudo-texto-${stats.cierreColor}`}>{stats.cierre === null ? '—' : `${stats.cierre}%`}</span></div>
            <div className="kpi-card-delta kpi-delta-nota">compran de {stats.llamadasHechas} llamadas hechas · <button type="button" className="tabla-link-btn" onClick={() => setActiveTab('embudo')}>ver embudo →</button></div>
          </div>
        </div>

        <div className="pipeline-board">
          {ETAPAS.map((etapa) => (
            <div key={etapa.id} className="pipeline-column">
              <div className="pipeline-column-header">
                <span>{etapa.label}</span>
                <span className="pipeline-count">{ventas.filter((l) => l.etapa === etapa.id).length}</span>
              </div>
              <p className="pipeline-column-hint">{etapa.hint}</p>
              <div className="pipeline-column-body">
                {ventas.filter((l) => l.etapa === etapa.id).map((lead) => (
                  <LeadCard key={lead.id} lead={lead} onOpen={() => setActiveLeadId(lead.id)} />
                ))}
              </div>
            </div>
          ))}
        </div>
        </>
        )}
      </main>

      {showNewLead && (
        <div className="client-modal-overlay" onClick={() => setShowNewLead(false)}>
          <div className="client-modal" onClick={(e) => e.stopPropagation()}>
            <div className="card-header">
              <div>
                <div className="card-title">Nuevo lead</div>
                <div className="card-subtitle">Añade una persona al pipeline de ventas</div>
              </div>
              <button className="close-modal-btn" onClick={() => setShowNewLead(false)}>✕</button>
            </div>
            <form className="modal-form" onSubmit={handleCreateLead}>
              <input required placeholder="Nombre" value={leadForm.nombre}
                onChange={(e) => setLeadForm({ ...leadForm, nombre: e.target.value })} />
              <input placeholder="Teléfono" value={leadForm.telefono}
                onChange={(e) => setLeadForm({ ...leadForm, telefono: e.target.value })} />
              <input type="email" placeholder="Email" value={leadForm.email}
                onChange={(e) => setLeadForm({ ...leadForm, email: e.target.value })} />
              <select value={leadForm.closer} onChange={(e) => setLeadForm({ ...leadForm, closer: e.target.value })}>
                <option value="">Closer sin asignar</option>
                {closers.map((c) => <option key={c.nombre} value={c.nombre}>{c.nombre}</option>)}
              </select>
              <div className="lead-detail-row" style={{ gridTemplateColumns: '1fr 1fr' }}>
                <input type="date" value={leadForm.fechaAgenda}
                  onChange={(e) => setLeadForm({ ...leadForm, fechaAgenda: e.target.value })} />
                <input type="time" value={leadForm.horaAgenda}
                  onChange={(e) => setLeadForm({ ...leadForm, horaAgenda: e.target.value })} />
              </div>
              <div>
                <label className="lead-detail-label">¿De dónde viene?</label>
                <div className="lead-detail-actions">
                  {CANALES_ORIGEN.map((c) => (
                    <button key={c.id} type="button"
                      className={leadForm.canalOrigen === c.id ? 'primary-action' : 'secondary-action'}
                      onClick={() => setLeadForm({ ...leadForm, canalOrigen: leadForm.canalOrigen === c.id ? '' : c.id })}>
                      {c.label}
                    </button>
                  ))}
                </div>
              </div>
              <div className="modal-actions">
                <button type="button" className="secondary-action" onClick={() => setShowNewLead(false)}>Cancelar</button>
                <button type="submit" className="primary-action">Crear lead</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {activeLead && (
        <div className="client-modal-overlay" onClick={closeDetail}>
          <div className="client-modal lead-detail-modal" onClick={(e) => e.stopPropagation()}>
            <div className="card-header">
              <div>
                <div className="card-title">{activeLead.nombre}</div>
                <div className="card-subtitle">
                  {activeLead.telefono || 'Sin teléfono'} · {activeLead.email || 'Sin email'}
                </div>
              </div>
              <div className="lead-detail-actions" style={{ gap: 8 }}>
                <button type="button" className="danger-action" onClick={eliminarLead}>🗑 Eliminar lead</button>
                <button className="close-modal-btn" onClick={closeDetail}>✕</button>
              </div>
            </div>

            <div className="lead-detail-body">
              <div className="lead-detail-row lead-detail-row-4">
                <div>
                  <label className="lead-detail-label">Closer</label>
                  <select value={activeLead.closer} onChange={(e) => updateLead(activeLead.id, { closer: e.target.value })}>
                    <option value="">Sin asignar</option>
                    {closers.map((c) => <option key={c.nombre} value={c.nombre}>{c.nombre}</option>)}
                  </select>
                </div>
                <div>
                  <label className="lead-detail-label">Día de agenda</label>
                  <input type="date" value={activeLead.fechaAgenda || ''}
                    onChange={(e) => updateLead(activeLead.id, { fechaAgenda: e.target.value })} />
                </div>
                <div>
                  <label className="lead-detail-label">Hora de agenda</label>
                  <input type="time" value={activeLead.horaAgenda || ''}
                    onChange={(e) => updateLead(activeLead.id, { horaAgenda: e.target.value })} />
                </div>
                <div>
                  <label className="lead-detail-label">Viene de</label>
                  <select value={activeLead.canalOrigen || ''}
                    onChange={(e) => updateLead(activeLead.id, { canalOrigen: e.target.value || null })}>
                    <option value="">Sin indicar</option>
                    {CANALES_ORIGEN.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
                  </select>
                </div>
              </div>

              {(activeLead.ghlCitaId || activeLead.atribucion) && (
                <div>
                  <label className="lead-detail-label">📅 Reservó en el calendario de GHL · de dónde vino</label>
                  <p className="lead-checks">{textoAtribucion(activeLead.atribucion) || 'GHL no trae la fuente (entró sin UTMs ni anuncio).'}</p>
                </div>
              )}

              <div className="lead-detail-row" style={{ gridTemplateColumns: activeLead.etapaAnterior && activeLead.etapa !== 'ganada' ? '1fr auto' : '1fr' }}>
                <span className="status-pill status-activo">{ETAPAS.find((e) => e.id === activeLead.etapa)?.label}</span>
                {activeLead.etapaAnterior && activeLead.etapa !== 'ganada' && (
                  <button type="button" className="secondary-action" onClick={volverEtapaAnterior}>
                    ⬅ Volver a "{ETAPAS.find((e) => e.id === activeLead.etapaAnterior)?.label}"
                  </button>
                )}
              </div>

              {activeLead.etapa === 'agendada' && (
                <div>
                  <label className="lead-detail-label">🔗 Enlace de la llamada{activeLead.ghlCitaId ? ' (llega solo de GHL)' : ''}</label>
                  <div className="lead-detail-actions">
                    <input
                      type="url"
                      placeholder="Enlace de Meet / Zoom (lo usan los mensajes del protocolo)"
                      value={activeLead.enlaceLlamada || ''}
                      onChange={(e) => updateLead(activeLead.id, { enlaceLlamada: e.target.value })}
                      style={{ flex: 1 }}
                    />
                    {activeLead.enlaceLlamada && (
                      <a className="secondary-action" href={activeLead.enlaceLlamada} target="_blank" rel="noreferrer">Abrir ↗</a>
                    )}
                  </div>
                </div>
              )}

              <div>
                <label className="lead-detail-label">📄 Informe prellamada (ZeroChats, Calendly...)</label>
                <div className="lead-detail-actions">
                  {activeLead.informePrellamadaPath && (
                    <button type="button" className="secondary-action" onClick={handleVerInforme}>Ver informe</button>
                  )}
                  <label className="secondary-action" style={{ cursor: 'pointer' }}>
                    {uploadingInforme ? 'Subiendo…' : (activeLead.informePrellamadaPath ? 'Reemplazar PDF' : 'Subir PDF')}
                    <input
                      type="file"
                      accept="application/pdf"
                      disabled={uploadingInforme}
                      onChange={handleInformeUpload}
                      style={{ display: 'none' }}
                    />
                  </label>
                </div>
              </div>

              {activeLead.etapa !== 'agendada' && (
                <div>
                  <label className="lead-detail-label">🎥 Grabación de la llamada</label>
                  <input
                    type="url"
                    placeholder="Enlace a la grabación (Drive, Loom, Zoom...)"
                    value={activeLead.grabacionUrl || ''}
                    onChange={(e) => updateLead(activeLead.id, { grabacionUrl: e.target.value })}
                  />
                </div>
              )}

              {/* ---- Etapa: Agendada ---- */}
              {activeLead.etapa === 'agendada' && !showReagendar && !showResultadoNoRealizada && !showElegirSeguimiento && (
                <>
                  <div>
                    <label className="lead-detail-label">Protocolo pre-llamada</label>
                    <ProtocoloLlamada pasos={PASOS_PRELLAMADA} estado={activeLead.preLlamada} onToggle={toggleCheck} lead={activeLead} />
                  </div>
                  <GuionLlamada />
                  <MensajesWhatsApp lead={activeLead} />
                  <div className="lead-detail-actions">
                    <button type="button" className="primary-action" onClick={marcarLlamadaRealizada}>Llamada realizada →</button>
                    <button type="button" className="secondary-action" onClick={() => setShowResultadoNoRealizada(true)}>Llamada no realizada…</button>
                  </div>
                </>
              )}

              {showResultadoNoRealizada && (
                <div className="lead-venta-form">
                  <p className="plan-subtitle-inline">¿Qué pasó con la llamada?</p>
                  <select value={resultadoDraft} onChange={(e) => setResultadoDraft(e.target.value)}>
                    {RESULTADO_NO_REALIZADA.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}
                  </select>
                  <div className="modal-actions">
                    <button type="button" className="secondary-action" onClick={() => setShowResultadoNoRealizada(false)}>Cancelar</button>
                    <button type="button" className="primary-action" onClick={confirmarNoRealizada}>Confirmar</button>
                  </div>
                </div>
              )}

              {showElegirSeguimiento && (
                <div className="lead-venta-form">
                  <p className="plan-subtitle-inline">¿Qué hacemos con esta llamada?</p>
                  <p className="lead-detail-label">Puedes reagendarla ya mismo, o pasarla a seguimiento para intentarlo en unos días — aparecerá en la pestaña 🔁 Recontactar con aviso a los 2 días.</p>
                  <div className="modal-actions">
                    <button type="button" className="secondary-action" onClick={elegirReagendarAhora}>🔁 Reagendar ahora</button>
                    <button type="button" className="primary-action" onClick={pasarASeguimientoPorCancelacion}>📅 Pasar a seguimiento</button>
                  </div>
                </div>
              )}

              {showReagendar && (
                <form className="lead-venta-form" onSubmit={confirmarReagendar}>
                  <p className="plan-subtitle-inline">Reagendar llamada</p>
                  <div className="lead-detail-row" style={{ gridTemplateColumns: '1fr 1fr' }}>
                    <input type="date" value={reagendarForm.fecha} onChange={(e) => setReagendarForm({ ...reagendarForm, fecha: e.target.value })} />
                    <input type="time" value={reagendarForm.hora} onChange={(e) => setReagendarForm({ ...reagendarForm, hora: e.target.value })} />
                  </div>
                  <div className="modal-actions">
                    <button type="button" className="secondary-action" onClick={() => setShowReagendar(false)}>Ahora no</button>
                    <button type="submit" className="primary-action">Reagendar</button>
                  </div>
                </form>
              )}

              {/* ---- Etapa: Llamada realizada (pendiente de decisión) ---- */}
              {activeLead.etapa === 'realizada' && !showVentaForm && (
                <div>
                  <p className="plan-subtitle-inline">¿Compró en la propia llamada?</p>
                  <div className="lead-detail-actions">
                    <button type="button" className="primary-action" onClick={() => marcarCompraEnLlamada(true)}>Sí, compró ✅</button>
                    <button type="button" className="danger-action" onClick={() => marcarCompraEnLlamada(false)}>No compró</button>
                  </div>
                </div>
              )}

              {/* ---- Etapa: Seguimiento ---- */}
              {activeLead.etapa === 'seguimiento' && !showVentaForm && !showLostForm && !showReagendar && (
                <div>
                  <p className="plan-subtitle-inline">
                    {activeLead.origenSeguimiento === 'reagendar' ? 'Seguimiento — pendiente de reagendar' : 'Seguimiento'}
                  </p>
                  {activeLead.origenSeguimiento !== 'reagendar' && (
                    <div style={{ marginBottom: 10 }}>
                      <label className="lead-detail-label">Seguimiento de 48 h</label>
                      <ProtocoloLlamada pasos={PASOS_SEGUIMIENTO} estado={activeLead.seguimiento?.pasos} onToggle={toggleSeguimientoPaso} lead={activeLead} />
                    </div>
                  )}
                  {/* También al reagendar: ahí hacen falta los mensajes de no show. */}
                  <div style={{ marginBottom: 10 }}>
                    <MensajesWhatsApp lead={activeLead} />
                  </div>
                  {activeLead.origenSeguimiento === 'reagendar' && (
                    <p className="lead-detail-label" style={{ marginBottom: 8 }}>
                      La llamada se marcó como "{RESULTADO_NO_REALIZADA.find((r) => r.id === activeLead.resultadoLlamada)?.label || 'no realizada'}". Fecha de aviso en la pestaña 🔁 Recontactar.
                    </p>
                  )}
                  <div className="lead-detail-actions" style={{ marginBottom: 8 }}>
                    <button type="button"
                      className={`secondary-action ${activeLead.seguimiento?.contesta === true ? 'active-toggle' : ''}`}
                      onClick={() => setContesta(true)}>Contesta ✅</button>
                    <button type="button"
                      className={`secondary-action ${activeLead.seguimiento?.contesta === false ? 'active-toggle' : ''}`}
                      onClick={() => setContesta(false)}>No contesta</button>
                  </div>
                  {activeLead.seguimiento?.contesta === true && (
                    activeLead.origenSeguimiento === 'reagendar' ? (
                      <div className="lead-detail-actions">
                        <span className="lead-detail-label" style={{ alignSelf: 'center' }}>¿Reagenda?</span>
                        <button type="button" className="primary-action" onClick={() => setShowReagendar(true)}>Sí, reagendar</button>
                        <button type="button" className="danger-action" onClick={marcarNoReagenda}>No</button>
                      </div>
                    ) : (
                      <div className="lead-detail-actions">
                        <span className="lead-detail-label" style={{ alignSelf: 'center' }}>¿Compra?</span>
                        <button type="button" className="primary-action" onClick={() => setCompraTrasSeguimiento(true)}>Sí ✅</button>
                        <button type="button" className="danger-action" onClick={() => setCompraTrasSeguimiento(false)}>No</button>
                      </div>
                    )
                  )}
                </div>
              )}

              {showVentaForm && (
                <form className="modal-form lead-venta-form" onSubmit={confirmarVenta}>
                  <p className="plan-subtitle-inline">Datos de la venta</p>
                  <select value={ventaForm.tipoCliente} onChange={(e) => setVentaForm({ ...ventaForm, tipoCliente: e.target.value })}>
                    <option value="HIGH TICKET">HIGH TICKET</option>
                    <option value="LOW TICKET">LOW TICKET</option>
                  </select>

                  <label className="lead-detail-label">Programa</label>
                  <select value={ventaForm.servicioId} onChange={(e) => handleServicioChange(e.target.value)}>
                    {SERVICIOS.map((s) => (
                      <option key={s.id} value={s.id}>{s.nombre} — {s.precio}€</option>
                    ))}
                    <option value="otro">Otro (personalizado)</option>
                  </select>

                  {ventaForm.servicioId === 'otro' && (
                    <input placeholder="Nombre del servicio" value={ventaForm.otroNombre}
                      onChange={(e) => setVentaForm({ ...ventaForm, otroNombre: e.target.value })} />
                  )}

                  <label className="lead-detail-label">Importe (€)</label>
                  <input type="number" placeholder="Importe (€)" value={ventaForm.importe}
                    onChange={(e) => setVentaForm({ ...ventaForm, importe: e.target.value })} />

                  <select value={ventaForm.formaPago} onChange={(e) => setVentaForm({ ...ventaForm, formaPago: e.target.value })}>
                    <option>Stripe</option>
                    <option>Bizum</option>
                    <option>Transferencia</option>
                    <option value="HOTMART">HOTMART</option>
                  </select>

                  <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, margin: '2px 0' }}>
                    <input type="checkbox" checked={ventaForm.conReserva}
                      onChange={(e) => setVentaForm({ ...ventaForm, conReserva: e.target.checked })} />
                    Ha pagado una reserva
                  </label>
                  {ventaForm.conReserva && (
                    <>
                      <label className="lead-detail-label">Importe de la reserva (€) — ya cobrada</label>
                      <input type="number" placeholder="Importe de la reserva (€)" value={ventaForm.importeReserva}
                        onChange={(e) => setVentaForm({ ...ventaForm, importeReserva: e.target.value })} />
                      <p style={{ fontSize: 12, color: 'var(--color-text-secondary)', margin: '-2px 0 4px' }}>
                        La reserva se registra como cobrada en Finanzas. El resto ({ventaForm.conReserva && Number(ventaForm.importe) > 0 ? `${((Number(ventaForm.importe) || 0) - (Number(ventaForm.importeReserva) || 0)).toLocaleString('es-ES')}€` : 'precio − reserva'}) se cobra según la forma de cobro de abajo.
                      </p>
                    </>
                  )}

                  <label className="lead-detail-label">Forma de cobro{ventaForm.conReserva ? ' del resto' : ''}</label>
                  <select value={ventaForm.tipoPago} onChange={(e) => setVentaForm({ ...ventaForm, tipoPago: e.target.value })}>
                    <option value="unico">Pago único</option>
                    <option value="plazos">Pago a plazos (2 o 3, los gestionas tú)</option>
                    <option value="financiado">Financiado (Hotmart / seQura)</option>
                  </select>

                  {ventaForm.tipoPago === 'plazos' && (
                    <select value={ventaForm.numPlazos} onChange={(e) => setVentaForm({ ...ventaForm, numPlazos: e.target.value })}>
                      <option value="2">2 plazos</option>
                      <option value="3">3 plazos</option>
                    </select>
                  )}

                  {ventaForm.tipoPago === 'financiado' && (
                    <>
                      <input placeholder="Plan del cliente (informativo, ej. 12 meses seQura)" value={ventaForm.planFinanciado}
                        onChange={(e) => setVentaForm({ ...ventaForm, planFinanciado: e.target.value })} />
                      <p style={{ fontSize: 12, color: 'var(--color-text-secondary)', margin: '-2px 0 4px' }}>
                        Se registra como <b>un solo cobro</b>: Hotmart te adelanta el grueso y libera el resto después (la comisión y la reserva de seguridad se calculan solas). Elige HOTMART arriba como forma de pago.
                      </p>
                    </>
                  )}

                  <label className="lead-detail-label">Fecha de inicio del programa</label>
                  <input type="date" placeholder="Fecha de inicio" value={ventaForm.fechaInicio}
                    onChange={(e) => setVentaForm({ ...ventaForm, fechaInicio: e.target.value })} />

                  {/* Dos fechas distintas y fáciles de confundir: arriba cuándo
                      EMPIEZA el cliente, aquí cuándo se CIERRA la venta. Esta
                      segunda es la que decide el mes de la comisión del closer
                      (los tramos se cuentan por mes natural) y el mes en que
                      Finanzas apunta la reserva. */}
                  <label className="lead-detail-label">Fecha de cierre de la venta</label>
                  <input type="date" value={ventaForm.fechaCierre}
                    onChange={(e) => setVentaForm({ ...ventaForm, fechaCierre: e.target.value })} />
                  <p className="tramos-help" style={{ marginTop: 0 }}>
                    Normalmente hoy. Cámbiala si registras la venta con retraso: manda para el mes
                    de la comisión del closer y para el mes del ingreso en Finanzas.
                    {ventaForm.fechaCierre && ventaForm.fechaCierre.slice(0, 7) !== todayISO().slice(0, 7) && (
                      <> <strong>Ojo: esta venta contará en {ventaForm.fechaCierre.slice(0, 7)}, no en el mes actual.</strong></>
                    )}
                  </p>

                  <div className="modal-actions">
                    <button type="button" className="secondary-action" onClick={() => setShowVentaForm(false)}>Cancelar</button>
                    <button type="submit" className="primary-action">Confirmar venta y crear cliente</button>
                  </div>
                </form>
              )}

              {activeLead.etapa !== 'ganada' && activeLead.etapa !== 'perdida' && !showLostForm && (
                <div className="lead-detail-actions">
                  <button type="button" className="danger-action" onClick={() => setShowLostForm(true)}>Marcar como perdida</button>
                </div>
              )}

              {showLostForm && (
                <form className="modal-form" onSubmit={confirmarPerdida}>
                  <p className="plan-subtitle-inline">Motivo de la pérdida</p>
                  <input placeholder="Ej: precio, timing, no es el momento..." value={lostReason}
                    onChange={(e) => setLostReason(e.target.value)} />
                  <div className="modal-actions">
                    <button type="button" className="secondary-action" onClick={() => setShowLostForm(false)}>Cancelar</button>
                    <button type="submit" className="danger-action">Confirmar pérdida</button>
                  </div>
                </form>
              )}

              {activeLead.etapa === 'ganada' && activeLead.venta && (
                <div className="lead-venta-summary">
                  ✅ Vendido: {activeLead.venta.servicio} · {activeLead.venta.importe}€ · {activeLead.venta.tipoPago === 'unico' ? 'pago único' : activeLead.venta.tipoPago === 'financiado' ? `financiado (Hotmart)${activeLead.venta.planFinanciado ? ' — ' + activeLead.venta.planFinanciado : ''}` : `${activeLead.venta.numPlazos} plazos`} · cerrado el {activeLead.venta.fechaCierre}
                </div>
              )}
              {activeLead.etapa === 'ganada' && activeLead.venta && (
                <BotonOnboardingVenta lead={activeLead} />
              )}
              {activeLead.etapa === 'perdida' && (
                <div className="lead-venta-summary lead-venta-summary-lost">
                  ✖️ Perdida: {activeLead.motivoPerdida}
                </div>
              )}

              <div className="lead-detail-columns">
                <div>
                  <label className="lead-detail-label">Objeciones</label>
                  <ul className="lead-log-list">
                    {(activeLead.objeciones || []).map((o, i) => (
                      <li key={i}><strong>{o.fecha}</strong> — {o.texto}</li>
                    ))}
                    {(activeLead.objeciones || []).length === 0 && <li className="lead-log-empty">Sin objeciones registradas.</li>}
                  </ul>
                  <div className="lead-log-add">
                    <input placeholder="Añadir objeción..." value={objectionDraft} onChange={(e) => setObjectionDraft(e.target.value)} />
                    <button type="button" className="secondary-action" onClick={addObjection}>Añadir</button>
                  </div>
                </div>
                <div>
                  <label className="lead-detail-label">Notas de seguimiento</label>
                  <ul className="lead-log-list">
                    {(activeLead.notasSeguimiento || []).map((s, i) => (
                      <li key={i}><strong>{s.fecha}</strong> — {s.nota}</li>
                    ))}
                    {(activeLead.notasSeguimiento || []).length === 0 && <li className="lead-log-empty">Sin seguimiento registrado.</li>}
                  </ul>
                  <div className="lead-log-add">
                    <input placeholder="Añadir nota de seguimiento..." value={noteDraft} onChange={(e) => setNoteDraft(e.target.value)} />
                    <button type="button" className="secondary-action" onClick={addSeguimiento}>Añadir</button>
                  </div>
                  <label className="lead-detail-label" style={{ marginTop: 10 }}>📅 Fecha de seguimiento (recontacto)</label>
                  <input
                    type="date"
                    value={activeLead.recontacto?.fechaContacto || ''}
                    onChange={(e) => setFechaSeguimiento(e.target.value)}
                  />
                  <p style={{ fontSize: 12, color: 'var(--color-text-secondary)', margin: '4px 0 0' }}>
                    Al ponerla aquí, este lead aparece en la pestaña <strong>🔁 Recontactar</strong> con esta fecha, sin tener que ir allí a rellenarla.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
