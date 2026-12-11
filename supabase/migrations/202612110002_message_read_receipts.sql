-- Allow a user to mark only messages addressed to themselves as read.
ALTER TABLE public.messages ADD COLUMN IF NOT EXISTS read_at timestamptz;
DROP POLICY IF EXISTS messages_update_read ON public.messages;
CREATE POLICY messages_update_read ON public.messages
FOR UPDATE TO authenticated
USING (recipient_user_id=(SELECT auth.uid()))
WITH CHECK (recipient_user_id=(SELECT auth.uid()));
REVOKE UPDATE ON public.messages FROM anon,authenticated;
GRANT UPDATE(read_at) ON public.messages TO authenticated;
