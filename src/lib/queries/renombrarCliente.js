import { supabase } from '../supabaseClient'
import { avisaErrorGuardado } from '../avisosGuardado'

// Renombrado en cascada del historial de un cliente. El panel enlaza el
// historial de cada cliente por su NOMBRE (cliente_nombre) en vez de por un
// id estable, así que al corregir el nombre en la ficha hay que arrastrar
// ese cambio a todas las tablas que dependen de él — si no, el historial se
// queda colgando del nombre viejo y "desaparece" (es justo lo que pasó con
// Hilde Nieto/Niego). Esto lo automatiza: al cambiar el nombre de un
// cliente se actualiza cliente_nombre en las 6 tablas de una vez.
const TABLAS_HISTORIAL = [
  'seguimientos',
  'contactos_semanales',
  'valoraciones_clientes',
  'objetivos_cliente_fase',
  'revisiones_semanales_cliente',
  // Problemas del cliente (qué le pasa y qué hemos hecho): sin esto, al
  // renombrar se perderían de vista justo los problemas que siguen abiertos.
  'problemas_cliente',
  // Respuestas a las 🤖 propuestas de progresión (migración 70). Ojo: su id
  // lleva el nombre dentro ("cliente|semana|…"); tras renombrar, las de
  // semanas ya respondidas quedan como historial y las propuestas nuevas
  // salen con el nombre nuevo, que es lo que importa.
  'propuestas_progresion',
  // Comentarios semanales que Raúl ya ha leído (migración 82): sin esto, al
  // renombrar volverían a salir como nuevos en el Dashboard.
  'comentarios_leidos',
]

export async function renombrarClienteEnHistorial(nombreViejo, nombreNuevo) {
  if (!supabase) return
  const viejo = (nombreViejo || '').trim()
  const nuevo = (nombreNuevo || '').trim()
  if (!viejo || !nuevo || viejo === nuevo) return
  for (const tabla of TABLAS_HISTORIAL) {
    const { error } = await supabase.from(tabla).update({ cliente_nombre: nuevo }).eq('cliente_nombre', viejo)
    // Nota: seguimientos/contactos_semanales/revisiones_semanales_cliente
    // tienen unique(cliente_nombre, semana). En un renombrado normal (el
    // nombre nuevo no tenía datos previos) no hay conflicto. Si algún día
    // chocara —porque ya existiera una fila con el nombre nuevo esa misma
    // semana— el update de esa tabla fallaría aquí y habría que fusionar a
    // mano como se hizo con Hilde; se registra el error para detectarlo.
    if (error) avisaErrorGuardado(`[renombrarCliente] ${tabla}:`, error)
  }
}
