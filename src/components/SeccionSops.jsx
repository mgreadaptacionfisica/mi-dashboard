import SOPs from './SOPs'

// 📋 SOPs: sección propia del menú (antes era una pestaña de «Operaciones»,
// que se partió en dos el 2026-12-13 a petición de Raúl). La ven admin,
// contenido y técnico; el técnico solo lee (sus protocolos de
// entrenamiento/valoración).
export default function SeccionSops({ sops = [], setSops, rol }) {
  return (
    <>
      <header className="topbar">
        <div>
          <div className="topbar-title">SOPs</div>
          <div className="topbar-subtitle">SOPs y protocolos del equipo</div>
        </div>
      </header>
      <main className="page-content">
        <SOPs sops={sops} setSops={setSops} puedeEditar={rol !== 'tecnico'} />
      </main>
    </>
  )
}
