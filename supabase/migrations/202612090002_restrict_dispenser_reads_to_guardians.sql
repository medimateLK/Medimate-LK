drop policy if exists devices_select on public.devices;
create policy devices_select
on public.devices
for select
to authenticated
using (app_private.can_manage_patient(patient_id));

drop policy if exists slots_select on public.device_slots;
create policy slots_select
on public.device_slots
for select
to authenticated
using (
  exists (
    select 1
    from public.devices d
    where d.id = device_slots.device_id
      and app_private.can_manage_patient(d.patient_id)
  )
);

drop policy if exists events_select on public.device_events;
create policy events_select
on public.device_events
for select
to authenticated
using (
  exists (
    select 1
    from public.devices d
    where d.id = device_events.device_id
      and app_private.can_manage_patient(d.patient_id)
  )
);
