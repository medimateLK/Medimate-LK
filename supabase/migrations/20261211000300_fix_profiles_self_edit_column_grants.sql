-- Applied to production via Supabase migration fix_profiles_self_edit_column_grants.
-- Permit editing only non-authorization profile fields; keep row ownership enforced.
alter table public.profiles enable row level security;
drop policy if exists profiles_update_own on public.profiles;
create policy profiles_update_own on public.profiles
for update to authenticated
using (id = (select auth.uid()))
with check (id = (select auth.uid()));
revoke update on public.profiles from authenticated;
grant update (full_name, phone, gender, avatar_variant) on public.profiles to authenticated;
