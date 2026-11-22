import { supabase } from '../supabaseClient'
import { leerTodo } from './leerTodo'
import { avisaErrorGuardado } from '../avisosGuardado'

// Comentarios semanales del equipo que Raúl ya ha leído (migración 82). Solo
// admin por RLS: para el resto el fetch vuelve vacío y no pasa nada.

function fromRow(row) {
  return {
    clienteNombre: row.cliente_nombre,
    semana: row.semana,
    texto: row.texto || '',
    leidoEn: row.leido_en,
  }
}

function toRow(l) {
  return {
    cliente_nombre: l.clienteNombre,
    semana: l.semana,
    texto: l.texto || '',
    leido_en: l.leidoEn || new Date().toISOString(),
  }
}

export async function fetchComentariosLeidos() {
  if (!supabase) return null
  const { data, error } = await leerTodo('comentarios_leidos')
  if (error) {
    console.error('[comentariosLeidos] fetch error:', error.message)
    return null
  }
  return data.map(fromRow)
}

// Varias de golpe (el "Marcar todos como leídos").
export async function upsertComentariosLeidosRemote(lista) {
  if (!supabase || !lista.length) return
  const { error } = await supabase
    .from('comentarios_leidos')
    .upsert(lista.map(toRow), { onConflict: 'cliente_nombre,semana' })
  if (error) avisaErrorGuardado('[comentariosLeidos] upsert error:', error)
}
