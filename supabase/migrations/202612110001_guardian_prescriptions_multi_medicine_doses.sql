-- Guardian-managed prescription records and multiple medicines in one dose slot.
CREATE TABLE IF NOT EXISTS public.medication_schedule_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  schedule_id uuid NOT NULL REFERENCES public.medication_schedules(id) ON DELETE CASCADE,
  medicine_id uuid NOT NULL REFERENCES public.medicines(id) ON DELETE RESTRICT,
  dose_amount numeric NOT NULL CHECK (dose_amount > 0),
  dose_unit text NOT NULL CHECK (length(btrim(dose_unit)) > 0),
  position smallint NOT NULL DEFAULT 1 CHECK (position BETWEEN 1 AND 10),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(schedule_id, medicine_id),
  UNIQUE(schedule_id, position)
);
ALTER TABLE public.medication_schedule_items ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS schedule_items_select ON public.medication_schedule_items;
CREATE POLICY schedule_items_select ON public.medication_schedule_items
FOR SELECT TO authenticated USING (
  EXISTS (
    SELECT 1 FROM public.medication_schedules s
    WHERE s.id = schedule_id AND app_private.can_access_patient(s.patient_id)
  )
);
REVOKE ALL ON public.medication_schedule_items FROM anon, authenticated;
GRANT SELECT ON public.medication_schedule_items TO authenticated;

CREATE OR REPLACE FUNCTION app_private.save_medication_schedule_bundle(
  p_schedule_id uuid,p_patient_id uuid,p_medicine_id uuid,p_device_id uuid,p_slot_number integer,
  p_days_of_week smallint[],p_scheduled_time time,p_dose_amount numeric,p_dose_unit text,
  p_reminder_minutes integer[],p_start_date date,p_end_date date,p_is_active boolean,p_items jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
SET row_security = 'off'
AS $function$
DECLARE
  v_saved jsonb;
  v_schedule_id uuid;
  v_item jsonb;
  v_medicine_id uuid;
  v_amount numeric;
  v_unit text;
  v_position integer := 0;
  v_count integer := 0;
  v_result jsonb;
BEGIN
  IF auth.uid() IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.profiles p WHERE p.id=auth.uid() AND p.role='guardian' AND p.account_status='active'
  ) OR NOT app_private.can_manage_patient(p_patient_id) THEN
    RAISE EXCEPTION 'Only the linked active Guardian can manage this schedule.' USING ERRCODE='42501';
  END IF;
  IF jsonb_typeof(p_items) IS DISTINCT FROM 'array' OR jsonb_array_length(p_items)<1 OR jsonb_array_length(p_items)>10 THEN
    RAISE EXCEPTION 'Select between 1 and 10 medicines for this dose slot.' USING ERRCODE='22023';
  END IF;

  v_saved := app_private.save_medication_schedule(
    p_schedule_id,p_patient_id,p_medicine_id,p_device_id,p_slot_number,p_days_of_week,
    p_scheduled_time,p_dose_amount,p_dose_unit,p_reminder_minutes,p_start_date,p_end_date,p_is_active
  );
  v_schedule_id := (v_saved->>'id')::uuid;

  DELETE FROM public.medication_schedule_items WHERE schedule_id=v_schedule_id;

  FOR v_item IN SELECT value FROM jsonb_array_elements(p_items)
  LOOP
    v_medicine_id := (v_item->>'medicine_id')::uuid;
    v_amount := (v_item->>'dose_amount')::numeric;
    v_unit := nullif(btrim(v_item->>'dose_unit'),'');
    IF v_medicine_id IS NULL OR v_amount IS NULL OR v_amount<=0 OR v_unit IS NULL
       OR NOT EXISTS(SELECT 1 FROM public.medicines m WHERE m.id=v_medicine_id AND m.patient_id=p_patient_id AND m.is_active) THEN
      RAISE EXCEPTION 'One of the selected medicines is invalid for this patient.' USING ERRCODE='23514';
    END IF;
    v_position := v_position + 1;
    INSERT INTO public.medication_schedule_items(schedule_id,medicine_id,dose_amount,dose_unit,position)
    VALUES(v_schedule_id,v_medicine_id,v_amount,v_unit,v_position);
    v_count := v_count + 1;
  END LOOP;

  IF NOT EXISTS(SELECT 1 FROM public.medication_schedule_items WHERE schedule_id=v_schedule_id AND medicine_id=p_medicine_id) THEN
    RAISE EXCEPTION 'The primary medicine must be included in the selected dose items.' USING ERRCODE='23514';
  END IF;

  SELECT v_saved || jsonb_build_object('items',coalesce(jsonb_agg(to_jsonb(i) ORDER BY i.position),'[]'::jsonb))
  INTO v_result
  FROM public.medication_schedule_items i WHERE i.schedule_id=v_schedule_id;
  RETURN v_result;
END;
$function$;

CREATE OR REPLACE FUNCTION public.save_medication_schedule_bundle(
  p_schedule_id uuid,p_patient_id uuid,p_medicine_id uuid,p_device_id uuid,p_slot_number integer,
  p_days_of_week smallint[],p_scheduled_time time,p_dose_amount numeric,p_dose_unit text,
  p_reminder_minutes integer[],p_start_date date,p_end_date date,p_is_active boolean,p_items jsonb
)
RETURNS jsonb
LANGUAGE sql
SECURITY INVOKER
SET search_path = ''
AS $function$
  SELECT app_private.save_medication_schedule_bundle(
    p_schedule_id,p_patient_id,p_medicine_id,p_device_id,p_slot_number,p_days_of_week,
    p_scheduled_time,p_dose_amount,p_dose_unit,p_reminder_minutes,p_start_date,p_end_date,p_is_active,p_items
  );
$function$;
REVOKE ALL ON FUNCTION app_private.save_medication_schedule_bundle(uuid,uuid,uuid,uuid,integer,smallint[],time,numeric,text,integer[],date,date,boolean,jsonb) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION app_private.save_medication_schedule_bundle(uuid,uuid,uuid,uuid,uuid,integer,smallint[],time,numeric,text,integer[],date,date,boolean,jsonb) TO authenticated;
REVOKE ALL ON FUNCTION public.save_medication_schedule_bundle(uuid,uuid,uuid,uuid,uuid,integer,smallint[],time,numeric,text,integer[],date,date,boolean,jsonb) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.save_medication_schedule_bundle(uuid,uuid,uuid,uuid,uuid,integer,smallint[],time,numeric,text,integer[],date,date,boolean,jsonb) TO authenticated;

DROP POLICY IF EXISTS prescriptions_insert ON public.prescriptions;
CREATE POLICY prescriptions_insert ON public.prescriptions
FOR INSERT TO authenticated
WITH CHECK (app_private.can_manage_patient(patient_id) AND uploaded_by=(SELECT auth.uid()));
DROP POLICY IF EXISTS prescriptions_update ON public.prescriptions;
CREATE POLICY prescriptions_update ON public.prescriptions
FOR UPDATE TO authenticated
USING (app_private.can_manage_patient(patient_id))
WITH CHECK (app_private.can_manage_patient(patient_id) AND uploaded_by=(SELECT auth.uid()));
DROP POLICY IF EXISTS prescriptions_delete ON public.prescriptions;
CREATE POLICY prescriptions_delete ON public.prescriptions
FOR DELETE TO authenticated
USING (app_private.can_manage_patient(patient_id));
GRANT INSERT,UPDATE,DELETE ON public.prescriptions TO authenticated;
