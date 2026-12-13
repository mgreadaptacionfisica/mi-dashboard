// Genera los PDF de los leadmagnets de tipo «recurso» (semáforo, plantilla
// del manguito…) en public/leadmagnets/, que es lo que descarga el botón
// «⬇️ Descargar PDF» de su página.
//
// Por qué un PDF fijo y no window.print(): Safari sacaba el PDF en blanco y
// en el navegador de Instagram (por donde llega casi todo el mundo, desde el
// DM) imprimir no funciona. Un archivo descargable va en todos. Los TESTS
// siguen con window.print() porque su resultado depende de cada persona.
//
// HAY QUE VOLVER A EJECUTARLO cada vez que se cambie el texto de un recurso
// en src/data/leadmagnets.js; si no, el PDF descargado será el viejo.
//
// Cómo (con Google Chrome instalado):
//   1. Arranca el panel con un Supabase FALSO, para que rellenar el
//      formulario no cree contactos de verdad en leadmagnet_leads:
//        VITE_SUPABASE_URL=http://127.0.0.1:9 VITE_SUPABASE_PUBLISHABLE_KEY=falsa npx vite --port 5199
//   2. En otra terminal:  node scripts/pdf-leadmagnets.mjs
//   3. Commit de public/leadmagnets/*.pdf
import { spawn } from 'child_process'
import fs from 'fs'
import os from 'os'
import path from 'path'
import { LEADMAGNETS } from '../src/data/leadmagnets.js'

const BASE = process.env.BASE || 'http://localhost:5199'
const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const SALIDA = path.resolve('public/leadmagnets')
const esperar = (ms) => new Promise((r) => setTimeout(r, ms))

// Si el panel apunta al Supabase de verdad, cada PDF crearía un contacto.
const env = fs.existsSync('.env.local') ? fs.readFileSync('.env.local', 'utf8') : ''
const urlReal = (env.match(/VITE_SUPABASE_URL=(.+)/) || [])[1]?.trim()
const html = await fetch(BASE).then((r) => r.text()).catch(() => '')
if (!html) { console.error(`No responde ${BASE}: arranca primero el panel (ver arriba).`); process.exit(1) }

const perfil = fs.mkdtempSync(path.join(os.tmpdir(), 'pdf-lm-'))
const chrome = spawn(CHROME, ['--headless=new', '--remote-debugging-port=9333', `--user-data-dir=${perfil}`, 'about:blank'])
let ws
for (let i = 0; i < 40 && !ws; i++) {
  try {
    const p = (await (await fetch('http://127.0.0.1:9333/json')).json()).find((x) => x.type === 'page')
    if (p) ws = new WebSocket(p.webSocketDebuggerUrl)
  } catch (e) { /* aún arrancando */ }
  await esperar(250)
}
if (ws.readyState !== 1) await new Promise((r) => { ws.onopen = r })
let id = 0
const pendientes = {}
ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id && pendientes[m.id]) { pendientes[m.id](m); delete pendientes[m.id] } }
const cdp = (method, params = {}) => new Promise((r) => { const i = ++id; pendientes[i] = r; ws.send(JSON.stringify({ id: i, method, params })) })
const evaluar = async (expr) => (await cdp('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true })).result?.result?.value

// Comprobación de seguridad: el navegador tiene que estar hablando con el
// Supabase falso, nunca con el real.
await cdp('Page.enable')
await cdp('Network.enable')
let tocaSupabaseReal = false
ws.addEventListener('message', (e) => {
  const m = JSON.parse(e.data)
  if (m.method === 'Network.requestWillBeSent' && urlReal && m.params.request.url.startsWith(urlReal)) tocaSupabaseReal = true
})

async function generar(lm, variante, indiceVariante) {
  await cdp('Page.navigate', { url: `${BASE}${lm.ruta}` })
  await esperar(3000)
  // Rellena el formulario como lo haría una persona (los inputs de React
  // necesitan el setter nativo + evento para enterarse del cambio).
  await evaluar(`(() => {
    const poner = (el, v) => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })) }
    ${variante ? `document.querySelectorAll('input[name=variante]')[${indiceVariante}].click()` : ''}
    const campos = [...document.querySelectorAll('input.cp-input')]
    poner(campos[0], 'PDF'); poner(campos[1], '600000000')
    document.querySelector('.lm-acepto input').click()
    document.querySelector('form button[type=submit]').click()
  })()`)
  await esperar(3500)
  if (tocaSupabaseReal) throw new Error('El panel está usando el Supabase REAL: para y arráncalo con el falso.')
  if (!(await evaluar('!!document.querySelector(".lm-seccion")'))) throw new Error(`No ha salido el recurso de ${lm.slug}`)
  const pdf = await cdp('Page.printToPDF', {
    printBackground: true, paperWidth: 8.27, paperHeight: 11.69, // A4
    marginTop: 0.4, marginBottom: 0.4, marginLeft: 0.4, marginRight: 0.4,
  })
  const nombre = `${lm.slug}${variante ? `-${variante}` : ''}.pdf`
  fs.writeFileSync(path.join(SALIDA, nombre), Buffer.from(pdf.result.data, 'base64'))
  console.log('✓', nombre)
}

try {
  fs.mkdirSync(SALIDA, { recursive: true })
  for (const lm of LEADMAGNETS.filter((l) => l.tipo === 'recurso')) {
    if (lm.preguntaVariante) {
      for (const [i, [v]] of lm.preguntaVariante.opciones.entries()) await generar(lm, v, i)
    } else {
      await generar(lm)
    }
  }
} catch (e) {
  console.error('✗', e.message)
  process.exitCode = 1
} finally {
  chrome.kill()
  // Chrome tarda un momento en soltar su carpeta temporal: si no se deja
  // borrar, el sistema la limpia solo.
  try { fs.rmSync(perfil, { recursive: true, force: true }) } catch (e) { /* no pasa nada */ }
  process.exit()
}
