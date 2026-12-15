-- 84 · Recuperar quién llevaba a los clientes dados de baja (Raúl, 15-12-2026)
--
-- Hasta ahora, al pasar un cliente a NO ACTIVO el panel le quitaba los
-- profesionales, y el pago del equipo (que se calcula con esa asignación)
-- lo perdía también en los meses ya trabajados. El panel ya no los quita,
-- pero en las bajas antiguas el dato se borró. Aquí se deduce de quién
-- cerraba sus semanas (revisiones_semanales_cliente) y de quién respondía
-- sus propuestas (propuestas_progresion).
--
-- Solo toca bajas SIN ningún profesional, así que se puede repetir y no
-- pisa lo puesto a mano. El CEO se excluye: no cobra por cliente, y a veces
-- cierra semanas de clientes de otros.
--
-- Es una deducción: REVISA la lista que sale al final. Lo que falte o esté
-- mal se corrige en Clientes (filtro NO ACTIVO, columna de profesionales).

with huellas as (
  select cliente_nombre, lower(trim(revisado_por)) as quien
  from public.revisiones_semanales_cliente
  where coalesce(trim(revisado_por), '') <> ''
  union
  select cliente_nombre, lower(trim(respondido_por))
  from public.propuestas_progresion
  where coalesce(trim(respondido_por), '') <> ''
),
deducidos as (
  select h.cliente_nombre, array_agg(distinct m.nombre) as nombres
  from huellas h
  join public.miembros_equipo m
    on h.quien in (lower(trim(m.email)), lower(trim(m.nombre)))
  where m.area = 'tecnico'
    and coalesce(m.rol, '') not ilike '%ceo%'
  group by h.cliente_nombre
)
update public.clientes c
set trabajadores = d.nombres
from deducidos d
where d.cliente_nombre = c.nombre
  and upper(c.estado) = 'NO ACTIVO'
  and coalesce(cardinality(c.trabajadores), 0) = 0;

notify pgrst, 'reload schema';

-- Para revisar: todas las bajas con su fecha fin y quién las llevaba. Las
-- que salen vacías ({}) van primero: hay que asignarlas a mano si cuentan
-- para un mes sin pagar.
select nombre, fecha_inicio, fecha_fin, trabajadores
from public.clientes
where upper(estado) = 'NO ACTIVO'
order by coalesce(cardinality(trabajadores), 0), nombre;
