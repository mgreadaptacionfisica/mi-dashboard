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
