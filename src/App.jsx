import { Suspense, lazy, useEffect, useMemo, useState } from 'react'
import Onboarding from './components/Onboarding'
import CuestionarioPrevio from './components/CuestionarioPrevio'
import LeadMagnet from './components/LeadMagnet'
import { LEADMAGNETS } from './data/leadmagnets'
import { ContratoPublico } from './components/ContratoCliente'
import PanelLogin from './components/PanelLogin'
import AvisoErrores from './components/AvisoErrores'
import { getSession, onAuthChange, signOut, getRole, seccionesDelRol } from './lib/auth'
import { activarDemo } from './lib/demoGuard'
import { enmascararTodo } from './utils/modoDemo'

// Rutas públicas: se sirven solas, sin sidebar ni el resto del panel interno,
// y sin cargar los módulos que contienen datos de clientes.
const PUBLIC_PATHS = {
  // Dos onboardings que manda la closer: low ticket y high ticket (este con
  // el contrato para firmar). Ver Onboarding.jsx.
  '/onboarding': 'onboarding',
  '/onboarding-premium': 'onboarding-premium',
  // El contrato suelto, por si hace falta fuera del onboarding.
  '/contrato': 'contrato',
  // Cuestionario previo del cliente, que alimenta la red de determinantes.
  // Le llega por enlace con su nombre dentro: /cuestionario?c=Nombre.
  '/cuestionario': 'cuestionario',
  // Leadmagnets (test, semáforo del dolor, autotest, plantilla…): una ruta
  // por cada uno de src/data/leadmagnets.js. Los contactos van a Ventas → 🧲.
  ...Object.fromEntries(LEADMAGNETS.map((lm) => [lm.ruta, 'leadmagnet'])),
}

const isPublicRoute = Object.keys(PUBLIC_PATHS).includes(window.location.pathname)

// Componentes internos cargados solo bajo demanda (code-splitting),
// para que la vista pública /onboarding no incluya sus datos en el bundle descargado.
const Sidebar = lazy(() => import('./components/Sidebar'))
const Dashboard = lazy(() => import('./components/Dashboard'))
const ClientesAdmin = lazy(() => import('./components/ClientesAdmin'))
const ClientesEquipo = lazy(() => import('./components/ClientesEquipo'))
const Equipo = lazy(() => import('./components/Equipo'))
const MiFicha = lazy(() => import('./components/MiFicha'))
const Ventas = lazy(() => import('./components/Ventas'))
const Finanzas = lazy(() => import('./components/Finanzas'))
const OnboardingEnlaces = lazy(() => import('./components/OnboardingEnlaces'))
const SeccionContenido = lazy(() => import('./components/SeccionContenido'))
const SeccionSops = lazy(() => import('./components/SeccionSops'))
const MuroEquipo = lazy(() => import('./components/MuroEquipo'))
const MisTareas = lazy(() => import('./components/MisTareas'))
const Manuales = lazy(() => import('./components/Manuales'))
const EnlacesInteres = lazy(() => import('./components/EnlacesInteres'))
const Formacion = lazy(() => import('./components/Formacion'))
// Clientes: último módulo migrado a Supabase. Los 64 clientes reales se
// recuperaron del estado en memoria del panel (nunca hubo persistencia
// real antes) y se migraron con supabase-sql/04_clientes.sql + 04b.
const clientesDataPromise = async () => {
  const { fetchClientes } = await import('./lib/queries/clientes')
  const remoto = await fetchClientes()
  if (remoto !== null) return { default: remoto }
  return import('./data/clientes')
}
// Equipo: tercer módulo migrado a Supabase, mismo patrón que SOPs/Comunicación.
const teamDataPromise = async () => {
  const { fetchMiembrosEquipo } = await import('./lib/queries/miembrosEquipo')
  const remoto = await fetchMiembrosEquipo()
  if (remoto !== null) return { default: remoto }
  return import('./data/team')
}
// Ventas: cuarto módulo migrado a Supabase, mismo patrón que SOPs/Comunicación/Equipo.
const ventasDataPromise = async () => {
  const { fetchVentas } = await import('./lib/queries/ventas')
  const remoto = await fetchVentas()
  if (remoto !== null) return { default: remoto }
  return import('./data/ventas')
}
const seguimientosDataPromise = async () => {
  const { fetchSeguimientos } = await import('./lib/queries/seguimientos')
  const remoto = await fetchSeguimientos()
  if (remoto !== null) return { default: remoto }
  return import('./data/seguimientos')
}
// Entrenos completados en Harbiz que trae la rutina automática (migración
// 64). No se pintan tal cual: se vuelcan a los seguimientos al cargar (ver
// aplicarSesionesHarbiz más abajo y utils/sesionesHarbiz.js).
const sesionesHarbizDataPromise = async () => {
  const { fetchSesionesHarbiz } = await import('./lib/queries/sesionesHarbiz')
  const remoto = await fetchSesionesHarbiz()
  if (remoto !== null) return { default: remoto }
  return import('./data/sesionesHarbiz')
}
const recontactosDataPromise = async () => {
  const { fetchRecontactos } = await import('./lib/queries/recontactos')
  const remoto = await fetchRecontactos()
  if (remoto !== null) return { default: remoto }
  return import('./data/recontactos')
}
// Ingresos/gastos personales: 100% manuales (Raúl), separados del dinero
// de la empresa. Al ser tablas nuevas/protegidas por RLS admin-only, un
// visitante sin sesión simplemente verá listas vacías (no hace fallback a
// datos estáticos porque no representan ya la realidad tras la reorganización).
const ingresosPersonalesDataPromise = async () => {
  const { fetchFinanzas } = await import('./lib/queries/finanzas')
  const remoto = await fetchFinanzas('ingresos_personales')
  return { default: remoto || [] }
}
const gastosPersonalesDataPromise = async () => {
  const { fetchFinanzas } = await import('./lib/queries/finanzas')
  const remoto = await fetchFinanzas('gastos_personales')
  if (remoto !== null) return { default: remoto }
  return import('./data/gastosPersonales')
}
// Ingresos/gastos de empresa: se alimentan automáticamente desde Clientes >
// Cobros pendientes (ingresos_empresa) y Equipo > Marcar pago (gastos_empresa).
// Antes de esta reorganización estas tablas se llamaban ingresos_personales
// y gastos_profesionales (ver supabase-sql/15_finanzas_empresa_personal.sql).
const ingresosEmpresaDataPromise = async () => {
  const { fetchFinanzas } = await import('./lib/queries/finanzas')
  const remoto = await fetchFinanzas('ingresos_empresa')
  if (remoto !== null) return { default: remoto }
  return import('./data/ingresosPersonales')
}
const gastosEmpresaDataPromise = async () => {
  const { fetchFinanzas } = await import('./lib/queries/finanzas')
  const remoto = await fetchFinanzas('gastos_empresa')
  if (remoto !== null) return { default: remoto }
  return import('./data/gastosProfesionales')
}
// Reglas de gastos/ingresos recurrentes (Finanzas > Recurrentes). Tabla
// nueva, admin-only, sin fallback a datos estáticos.
const reglasRecurrentesDataPromise = async () => {
  const { fetchReglasRecurrentes } = await import('./lib/queries/reglasRecurrentes')
  const remoto = await fetchReglasRecurrentes()
  return { default: remoto || [] }
}
// Tarifas de comisión por pasarela de pago (Stripe/Hotmart/...) — ver
// Finanzas > Comisiones y utils/comisionesHelpers.js.
const tarifasPasarelaDataPromise = async () => {
  const { fetchTarifasPasarela } = await import('./lib/queries/tarifasPasarela')
  const remoto = await fetchTarifasPasarela()
  if (remoto !== null) return { default: remoto }
  return import('./data/tarifasPasarela')
}
const contenidoIdeasDataPromise = async () => {
  const { fetchContenidoIdeas } = await import('./lib/queries/contenidoIdeas')
  const remoto = await fetchContenidoIdeas()
  if (remoto !== null) return { default: remoto }
  return import('./data/contenidoIdeas')
}
const contactosSemanalesDataPromise = async () => {
  const { fetchContactosSemanales } = await import('./lib/queries/contactosSemanales')
  const remoto = await fetchContactosSemanales()
  if (remoto !== null) return { default: remoto }
  return import('./data/contactosSemanales')
}
const valoracionesClientesDataPromise = async () => {
  const { fetchValoraciones } = await import('./lib/queries/valoracionesClientes')
  const remoto = await fetchValoraciones()
  if (remoto !== null) return { default: remoto }
  return import('./data/valoracionesClientes')
}
// Cuestionarios previos que rellenan los clientes desde /cuestionario. Solo se
// leen aquí (el envío lo hace la ruta pública, sin login).
const cuestionariosPreviosDataPromise = async () => {
  const { fetchCuestionariosPrevios } = await import('./lib/queries/cuestionariosPrevios')
  const remoto = await fetchCuestionariosPrevios()
  if (remoto !== null) return { default: remoto }
  return import('./data/cuestionariosPrevios')
}

// Contratos firmados online desde el onboarding premium o /contrato. Igual
// que los cuestionarios: aquí solo se leen, la firma la hace la ruta pública.
const contratosClientesDataPromise = async () => {
  const { fetchContratosClientes } = await import('./lib/queries/contratosClientes')
  const remoto = await fetchContratosClientes()
  if (remoto !== null) return { default: remoto }
  return import('./data/contratosClientes')
}

// Progreso del onboarding (eventos que deja el cliente al marcar pasos en la
// ruta pública). Solo lectura aquí, salvo el "ya le he escrito" de admin.
const onboardingProgresoDataPromise = async () => {
  const { fetchOnboardingProgreso } = await import('./lib/queries/onboardingProgreso')
  const remoto = await fetchOnboardingProgreso()
  if (remoto !== null) return { default: remoto }
  return import('./data/onboardingProgreso')
}

// Objetivos por fase DE CADA CLIENTE ("Fases y objetivos", separado de
// Valoración): mismo patrón fallback.
const objetivosClienteFaseDataPromise = async () => {
  const { fetchObjetivosClienteFase } = await import('./lib/queries/objetivosClienteFase')
  const remoto = await fetchObjetivosClienteFase()
  if (remoto !== null) return { default: remoto }
  return import('./data/objetivosClienteFase')
}
// Check final del seguimiento semanal, por cliente: mismo patrón fallback.
const revisionesSemanalesDataPromise = async () => {
  const { fetchRevisionesSemanales } = await import('./lib/queries/revisionesSemanales')
  const remoto = await fetchRevisionesSemanales()
  if (remoto !== null) return { default: remoto }
  return import('./data/revisionesSemanales')
}

// Respuestas del fisio a las 🤖 propuestas de progresión (migración 70):
// las propuestas las calcula utils/progresion.js; aquí solo se carga si se
// aplicaron o se descartaron.
// 💬 Comentarios semanales del equipo que Raúl ya ha leído (migración 82,
// solo admin por RLS). Para quitar el aviso del Dashboard.
const comentariosLeidosDataPromise = async () => {
  const { fetchComentariosLeidos } = await import('./lib/queries/comentariosLeidos')
  const remoto = await fetchComentariosLeidos()
  if (remoto !== null) return { default: remoto }
  return import('./data/comentariosLeidos')
}

const propuestasProgresionDataPromise = async () => {
  const { fetchPropuestasProgresion } = await import('./lib/queries/propuestasProgresion')
  const remoto = await fetchPropuestasProgresion()
  if (remoto !== null) return { default: remoto }
  return import('./data/propuestasProgresion')
}

// Problemas del cliente (qué le pasa y qué hemos hecho por ello): mismo
// patrón remoto-con-fallback. Ver supabase-sql/60_problemas_cliente.sql.
const problemasClienteDataPromise = async () => {
  const { fetchProblemasCliente } = await import('./lib/queries/problemasCliente')
  const remoto = await fetchProblemasCliente()
  if (remoto !== null) return { default: remoto }
  return import('./data/problemasCliente')
}

// Comunicación: segundo módulo migrado a Supabase, mismo patrón que SOPs
// (fallback automático al archivo estático si la tabla remota no responde).
const mensajesEquipoDataPromise = async () => {
  const { fetchMensajesEquipo } = await import('./lib/queries/mensajesEquipo')
  const remoto = await fetchMensajesEquipo()
  if (remoto !== null) return { default: remoto }
  return import('./data/mensajesEquipo')
}

// SOPs: primer módulo migrado a Supabase (piloto). Si la tabla remota no
// está disponible (sin conexión, sin configurar, error de red...) hace
// fallback automático al archivo estático para que el panel nunca se rompa.
const sopsDataPromise = async () => {
  const { fetchSops } = await import('./lib/queries/sops')
  const remoto = await fetchSops()
  if (remoto !== null) return { default: remoto }
  return import('./data/sops')
}

// Mis tareas: tabla nueva admin-only, sin datos estáticos previos (no
// representaba nada antes de existir la sección).
const tareasPersonalesDataPromise = async () => {
  const { fetchTareasPersonales } = await import('./lib/queries/tareasPersonales')
  const remoto = await fetchTareasPersonales()
  return { default: remoto || [] }
}

// Manuales: visible para todos los roles, sin fallback estático (los 4 PDFs
// ya vienen precargados desde supabase-sql/20_manuales.sql).
const manualesDataPromise = async () => {
  const { fetchManuales } = await import('./lib/queries/manuales')
  const remoto = await fetchManuales()
  return { default: remoto || [] }
}

// Enlaces de interés: tabla nueva admin-only (RLS bloquea a los demás
// roles en el servidor), sin datos estáticos previos.
const enlacesInteresDataPromise = async () => {
  const { fetchEnlacesInteres } = await import('./lib/queries/enlacesInteres')
  const remoto = await fetchEnlacesInteres()
  return { default: remoto || [] }
}

// Formación (programa para profesionales + interesados): admin-only por RLS,
// sin datos estáticos. El programa es una sola fila (puede no existir aún).
const formacionDataPromise = async () => {
  const { fetchFormacionInteresados, fetchFormacionPrograma } = await import('./lib/queries/formacion')
  const [interesados, programa] = await Promise.all([fetchFormacionInteresados(), fetchFormacionPrograma()])
  return { default: { interesados: interesados || [], programa: programa || { titulo: '', contenido: '', actualizadoEn: null } } }
}

function PlaceholderView({ name }) {
  return (
    <>
      <header className="topbar">
        <div className="topbar-title">{name}</div>
      </header>
      <main className="page-content">
        <div className="loading-state" style={{ color: '#94a3b8' }}>
          <span style={{ fontSize: 40 }}>🚧</span>
          <span>Vista "{name}" — próximamente</span>
        </div>
      </main>
    </>
  )
}

function PublicPage() {
  const ruta = PUBLIC_PATHS[window.location.pathname]
  return (
    <div className="app-layout app-layout-public">
      <div className="main-content main-content-public">
        {ruta === 'cuestionario' && <CuestionarioPrevio />}
        {ruta === 'contrato' && <ContratoPublico />}
        {ruta === 'onboarding' && <Onboarding variante="low" />}
        {ruta === 'onboarding-premium' && <Onboarding variante="premium" />}
        {ruta === 'leadmagnet' && <LeadMagnet ruta={window.location.pathname} />}
      </div>
    </div>
  )
}

// Pantalla a pantalla completa mientras se resuelve si hay sesión, para no
// mostrar un parpadeo del login ni del panel antes de tiempo.
function LoadingScreen() {
  return <div className="loading-state" style={{ minHeight: '100vh' }}>Cargando…</div>
}

// Se muestra si hay sesión pero la cuenta no tiene un rol reconocido
// asignado todavía (p. ej. justo después de crear la cuenta, antes de
// correr el SQL que le da rol).
function SinRolAsignado({ email, onLogout }) {
  return (
    <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', flexDirection: 'column', gap: 12, padding: 20, textAlign: 'center' }}>
      <span style={{ fontSize: 40 }}>🔒</span>
      <p>Tu cuenta ({email}) todavía no tiene un rol asignado en el panel.</p>
      <p style={{ color: 'var(--color-text-secondary)', fontSize: 13 }}>Pídele a Raúl que te asigne un rol para poder entrar.</p>
      <button type="button" className="secondary-action" onClick={onLogout}>Cerrar sesión</button>
    </div>
  )
}

function InternalApp({ session, rol, onLogout }) {
  const seccionesPermitidas = seccionesDelRol(rol)
  const [activeView, setActiveView] = useState(seccionesPermitidas[0] || 'dashboard')
  const [clientes, setClientes] = useState([])
  const [team, setTeam] = useState([])
  const [ventas, setVentas] = useState([])
  const [seguimientos, setSeguimientos] = useState([])
  const [recontactos, setRecontactos] = useState([])
  const [ingresosPersonales, setIngresosPersonales] = useState([])
  const [gastosPersonales, setGastosPersonales] = useState([])
  const [ingresosEmpresa, setIngresosEmpresa] = useState([])
  const [gastosEmpresa, setGastosEmpresa] = useState([])
  const [reglasRecurrentes, setReglasRecurrentes] = useState([])
  const [tarifasPasarela, setTarifasPasarela] = useState([])
  const [contenidoIdeas, setContenidoIdeas] = useState([])
  const [sops, setSops] = useState([])
  const [contactosSemanales, setContactosSemanales] = useState([])
  const [mensajesEquipo, setMensajesEquipo] = useState([])
  const [valoracionesClientes, setValoracionesClientes] = useState([])
  const [cuestionariosPrevios, setCuestionariosPrevios] = useState([])
  const [contratosClientes, setContratosClientes] = useState([])
  const [onboardingProgreso, setOnboardingProgreso] = useState([])
  const [objetivosClienteFase, setObjetivosClienteFase] = useState([])
  const [revisionesSemanales, setRevisionesSemanales] = useState([])
  const [problemasCliente, setProblemasCliente] = useState([])
  const [sesionesHarbiz, setSesionesHarbiz] = useState([])
  const [propuestasProgresion, setPropuestasProgresion] = useState([])
  const [comentariosLeidos, setComentariosLeidos] = useState([])
  const [tareasPersonales, setTareasPersonales] = useState([])
  const [manuales, setManuales] = useState([])
  const [enlacesInteres, setEnlacesInteres] = useState([])
  const [formacionInteresados, setFormacionInteresados] = useState([])
  const [formacionPrograma, setFormacionPrograma] = useState({ titulo: '', contenido: '', actualizadoEn: null })
  const [dataLoaded, setDataLoaded] = useState(false)

  // Modo demo / presentación (solo admin): enmascara los datos personales en
  // pantalla y bloquea las escrituras a Supabase (ver demoGuard.js), para
  // poder enseñar o grabar el panel sin exponer datos reales de clientes.
  // Se recuerda en el navegador para que, si se recarga a mitad de una
  // grabación, siga enmascarado y no se escape nada.
  const esAdmin = rol === 'admin'
  const [modoDemo, setModoDemo] = useState(() => esAdmin && localStorage.getItem('mg_modo_demo') === '1')
  useEffect(() => { activarDemo(modoDemo) }, [modoDemo])
  const toggleModoDemo = () => {
    setModoDemo((v) => {
      const nuevo = !v
      activarDemo(nuevo)
      try { localStorage.setItem('mg_modo_demo', nuevo ? '1' : '0') } catch (_) { /* noop */ }
      return nuevo
    })
  }

  const datosDemo = useMemo(
    () => (modoDemo ? enmascararTodo({
      clientes, team, ventas, seguimientos, contactosSemanales, valoraciones: valoracionesClientes,
      objetivosClienteFase, revisionesSemanales, recontactos, ingresosEmpresa, gastosEmpresa, mensajesEquipo,
    }) : null),
    [modoDemo, clientes, team, ventas, seguimientos, contactosSemanales, valoracionesClientes,
      objetivosClienteFase, revisionesSemanales, recontactos, ingresosEmpresa, gastosEmpresa, mensajesEquipo]
  )

  // Vuelca a los seguimientos los entrenos de Harbiz que aún no estén y
  // guarda solo las semanas que cambian. Lo hacen admin y técnicos, que son
  // los que trabajan la rejilla; a closer y contenido no les toca escribir ahí.
  const aplicarSesionesHarbiz = async (sesiones, clientesLista, segs) => {
    if (!(sesiones || []).length || (rol !== 'admin' && rol !== 'tecnico')) return segs
    const { volcarSesionesHarbiz } = await import('./utils/sesionesHarbiz')
    const { upsertSeguimientoRemote } = await import('./lib/queries/seguimientos')
    const { seguimientos: fusion, cambiados } = volcarSesionesHarbiz(sesiones, clientesLista, segs)
    cambiados.forEach((registro) => upsertSeguimientoRemote(registro))
    return fusion
  }

  useEffect(() => {
    let cancelled = false
    Promise.all([
      clientesDataPromise(), teamDataPromise(), ventasDataPromise(), seguimientosDataPromise(),
      recontactosDataPromise(), ingresosPersonalesDataPromise(), gastosPersonalesDataPromise(),
      ingresosEmpresaDataPromise(), gastosEmpresaDataPromise(), contenidoIdeasDataPromise(), sopsDataPromise(),
      contactosSemanalesDataPromise(), mensajesEquipoDataPromise(), valoracionesClientesDataPromise(),
      tareasPersonalesDataPromise(), manualesDataPromise(),
      reglasRecurrentesDataPromise(), tarifasPasarelaDataPromise(), objetivosClienteFaseDataPromise(),
      revisionesSemanalesDataPromise(), enlacesInteresDataPromise(), cuestionariosPreviosDataPromise(),
      problemasClienteDataPromise(), contratosClientesDataPromise(), onboardingProgresoDataPromise(),
      sesionesHarbizDataPromise(), formacionDataPromise(), propuestasProgresionDataPromise(),
      comentariosLeidosDataPromise(),
    ]).then(async ([c, t, v, s, rc, ip, gp, ie, ge, ci, so, cs, me, vc, ta, ma, rr, tp, ocf, rs, ei, cq, pc, cc, op, sh, fo, pp, cl]) => {
      if (cancelled) return
      setClientes(c.default)
      setTeam(t.default)
      setVentas(v.default)
      setSesionesHarbiz(sh.default)
      setSeguimientos(await aplicarSesionesHarbiz(sh.default, c.default, s.default))
      setRecontactos(rc.default)
      setContenidoIdeas(ci.default)
      setSops(so.default)
      setContactosSemanales(cs.default)
      setMensajesEquipo(me.default)
      setValoracionesClientes(vc.default)
      setCuestionariosPrevios(cq.default)
      setContratosClientes(cc.default)
      setOnboardingProgreso(op.default)
      setTareasPersonales(ta.default)
      setManuales(ma.default)
      setEnlacesInteres(ei.default)
      setFormacionInteresados(fo.default.interesados)
      setFormacionPrograma(fo.default.programa)
      setReglasRecurrentes(rr.default)
      setTarifasPasarela(tp.default)
      setObjetivosClienteFase(ocf.default)
      setRevisionesSemanales(rs.default)
      setProblemasCliente(pc.default)
      setPropuestasProgresion(pp.default)
      setComentariosLeidos(cl.default)

      // Catch-up de gastos/ingresos recurrentes: por cada regla activa,
      // genera (e inserta en Supabase) las filas de los periodos que ya
      // deberían existir y todavía no están — así, si pasan varios meses
      // sin abrir el panel, se rellenan todos de golpe la próxima vez que
      // se entra. Ver utils/recurrenciaHelpers.js.
      const { entradasPendientes } = await import('./utils/recurrenciaHelpers')
      const { insertFinanzaRemote } = await import('./lib/queries/finanzas')
      const entradasPorTabla = {
        ingresos_empresa: ie.default,
        gastos_empresa: ge.default,
        ingresos_personales: ip.default,
        gastos_personales: gp.default,
      }
      const generadasPorTabla = { ingresos_empresa: [], gastos_empresa: [], ingresos_personales: [], gastos_personales: [] }
      ;(rr.default || []).forEach((regla) => {
        const pendientes = entradasPendientes(regla, entradasPorTabla[regla.tabla] || [])
        pendientes.forEach((entrada) => {
          generadasPorTabla[regla.tabla].push(entrada)
          insertFinanzaRemote(regla.tabla, entrada)
        })
      })
      setIngresosEmpresa([...generadasPorTabla.ingresos_empresa, ...ie.default])
      setGastosEmpresa([...generadasPorTabla.gastos_empresa, ...ge.default])
      setIngresosPersonales([...generadasPorTabla.ingresos_personales, ...ip.default])
      setGastosPersonales([...generadasPorTabla.gastos_personales, ...gp.default])

      setDataLoaded(true)
    })
    return () => { cancelled = true }
  }, [])

  // A diferencia de antes, InternalApp ya no se monta hasta que App()
  // confirma que hay sesión (ver más abajo), así que el efecto de carga de
  // arriba ya corre con la sesión activa en el cliente de Supabase — no
  // hace falta un segundo efecto que vuelva a pedir las tablas de Finanzas
  // al iniciar sesión, porque nunca se piden "sin sesión todavía".

  // Refresco manual de "Seguimiento y Valoración" (a petición de Raúl): el
  // panel no tiene Supabase Realtime, así que si un compañero marca su
  // check semanal, revisa una tarea o cambia una valoración mientras tú ya
  // tienes el panel abierto, no lo ves hasta recargar. En vez de montar
  // Realtime (más complejidad y superficie de bugs para un dato que no
  // hace falta ver al instante), este botón vuelve a pedir solo lo que usa
  // esa vista — más barato y más simple que recargar toda la página.
  const [refrescandoSeguimiento, setRefrescandoSeguimiento] = useState(false)
  const refrescarSeguimientoEquipo = async () => {
    setRefrescandoSeguimiento(true)
    try {
      const [c, t, s, vc, ocf, rs, cs, pc, sh, pp] = await Promise.all([
        clientesDataPromise(), teamDataPromise(), seguimientosDataPromise(),
        valoracionesClientesDataPromise(), objetivosClienteFaseDataPromise(), revisionesSemanalesDataPromise(),
        contactosSemanalesDataPromise(), problemasClienteDataPromise(), sesionesHarbizDataPromise(),
        propuestasProgresionDataPromise(),
      ])
      setClientes(c.default)
      setTeam(t.default)
      setSesionesHarbiz(sh.default)
      setSeguimientos(await aplicarSesionesHarbiz(sh.default, c.default, s.default))
      setValoracionesClientes(vc.default)
      setObjetivosClienteFase(ocf.default)
      setRevisionesSemanales(rs.default)
      setContactosSemanales(cs.default)
      setProblemasCliente(pc.default)
      setPropuestasProgresion(pp.default)
    } finally {
      setRefrescandoSeguimiento(false)
    }
  }

  const irVistaPermitida = (id) => {
    if (seccionesPermitidas.includes(id)) setActiveView(id)
  }

  const renderView = () => {
    // Defensa por si activeView quedara en una sección no permitida para
    // este rol (cambio de cuenta, rol reasignado, etc.): se cae a la
    // primera sección que sí tenga permitida.
    const vista = seccionesPermitidas.includes(activeView) ? activeView : (seccionesPermitidas[0] || null)

    // Modo demo: si está activo, se sustituyen SOLO las listas de datos que
    // se muestran (enmascaradas) por sus versiones ficticias; los setters y
    // el resto de estados siguen siendo los reales. Las variables locales de
    // abajo "tapan" (shadow) a las del estado dentro de esta función, así el
    // resto del render no cambia. Las escrituras a Supabase están bloqueadas
    // aparte (demoGuard.js), así que aunque se pulse algo no se altera nada.
    const _src = datosDemo || {
      clientes, team, ventas, seguimientos, contactosSemanales, valoraciones: valoracionesClientes,
      objetivosClienteFase, revisionesSemanales, recontactos, ingresosEmpresa, gastosEmpresa, mensajesEquipo,
      cuestionariosPrevios, problemasCliente, contratosClientes, onboardingProgreso, sesionesHarbiz,
      propuestasProgresion,
    }
    const {
      clientes: dClientes, team: dTeam, ventas: dVentas, seguimientos: dSeguimientos,
      contactosSemanales: dContactos, valoraciones: dValoraciones, objetivosClienteFase: dObjetivos,
      revisionesSemanales: dRevisiones, recontactos: dRecontactos, ingresosEmpresa: dIngresosEmpresa,
      gastosEmpresa: dGastosEmpresa, mensajesEquipo: dMensajes,
      // Los cuestionarios previos son texto libre del cliente sobre su salud y
      // no tienen versión ficticia: en modo demo `datosDemo` no trae la clave,
      // así que este default los deja vacíos y no se enseña ninguno.
      cuestionariosPrevios: dCuestionarios = [],
      // Igual con los problemas del cliente: son texto libre sobre molestias
      // y lesiones, así que en modo demo no se enseña ninguno.
      problemasCliente: dProblemas = [],
      // Los contratos llevan DNI, domicilio y firma: tampoco tienen versión
      // ficticia, así que en modo demo no se enseña ninguno.
      contratosClientes: dContratos = [],
      // Nombres de clientes reales: igual, fuera en modo demo.
      onboardingProgreso: dOnboarding = [],
      // Nombres y emails tal cual vienen de Harbiz: fuera en modo demo.
      sesionesHarbiz: dHarbiz = [],
      // Las propuestas citan lo que escribió el cliente sobre su dolor: sin
      // sesiones de Harbiz en demo no sale ninguna, y sus respuestas tampoco.
      propuestasProgresion: dPropuestas = [],
    } = _src

    switch (vista) {
      case 'dashboard':    return <Dashboard clientes={dClientes} onboardingProgreso={dOnboarding} contratos={dContratos} cuestionarios={dCuestionarios} ventas={dVentas} recontactos={dRecontactos} tareasPersonales={tareasPersonales} seguimientos={dSeguimientos} contactosSemanales={dContactos} revisionesSemanales={dRevisiones} propuestasProgresion={dPropuestas} datosCargados={dataLoaded} comentariosLeidos={comentariosLeidos} setComentariosLeidos={datosDemo ? null : setComentariosLeidos} onNavigate={irVistaPermitida} />
      case 'ventas':       return <Ventas ventas={dVentas} setVentas={setVentas} team={dTeam} setClientes={setClientes} setIngresosEmpresa={setIngresosEmpresa} setGastosEmpresa={setGastosEmpresa} tarifasPasarela={tarifasPasarela} recontactos={dRecontactos} setRecontactos={setRecontactos} />
      case 'clientes':     return <ClientesAdmin clientes={dClientes} contratos={dContratos} onboardingProgreso={dOnboarding} setOnboardingProgreso={setOnboardingProgreso} cuestionariosPrevios={dCuestionarios} setCuestionariosPrevios={setCuestionariosPrevios} setClientes={setClientes} team={dTeam} seguimientos={dSeguimientos} setSeguimientos={setSeguimientos} valoraciones={dValoraciones} setValoraciones={setValoracionesClientes} contactosSemanales={dContactos} setContactosSemanales={setContactosSemanales} ingresosEmpresa={dIngresosEmpresa} setIngresosEmpresa={setIngresosEmpresa} gastosEmpresa={dGastosEmpresa} setGastosEmpresa={setGastosEmpresa} tarifasPasarela={tarifasPasarela} objetivosClienteFase={dObjetivos} setObjetivosClienteFase={setObjetivosClienteFase} revisionesSemanales={dRevisiones} setRevisionesSemanales={setRevisionesSemanales} problemas={dProblemas} setProblemas={setProblemasCliente} sesionesHarbiz={dHarbiz} miEmail={session?.user?.email} />
      case 'clientes-equipo': return <ClientesEquipo clientes={dClientes} cuestionariosPrevios={dCuestionarios} team={dTeam} miEmail={session?.user?.email} rol={rol} seguimientos={dSeguimientos} setSeguimientos={setSeguimientos} valoraciones={dValoraciones} setValoraciones={setValoracionesClientes} objetivosClienteFase={dObjetivos} setObjetivosClienteFase={setObjetivosClienteFase} revisionesSemanales={dRevisiones} setRevisionesSemanales={setRevisionesSemanales} contactosSemanales={dContactos} setContactosSemanales={setContactosSemanales} problemas={dProblemas} setProblemas={setProblemasCliente} sesionesHarbiz={dHarbiz} setSesionesHarbiz={setSesionesHarbiz} propuestasProgresion={dPropuestas} setPropuestasProgresion={setPropuestasProgresion} setClientes={setClientes} onRefrescar={refrescarSeguimientoEquipo} refrescando={refrescandoSeguimiento} onNavigate={irVistaPermitida} />
      case 'equipo':       return <Equipo team={dTeam} setTeam={setTeam} clientes={dClientes} ventas={dVentas} seguimientos={dSeguimientos} setSeguimientos={setSeguimientos} gastosEmpresa={dGastosEmpresa} setGastosEmpresa={setGastosEmpresa} contactosSemanales={dContactos} setContactosSemanales={setContactosSemanales} valoraciones={dValoraciones} objetivosClienteFase={dObjetivos} revisionesSemanales={dRevisiones} setRevisionesSemanales={setRevisionesSemanales} problemas={dProblemas} setProblemas={setProblemasCliente} sesionesHarbiz={dHarbiz} miEmail={session?.user?.email} />
      case 'mi-ficha':     return <MiFicha team={dTeam} clientes={dClientes} ventas={dVentas} seguimientos={dSeguimientos} contactosSemanales={dContactos} gastosEmpresa={dGastosEmpresa} tareas={tareasPersonales} revisionesSemanales={dRevisiones} miEmail={session?.user?.email} onNavigate={irVistaPermitida} />
      case 'comunicacion': return <MuroEquipo mensajes={dMensajes} setMensajes={setMensajesEquipo} team={dTeam} miEmail={session?.user?.email} rol={rol} />
      // Finanzas: datos personales de Raúl + datos de empresa (alimentados
      // automáticamente desde Ventas/Clientes/Equipo). Solo 'admin' tiene
      // 'finanzas' en sus secciones permitidas (ver SECCIONES_POR_ROL en
      // lib/auth.js), así que si se llega aquí es porque isAdmin ya es
      // true — la protección real de los datos vive en las políticas RLS.
      case 'finanzas':     return (
        <Finanzas
          ingresosPersonales={ingresosPersonales} setIngresosPersonales={setIngresosPersonales}
          gastosPersonales={gastosPersonales} setGastosPersonales={setGastosPersonales}
          ingresosEmpresa={dIngresosEmpresa} setIngresosEmpresa={setIngresosEmpresa}
          gastosEmpresa={dGastosEmpresa} setGastosEmpresa={setGastosEmpresa}
          reglasRecurrentes={reglasRecurrentes} setReglasRecurrentes={setReglasRecurrentes}
          tarifasPasarela={tarifasPasarela} setTarifasPasarela={setTarifasPasarela}
        />
      )
      case 'onboarding':   return <OnboardingEnlaces />
      case 'contenido':    return <SeccionContenido contenidoIdeas={contenidoIdeas} setContenidoIdeas={setContenidoIdeas} team={dTeam} />
      case 'sops':         return <SeccionSops sops={sops} setSops={setSops} rol={rol} />
      case 'tareas':       return <MisTareas tareas={tareasPersonales} setTareas={setTareasPersonales} miEmail={session?.user?.email} />
      case 'manuales':     return <Manuales manuales={manuales} setManuales={setManuales} rol={rol} />
      case 'enlaces':      return <EnlacesInteres enlaces={enlacesInteres} setEnlaces={setEnlacesInteres} />
      case 'formacion':    return (
        <Formacion
          interesados={formacionInteresados} setInteresados={setFormacionInteresados}
          programa={formacionPrograma} setPrograma={setFormacionPrograma}
          modoDemo={modoDemo}
        />
      )
      default:             return null
    }
  }

  return (
    <div className="app-layout">
      <Sidebar
        activeView={activeView}
        onNavigate={irVistaPermitida}
        seccionesPermitidas={seccionesPermitidas}
        rol={rol}
        email={session?.user?.email}
        onLogout={onLogout}
        modoDemo={modoDemo}
        onToggleModoDemo={esAdmin ? toggleModoDemo : undefined}
      />
      <div className="main-content">
        {modoDemo && (
          <div className="modo-demo-banner">
            🕶️ Modo demo activo — datos enmascarados y guardado bloqueado. Seguro para enseñar o grabar.
          </div>
        )}
        {renderView()}
      </div>
      {/* Avisos de "esto no se ha guardado": van fuera de main-content para
          que floten sobre cualquier sección (ver lib/avisosGuardado.js). */}
      <AvisoErrores />
    </div>
  )
}

// Puerta de acceso al panel interno: exige sesión iniciada y un rol
// reconocido antes de montar InternalApp. Vive separada de App() para no
// disparar ninguna comprobación de sesión en la ruta pública /onboarding,
// que no debe depender en nada del login del equipo.
function AuthGate() {
  const [session, setSession] = useState(null)
  const [sessionChecked, setSessionChecked] = useState(false)

  useEffect(() => {
    getSession().then((s) => { setSession(s); setSessionChecked(true) })
    const unsubscribe = onAuthChange((s) => { setSession(s); setSessionChecked(true) })
    return unsubscribe
  }, [])

  if (!sessionChecked) return <LoadingScreen />
  if (!session) return <PanelLogin />

  const rol = getRole(session)
  if (!rol) return <SinRolAsignado email={session.user?.email} onLogout={signOut} />

  return (
    <Suspense fallback={<div className="loading-state">Cargando…</div>}>
      <InternalApp session={session} rol={rol} onLogout={signOut} />
    </Suspense>
  )
}

export default function App() {
  if (isPublicRoute) {
    // Rutas públicas (onboardings, contrato y cuestionario). Sin Sidebar, sin login y
    // sin datos de clientes cargados — no forman parte del panel interno.
    return (
      <Suspense fallback={null}>
        <PublicPage />
      </Suspense>
    )
  }

  return <AuthGate />
}
