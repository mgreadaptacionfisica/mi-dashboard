-- 📅 Calendario de contenido EN BLANCO (Raúl, 13-12-2026).
--
-- Raúl quiere volver a repartirlo todo desde cero con «🪄 Distribuir ideas»
-- y meter ideas nuevas. Se conservan las IDEAS; lo que se vacía es el
-- calendario:
--   1. Copia de seguridad de la tabla entera en contenido_ideas_copia_83
--      (por si hay que recuperar algo: ver el final del archivo).
--   2. Se BORRAN las piezas que crea el reparto automático: los cortes de
--      los vídeos largos (id «corte-…», con origen_id) y los días de
--      historias (id «historias-AAAA-MM-DD»). No son ideas: «Distribuir
--      ideas» los vuelve a crear al repartir.
--   3. Las ideas vuelven al Listado de ideas SIN FECHA, también las que ya
--      estaban publicadas (lo decidió Raúl: calendario totalmente en
--      blanco), y lo publicado vuelve a «Idea» para que no cuente como
--      publicado en un día futuro si se reparte otra vez.
--
-- ⚠️ EJECUTAR UNA SOLA VEZ. Es seguro repetirla mientras el calendario siga
-- vacío (la copia solo se crea la primera vez y no se pisa), pero si se
-- vuelve a ejecutar DESPUÉS de redistribuir, vaciaría el calendario nuevo.
--
-- Para ver ANTES qué va a pasar (opcional, ejecútalo solo):
--   select
--     count(*) filter (where id like 'corte-%' or id like 'historias-%' or origen_id is not null) as se_borran,
--     count(*) filter (where not (id like 'corte-%' or id like 'historias-%' or origen_id is not null) and fecha is not null) as vuelven_al_listado,
--     count(*) filter (where not (id like 'corte-%' or id like 'historias-%' or origen_id is not null) and fecha is null) as ya_en_el_listado
--   from public.contenido_ideas;

-- 1) Copia de seguridad (solo la primera vez).
create table if not exists public.contenido_ideas_copia_83 as
  select * from public.contenido_ideas;

-- La copia no la lee el panel: solo admin, por si acaso.
alter table public.contenido_ideas_copia_83 enable row level security;
drop policy if exists "contenido_ideas_copia_83_admin" on public.contenido_ideas_copia_83;
create policy "contenido_ideas_copia_83_admin" on public.contenido_ideas_copia_83
  for all to authenticated
  using ((auth.jwt() -> 'app_metadata' ->> 'rol') = 'admin')
  with check ((auth.jwt() -> 'app_metadata' ->> 'rol') = 'admin');

-- 2) Fuera los cortes y las historias generados por el reparto.
delete from public.contenido_ideas
where id like 'corte-%'
   or id like 'historias-%'
   or origen_id is not null;

-- 3) Las ideas, al Listado sin fecha.
update public.contenido_ideas
set fecha = null,
    estado = case when estado = 'Publicado' then 'Idea' else estado end
where fecha is not null or estado = 'Publicado';

notify pgrst, 'reload schema';

-- Para DESHACERLO (dejarlo como estaba antes de esta migración):
--   delete from public.contenido_ideas;
--   insert into public.contenido_ideas select * from public.contenido_ideas_copia_83;
-- Cuando ya no haga falta la copia:  drop table public.contenido_ideas_copia_83;
