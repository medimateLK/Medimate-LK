DROP POLICY IF EXISTS messages_update_read ON public.messages;
CREATE POLICY messages_update_read ON public.messages
FOR UPDATE TO authenticated
USING (
  recipient_user_id=(SELECT auth.uid())
  AND app_private.can_access_patient(patient_id)
)
WITH CHECK (
  recipient_user_id=(SELECT auth.uid())
  AND app_private.can_access_patient(patient_id)
);
