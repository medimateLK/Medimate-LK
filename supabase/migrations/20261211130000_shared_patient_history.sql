-- Shared patient history, visible only through existing patient RLS.
ALTER TABLE public.patient_profiles ADD COLUMN IF NOT EXISTS surgery_history text, ADD COLUMN IF NOT EXISTS chronic_conditions text, ADD COLUMN IF NOT EXISTS long_term_medications text, ADD COLUMN IF NOT EXISTS clinic_registrations text, ADD COLUMN IF NOT EXISTS allergies text;
GRANT UPDATE(surgery_history,chronic_conditions,long_term_medications,clinic_registrations,allergies) ON public.patient_profiles TO authenticated;
CREATE OR REPLACE FUNCTION app_private.touch_patient_profile() RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$
BEGIN NEW.updated_at=clock_timestamp(); RETURN NEW; END; $$;
DROP TRIGGER IF EXISTS patient_profile_touch ON public.patient_profiles;
CREATE TRIGGER patient_profile_touch BEFORE UPDATE ON public.patient_profiles FOR EACH ROW EXECUTE FUNCTION app_private.touch_patient_profile();
DO $$ BEGIN IF NOT EXISTS(SELECT 1 FROM pg_publication_tables WHERE pubname='supabase_realtime' AND schemaname='public' AND tablename='patient_profiles') THEN ALTER PUBLICATION supabase_realtime ADD TABLE public.patient_profiles; END IF; END $$;
-- Independent patient onboarding is explicit and requires a verified email.
CREATE OR REPLACE FUNCTION app_private.create_own_patient_profile() RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE u uuid:=auth.uid(); p public.profiles%ROWTYPE; em text; existing uuid;
BEGIN
 SELECT * INTO p FROM public.profiles WHERE id=u AND role='patient' AND account_status='active' AND role_confirmed FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'An active patient account is required'; END IF;
 SELECT lower(btrim(email)) INTO em FROM auth.users WHERE id=u AND email_confirmed_at IS NOT NULL;
 IF em IS NULL THEN RAISE EXCEPTION 'Confirm your email first'; END IF;
 SELECT id INTO existing FROM public.patient_profiles WHERE linked_user_id=u;
 IF existing IS NOT NULL THEN RETURN existing; END IF;
 IF nullif(btrim(p.full_name),'') IS NULL OR p.date_of_birth IS NULL OR p.date_of_birth>current_date THEN RAISE EXCEPTION 'Complete your name and date of birth first'; END IF;
 INSERT INTO public.patient_profiles(created_by,linked_user_id,full_name,date_of_birth,gender,phone,email) VALUES(u,u,p.full_name,p.date_of_birth,p.gender,p.phone,em) RETURNING id INTO existing;
 RETURN existing;
END; $$;
CREATE OR REPLACE FUNCTION public.create_own_patient_profile() RETURNS uuid LANGUAGE sql SET search_path='' AS $$ SELECT app_private.create_own_patient_profile(); $$;
CREATE OR REPLACE FUNCTION app_private.connect_guardian_by_patient_code(p_code text) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE u uuid:=auth.uid(); p uuid;
BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=u AND role='guardian' AND role_confirmed AND account_status='active') THEN RAISE EXCEPTION 'An active guardian account is required'; END IF;
 IF length(btrim(coalesce(p_code,'')))<>32 THEN RAISE EXCEPTION 'Invalid guardian invitation code'; END IF;
 UPDATE public.patient_profiles SET link_code=NULL WHERE upper(link_code)=upper(btrim(p_code)) AND linked_user_id IS NOT NULL AND created_by=linked_user_id RETURNING id INTO p;
 IF p IS NULL THEN RAISE EXCEPTION 'Invalid or already used guardian invitation code'; END IF;
 INSERT INTO public.guardian_patient_links(guardian_user_id,patient_id,relationship) VALUES(u,p,'Guardian') ON CONFLICT DO NOTHING;
 RETURN p;
END; $$;
CREATE OR REPLACE FUNCTION public.connect_guardian_by_patient_code(p_code text) RETURNS uuid LANGUAGE sql SET search_path='' AS $$ SELECT app_private.connect_guardian_by_patient_code(p_code); $$;
REVOKE ALL ON FUNCTION app_private.create_own_patient_profile(),public.create_own_patient_profile(),app_private.connect_guardian_by_patient_code(text),public.connect_guardian_by_patient_code(text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION app_private.create_own_patient_profile(),public.create_own_patient_profile(),app_private.connect_guardian_by_patient_code(text),public.connect_guardian_by_patient_code(text) TO authenticated;
