-- Consolidate equivalent SELECT policies without changing the effective access set.
DROP POLICY IF EXISTS devices_select_linked_patient ON public.devices;
DROP POLICY IF EXISTS devices_select ON public.devices;
CREATE POLICY devices_select
ON public.devices FOR SELECT TO authenticated
USING (
  app_private.can_manage_patient(patient_id)
  OR EXISTS (
    SELECT 1 FROM public.patient_profiles pp
    WHERE pp.id = public.devices.patient_id
      AND pp.linked_user_id = (SELECT auth.uid())
  )
);

DROP POLICY IF EXISTS device_events_select_linked_patient ON public.device_events;
DROP POLICY IF EXISTS events_select ON public.device_events;
CREATE POLICY events_select
ON public.device_events FOR SELECT TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.devices d
    WHERE d.id = public.device_events.device_id
      AND app_private.can_manage_patient(d.patient_id)
  )
  OR EXISTS (
    SELECT 1
    FROM public.devices d
    JOIN public.patient_profiles pp ON pp.id = d.patient_id
    WHERE d.id = public.device_events.device_id
      AND pp.linked_user_id = (SELECT auth.uid())
  )
);
