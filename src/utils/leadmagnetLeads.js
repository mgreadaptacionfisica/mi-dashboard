// Qué contactos de leadmagnet están «sin atender»: ni contactados ni ya en
// el Pipeline. Lo usan Ventas → 🧲 Leadmagnets («Solo pendientes») y el aviso
// 🧲 del Dashboard, para que los dos cuenten lo mismo.
//
// «Ya en Pipeline» se cruza por teléfono (9 últimos dígitos) o email con
// `ventas`: así sale tanto si lo pasa la closer con el botón como si la
// persona reserva sola por el calendario de GHL. NUNCA por nombre.

export const ultimos9 = (t) => String(t || '').replace(/\D/g, '').slice(-9)

export function crearEnPipeline(ventas = []) {
  const tels = new Set(ventas.map((v) => ultimos9(v.telefono)).filter((t) => t.length === 9))
  const emails = new Set(ventas.map((v) => (v.email || '').toLowerCase()).filter(Boolean))
  return (l) => (ultimos9(l.telefono).length === 9 && tels.has(ultimos9(l.telefono)))
    || Boolean(l.email && emails.has(l.email.toLowerCase()))
}

export function leadsSinAtender(leads = [], ventas = []) {
  const enPipeline = crearEnPipeline(ventas)
  return leads.filter((l) => !l.contactado && !enPipeline(l))
}

// Para abrir Ventas directamente en una pestaña desde otra sección (el aviso
// del Dashboard): se deja apuntada aquí y Ventas la lee UNA vez al montarse.
const CLAVE_PESTANA = 'mg-ventas-pestana'
export function abrirVentasEn(pestana) {
  try { sessionStorage.setItem(CLAVE_PESTANA, pestana) } catch (e) { /* sin storage: abre en Pipeline */ }
}
export function pestanaVentasInicial(porDefecto = 'pipeline') {
  try {
    const p = sessionStorage.getItem(CLAVE_PESTANA)
    sessionStorage.removeItem(CLAVE_PESTANA)
    return p || porDefecto
  } catch (e) {
    return porDefecto
  }
}

// A partir de cuántas horas sin contestar el aviso 🧲 se pone en rojo. Lo
// acordado con Raúl (2026-12-13): escribir entre 30 min y 2 h después de que
// deje los datos, siempre el mismo día; pasadas 3 h ya llega tarde.
export const HORAS_AVISO_LEAD = 3

export function horasEsperando(iso, ahora = Date.now()) {
  const t = new Date(iso).getTime()
  return Number.isFinite(t) ? Math.max(0, (ahora - t) / 3600000) : 0
}

// «hace 40 min», «hace 5 h», «hace 2 días»: lo que lleva esperando.
export function haceCuanto(iso, ahora = Date.now()) {
  const t = new Date(iso).getTime()
  if (!Number.isFinite(t)) return ''
  const min = Math.max(0, Math.round((ahora - t) / 60000))
  if (min < 1) return 'ahora mismo'
  if (min < 60) return `hace ${min} min`
  const h = Math.floor(min / 60)
  if (h < 24) return `hace ${h} h`
  const d = Math.floor(h / 24)
  return `hace ${d} día${d === 1 ? '' : 's'}`
}
