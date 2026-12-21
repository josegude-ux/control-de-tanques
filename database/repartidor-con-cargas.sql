-- Control de Tanques 0.10.12 — Repartidor que también hace cargas.
-- Nueva marca tanques_members.can_load (por defecto false: nadie gana permisos).
-- Con ella, un repartidor activo puede registrar además movimientos CARGA de ambos vehículos.
-- No puede ajustar existencias, planificar, editar clientes ni gestionar accesos.
-- No modifica registros. Reversible: definición anterior en vehiculos-flexibles-reparto.sql y quitar la columna.

alter table public.tanques_members add column if not exists can_load boolean not null default false;

-- Quien solicita acceso no puede concederse la marca.
drop policy if exists member_request on public.tanques_members;
create policy member_request on public.tanques_members for insert to authenticated
 with check(user_id=(select auth.uid()) and role='pendiente' and not active and vehicle is null and not can_load);

create or replace function tanques_private.can_write(k text, v text, p jsonb) returns boolean
language sql stable security definer set search_path='' as $$
 select (select auth.uid()) is not null and exists(select 1 from public.tanques_members m where m.user_id=(select auth.uid()) and m.active and (
 m.role='gerencia' or
 (m.role='almacen' and ((k='movement' and p->>'type'='CARGA') or k='adjustment')) or
 (m.role='reparto' and v in ('camion','furgoneta') and (k in ('visit','provisional') or (k='movement' and (p->>'type'='DESCARGA' or (m.can_load and p->>'type'='CARGA')))))))
$$;
revoke all on function tanques_private.can_write(text,text,jsonb) from public;
grant execute on function tanques_private.can_write(text,text,jsonb) to authenticated;
