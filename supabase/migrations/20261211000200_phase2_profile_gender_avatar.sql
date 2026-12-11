-- Phase 2 profile and avatar schema; applied to Supabase production.
alter table public.profiles add column if not exists gender text;
alter table public.profiles add column if not exists avatar_variant text;
alter table public.patient_profiles add column if not exists avatar_variant text;
update public.patient_profiles set gender=lower(trim(gender)) where gender is not null and lower(trim(gender)) in ('male','female','other','prefer_not_to_say');
alter table public.profiles drop constraint if exists profiles_gender_allowed;
alter table public.profiles add constraint profiles_gender_allowed check (gender is null or gender in ('male','female','other','prefer_not_to_say'));
alter table public.patient_profiles drop constraint if exists patient_profiles_gender_allowed;
alter table public.patient_profiles add constraint patient_profiles_gender_allowed check (gender is null or gender in ('male','female','other','prefer_not_to_say'));
alter table public.profiles drop constraint if exists profiles_avatar_variant_allowed;
alter table public.profiles add constraint profiles_avatar_variant_allowed check (avatar_variant is null or avatar_variant in ('auto','doctor_male','doctor_female','guardian_male','guardian_female','patient_child_male','patient_child_female','patient_young_male','patient_young_female','patient_adult_male','patient_adult_female','patient_senior_male','patient_senior_female','neutral'));
alter table public.patient_profiles drop constraint if exists patient_profiles_avatar_variant_allowed;
alter table public.patient_profiles add constraint patient_profiles_avatar_variant_allowed check (avatar_variant is null or avatar_variant in ('auto','doctor_male','doctor_female','guardian_male','guardian_female','patient_child_male','patient_child_female','patient_young_male','patient_young_female','patient_adult_male','patient_adult_female','patient_senior_male','patient_senior_female','neutral'));
drop policy if exists patient_profiles_update on public.patient_profiles;
create policy patient_profiles_update on public.patient_profiles for update to authenticated using (app_private.can_manage_patient(id) or linked_user_id=(select auth.uid())) with check (app_private.can_manage_patient(id) or linked_user_id=(select auth.uid()));
revoke update on public.patient_profiles from authenticated;
grant update (full_name,date_of_birth,gender,phone,email,address,emergency_contact_name,emergency_contact_phone,medical_notes,avatar_variant) on public.patient_profiles to authenticated;
