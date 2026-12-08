-- Supabase production migration (applied to project ydoshqpfdcquryungybs)
-- See the commit message for the RLS recursion and orphan-rollback rationale.
-- Remove recursive policy evaluation between patient_profiles and relationship tables.
-- Guardian relationship rows are visible only to the Guardian who owns them.
drop policy if exists patient_profiles_select on public.patient_profiles;
create policy patient_profiles_select
on public.patient_profiles
for select
to authenticated
using (
  created_by = (select auth.uid())
  or linked_user_id = (select auth.uid())
  or app_private.can_access_patient(id)
);

drop policy if exists guardian_links_select on public.guardian_patient_links;
create policy guardian_links_select
on public.guardian_patient_links
for select
to authenticated
using (guardian_user_id = (select auth.uid()));

-- The client creates a patient row and then creates its Guardian link.
-- If that second step fails, the creator must be able to clean up the orphan.
drop policy if exists patient_profiles_delete on public.patient_profiles;
create policy patient_profiles_delete
on public.patient_profiles
for delete
to authenticated
using (
  app_private.can_manage_patient(id)
  or created_by = (select auth.uid())
);

comment on policy patient_profiles_select on public.patient_profiles is
  'Creator, linked patient, Guardian and verified doctor access is resolved without querying patient_profiles recursively.';
comment on policy guardian_links_select on public.guardian_patient_links is
  'Guardian can read only their own patient-link rows; prevents relationship-table policy recursion.';
comment on policy patient_profiles_delete on public.patient_profiles is
  'A Guardian can delete managed patient profiles; the creator can also clean up an incomplete profile if initial linking fails.';

