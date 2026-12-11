-- Phase 1 production migration: already applied to project ydoshqpfdcquryungybs.
-- Safe to re-run: publication membership checked before ADD.
do $$ begin
 if not exists (select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='messages') then
  alter publication supabase_realtime add table public.messages;
 end if;
 if not exists (select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='notifications') then
  alter publication supabase_realtime add table public.notifications;
 end if;
end $$;
create or replace function public.protect_doctor_verification_fields()
returns trigger language plpgsql set search_path = public, pg_temp as $$
begin
 if auth.uid() is not null and
   (new.verification_status is distinct from old.verification_status
    or new.doctor_user_id is distinct from old.doctor_user_id
    or new.invite_code is distinct from old.invite_code) then
  raise exception 'Doctor verification, owner and invite code cannot be changed by a client';
 end if;
 return new;
end $$;
drop trigger if exists protect_doctor_verification_fields_trigger on public.doctor_profiles;
create trigger protect_doctor_verification_fields_trigger before update on public.doctor_profiles
for each row execute function public.protect_doctor_verification_fields();
drop policy if exists doctor_profiles_update on public.doctor_profiles;
create policy doctor_profiles_update on public.doctor_profiles for update to authenticated
using (doctor_user_id = (select auth.uid()))
with check (doctor_user_id = (select auth.uid()) and verification_status in ('pending','verified'));
drop policy if exists guardian_links_select on public.guardian_patient_links;
create policy guardian_links_select on public.guardian_patient_links for select to authenticated
using (app_private.can_access_patient(patient_id));
drop policy if exists doctor_patient_select on public.doctor_patient_links;
create policy doctor_patient_select on public.doctor_patient_links for select to authenticated
using (app_private.can_access_patient(patient_id));
