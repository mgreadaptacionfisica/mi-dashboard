import CalendarioContenido from './CalendarioContenido'

// 📅 Calendario de contenido: sección propia del menú (antes pestaña de
// «Operaciones», partida el 2026-12-13). Tiene sus tres vistas: Calendario,
// Listado de ideas y Semana de historias. La pestaña «🎬 Para editar»
// (vídeos asignados a cada editor) se quitó a propósito porque ya no se
// usaba; las columnas de la idea (editores, portada, estado) siguen igual.
export default function SeccionContenido({ contenidoIdeas = [], setContenidoIdeas, team }) {
  return (
    <>
      <header className="topbar">
        <div>
          <div className="topbar-title">Calendario de contenido</div>
          <div className="topbar-subtitle">Ideas, calendario e historias para redes sociales</div>
        </div>
      </header>
      <main className="page-content">
        <CalendarioContenido ideas={contenidoIdeas} setIdeas={setContenidoIdeas} equipoContenido={team?.contenido || []} />
      </main>
    </>
  )
}
