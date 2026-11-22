-- 💬 Comentarios del equipo leídos por Raúl (Dashboard).
--
-- El comentario semanal de cada trabajador ("📝 Comentario semanal para
-- Raúl", columna seguimientos.comentarios) solo se veía entrando en el modal
-- o en 📝 Resúmenes. Ahora el Dashboard avisa de los que Raúl no ha leído, y
-- aquí se apunta cuáles ha leído.
--
-- Va en tabla aparte, NO como columna de seguimientos, a propósito: el panel
-- guarda la semana entera con upsert y una pestaña abierta de antes de un
-- técnico pisaría la marca de leído. Aquí solo escribe Raúl.
--
-- Se guarda el TEXTO leído: si el trabajador cambia luego el comentario, ya
-- no coincide y vuelve a salir como nuevo.
--
-- Va enlazada por NOMBRE (cliente_nombre), como el resto del historial: está
-- añadida a renombrarCliente.js.

-- `id` solo está porque leerTodo() pagina ordenando por id; la fila se
-- identifica por (cliente_nombre, semana), que es por lo que se hace upsert.
create table if not exists public.comentarios_leidos (
  id bigserial primary key,
  cliente_nombre text not null,
  semana text not null,
  texto text not null default '',
  leido_en timestamptz not null default now(),
  unique (cliente_nombre, semana)
);

alter table public.comentarios_leidos enable row level security;

-- Solo admin: es la bandeja de Raúl, nadie más la lee ni la escribe.
drop policy if exists "comentarios_leidos_admin" on public.comentarios_leidos;
create policy "comentarios_leidos_admin" on public.comentarios_leidos
  for all to authenticated
  using ((auth.jwt() -> 'app_metadata' ->> 'rol') = 'admin')
  with check ((auth.jwt() -> 'app_metadata' ->> 'rol') = 'admin');

notify pgrst, 'reload schema';
