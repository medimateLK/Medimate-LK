-- Phase A/B: Guardian-only medicine writes, doctor profile state, and schedule toggle.
DROP POLICY IF EXISTS medicines_insert ON public.medicines;
CREATE POLICY medicines_insert ON public.medicines FOR INSERT TO authenticated WITH CHECK (app_private.can_manage_patient(patient_id) AND created_by=(SELECT auth.uid()));
DROP POLICY IF EXISTS medicines_update ON public.medicines;
CREATE POLICY medicines_update ON public.medicines FOR UPDATE TO authenticated USING (app_private.can_manage_patient(patient_id)) WITH CHECK (app_private.can_manage_patient(patient_id));
DROP POLICY IF EXISTS doctor_profiles_update ON public.doctor_profiles;
CREATE POLICY doctor_profiles_update ON public.doctor_profiles FOR UPDATE TO authenticated USING (doctor_user_id=(SELECT auth.uid()) AND verification_status IN ('pending','self_registered','verified')) WITH CHECK (doctor_user_id=(SELECT auth.uid()) AND verification_status IN ('pending','self_registered','verified'));
GRANT UPDATE (full_name,phone,gender,avatar_variant) ON public.profiles TO authenticated;
CREATE OR REPLACE FUNCTION public.toggle_medication_schedule(p_schedule_id uuid) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE v_patient uuid;v_state boolean;
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Authentication required' USING ERRCODE='42501';END IF;
 SELECT patient_id,is_active INTO v_patient,v_state FROM public.medication_schedules WHERE id=p_schedule_id FOR UPDATE;
 IF NOT FOUND OR NOT app_private.can_manage_patient(v_patient) OR NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=auth.uid() AND role='guardian' AND account_status='active') THEN RAISE EXCEPTION 'Guardian access required' USING ERRCODE='42501';END IF;
 UPDATE public.medication_schedules SET is_active=NOT v_state,updated_at=now() WHERE id=p_schedule_id;
 RETURN NOT v_state;
END $$;
REVOKE ALL ON FUNCTION public.toggle_medication_schedule(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.toggle_medication_schedule(uuid) TO authenticated;