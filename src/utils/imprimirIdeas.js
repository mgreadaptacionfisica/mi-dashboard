import { ordenarBanco } from './distribuirContenido'

// PDF con TODAS las ideas del calendario de contenido (programadas y sin
// fecha) y el canal de cada una. Igual que el contrato: se abre en una ventana
// nueva y el navegador ofrece «Guardar como PDF», sin librería de PDF.

const esc = (s) => String(s ?? '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

const SIN_CANAL = 'Canal sin decidir'

function canalDe(idea) {
  // Ordenado para que {YouTube,Instagram} y {Instagram,YouTube} sean el mismo grupo.
  return [...(idea.redes || [])].sort().join(' + ') || SIN_CANAL
}

function fechaLarga(iso) {
  const [y, m, d] = iso.split('-').map(Number)
  return new Date(y, m - 1, d).toLocaleDateString('es-ES', { weekday: 'short', day: '2-digit', month: '2-digit', year: 'numeric' })
}

function tabla(ideas, conFecha) {
  const filas = ideas.map((i, n) => `<tr>
    <td class="n">${n + 1}</td>
    ${conFecha ? `<td class="f">${esc(fechaLarga(i.fecha))}</td>` : ''}
    <td><strong>${esc(i.titulo || 'Sin título')}</strong>${i.descripcion ? `<div class="desc">${esc(i.descripcion)}</div>` : ''}</td>
    <td class="c">${esc(canalDe(i))}</td>
    <td class="c">${esc(i.formato || 'Sin decidir')}</td>
    <td class="c">${esc(i.estado)}${(i.editores || []).length ? `<div class="desc">${esc(i.editores.join(', '))}</div>` : ''}</td>
  </tr>`).join('')
  return `<table><thead><tr><th>#</th>${conFecha ? '<th>Fecha</th>' : ''}<th>Idea</th><th>Canal</th><th>Formato</th><th>Estado</th></tr></thead><tbody>${filas}</tbody></table>`
}

export function htmlIdeas(ideas = [], nota = '') {
  const programadas = ideas.filter((i) => i.fecha)
    .sort((a, b) => a.fecha.localeCompare(b.fecha) || ordenarBanco(a, b))
  const sinFecha = ideas.filter((i) => !i.fecha).sort(ordenarBanco)

  // Las que no tienen fecha van agrupadas por canal; «sin decidir», al final.
  const grupos = new Map()
  sinFecha.forEach((i) => grupos.set(canalDe(i), [...(grupos.get(canalDe(i)) || []), i]))
  const canales = [...grupos.keys()].sort((a, b) => (a === SIN_CANAL) - (b === SIN_CANAL) || a.localeCompare(b))

  return `<!doctype html><html lang="es"><head><meta charset="utf-8">
<title>Ideas de contenido</title>
<style>
  @page { size: A4; margin: 14mm; }
  body { font-family: Helvetica, Arial, sans-serif; color: #111; font-size: 10pt; line-height: 1.4; max-width: 900px; margin: 0 auto; }
  h1 { font-size: 17pt; margin: 0 0 2px; color: #008A41; }
  h2 { font-size: 12pt; margin: 20px 0 6px; break-after: avoid; }
  .sub { color: #555; margin: 0 0 4px; }
  .nota { border: 1px solid #bbb; padding: 6px 10px; margin: 10px 0; }
  table { width: 100%; border-collapse: collapse; }
  th { text-align: left; font-size: 8.5pt; color: #555; border-bottom: 1.5px solid #008A41; padding: 4px 6px; }
  td { vertical-align: top; border-bottom: 1px solid #ddd; padding: 6px; }
  tr { break-inside: avoid; }
  .n { width: 22px; color: #777; }
  .f { width: 88px; }
  .c { width: 82px; font-size: 9pt; }
  .desc { color: #444; font-size: 9pt; margin-top: 2px; white-space: pre-line; }
</style></head><body>
  <h1>Ideas de contenido</h1>
  <p class="sub">${ideas.length} en total · ${programadas.length} con fecha · ${sinFecha.length} sin fecha · ${esc(new Date().toLocaleDateString('es-ES'))}</p>
  ${nota ? `<div class="nota">${esc(nota)}</div>` : ''}
  ${programadas.length ? `<h2>Programadas (${programadas.length})</h2>${tabla(programadas, true)}` : ''}
  ${canales.map((c) => `<h2>Sin fecha · ${esc(c)} (${grupos.get(c).length})</h2>${tabla(grupos.get(c), false)}`).join('')}
</body></html>`
}

export function imprimirIdeas(ideas) {
  const w = window.open('', '_blank')
  if (!w) {
    alert('El navegador ha bloqueado la ventana. Permite las ventanas emergentes para descargar el PDF.')
    return
  }
  const lanzar = '<script>window.onload = function () { setTimeout(function () { window.print() }, 250) }</script></body>'
  w.document.write(htmlIdeas(ideas).replace('</body>', () => lanzar))
  w.document.close()
}
