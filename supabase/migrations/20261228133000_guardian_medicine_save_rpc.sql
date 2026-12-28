-- Secure Guardian-only medicine writes.
-- Keep browser table grants SELECT-only; perform validated writes through this RPC.
CREATE OR REPLACE FUNCTION public.save_patient_medicine(
  p_medicine_id uuid,
  p_patient_id uuid,
  p_name text,
  p_strength text,
  p_dosage_form text,
  p_dose_amount numeric,
  p_dose_unit text,
  p_route text,
  p_instructions text,
  p_is_active boolean
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
SET row_security = 'off'
AS $function$
DECLARE
  v_user_id uuid := auth.uid();
  v_saved_id uuid;
  v_name text := nullif(btrim(p_name), '');
  v_unit text := nullif(btrim(p_dose_unit), '');
  v_route text := coalesce(nullif(btrim(p_route), ''), 'Oral');
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required.' USING ERRCODE = '42501';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.id = v_user_id
      AND p.role = 'guardian'
      AND p.account_status = 'active'
  ) OR NOT app_private.can_manage_patient(p_patient_id) THEN
    RAISE EXCEPTION 'Only the linked active Guardian can manage this medicine.' USING ERRCODE = '42501';
  END IF;

  IF p_patient_id IS NULL OR v_name IS NULL OR length(v_name) > 160
     OR p_dose_amount IS NULL OR p_dose_amount <= 0
     OR v_unit IS NULL OR length(v_unit) > 40
     OR length(coalesce(p_strength, '')) > 120
     OR length(coalesce(p_dosage_form, '')) > 80
     OR length(v_route) > 80
     OR length(coalesce(p_instructions, '')) > 2000
     OR p_is_active IS NULL THEN
    RAISE EXCEPTION 'Medicine details are incomplete or invalid. Check the name, dose, unit and field lengths.'
      USING ERRCODE = '22023';
  END IF;

  IF p_medicine_id IS NULL THEN
    INSERT INTO public.medicines (
      patient_id, created_by, name, strength, dosage_form,
      dose_amount, dose_unit, route, instructions, is_active
    )
    VALUES (
      p_patient_id, v_user_id, v_name,
      nullif(btrim(p_strength), ''),
      nullif(btrim(p_dosage_form), ''),
      p_dose_amount, v_unit, v_route,
      nullif(btrim(p_instructions), ''), p_is_active
    )
    RETURNING id INTO v_saved_id;
  ELSE
    PERFORM 1 FROM public.medicines m
    WHERE m.id = p_medicine_id AND m.patient_id = p_patient_id
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Medicine not found for the selected patient.' USING ERRCODE = '42501';
    END IF;

    IF NOT p_is_active AND EXISTS (
      SELECT 1
      FROM public.medication_schedules s
      WHERE s.patient_id = p_patient_id
        AND s.is_active = true
        AND s.medicine_id = p_medicine_id
    ) THEN
      RAISE EXCEPTION 'This medicine is assigned to an active schedule. Pause or edit that schedule before deactivating the medicine.'
        USING ERRCODE = '23514';
    END IF;

    IF NOT p_is_active AND EXISTS (
      SELECT 1
      FROM public.medication_schedule_items si
      JOIN public.medication_schedules s ON s.id = si.schedule_id
      WHERE s.patient_id = p_patient_id
        AND s.is_active = true
        AND si.medicine_id = p_medicine_id
    ) THEN
      RAISE EXCEPTION 'This medicine is assigned to an active multi-medicine schedule. Edit that schedule before deactivating the medicine.'
        USING ERRCODE = '23514';
    END IF;

    UPDATE public.medicines
       SET name = v_name,
           strength = nullif(btrim(p_strength), ''),
           dosage_form = nullif(btrim(p_dosage_form), ''),
           dose_amount = p_dose_amount,
           dose_unit = v_unit,
           route = v_route,
           instructions = nullif(btrim(p_instructions), ''),
           is_active = p_is_active,
           updated_at = now()
     WHERE id = p_medicine_id
       AND patient_id = p_patient_id
     RETURNING id INTO v_saved_id;
  END IF;

  IF v_saved_id IS NULL THEN
    RAISE EXCEPTION 'Medicine could not be saved.' USING ERRCODE = '23514';
  END IF;

  RETURN v_saved_id;
END;
$function$;

REVOKE ALL ON FUNCTION public.save_patient_medicine(uuid, uuid, text, text, text, numeric, text, text, text, boolean)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_patient_medicine(uuid, uuid, text, text, text, numeric, text, text, text, boolean)
  TO authenticated;
