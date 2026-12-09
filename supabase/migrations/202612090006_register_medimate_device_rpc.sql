-- Secure device registration for the Guardian workspace.
-- The browser cannot INSERT into devices directly after least-privilege migration 005.
-- Keep the write behind a narrowly scoped private SECURITY DEFINER and an INVOKER RPC wrapper.

CREATE OR REPLACE FUNCTION app_private.register_medimate_device(
  p_patient_id uuid,
  p_device_name text,
  p_device_code text,
  p_battery_capacity_mah numeric,
  p_average_current_ma numeric
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
SET row_security = 'off'
AS $function$
DECLARE
  v_user_id uuid := auth.uid();
  v_device public.devices%ROWTYPE;
  v_slot_count integer;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required.' USING ERRCODE = '42501';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.profiles p
    WHERE p.id = v_user_id
      AND p.role = 'guardian'
      AND p.account_status = 'active'
  ) OR NOT app_private.can_manage_patient(p_patient_id) THEN
    RAISE EXCEPTION 'Only the active Guardian who manages this patient can register a dispenser.'
      USING ERRCODE = '42501';
  END IF;

  IF p_patient_id IS NULL
     OR nullif(btrim(p_device_code), '') IS NULL
     OR length(btrim(p_device_code)) > 64
     OR length(btrim(coalesce(p_device_name, ''))) > 120
     OR (p_battery_capacity_mah IS NOT NULL AND p_battery_capacity_mah <= 0)
     OR (p_average_current_ma IS NOT NULL AND p_average_current_ma <= 0) THEN
    RAISE EXCEPTION 'Device details are invalid. Check the device code and optional battery measurements.'
      USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.devices(
    patient_id, device_name, device_code, battery_capacity_mah, average_current_ma, status
  )
  VALUES(
    p_patient_id,
    coalesce(nullif(btrim(p_device_name), ''), 'Medimate Smart Dispenser'),
    btrim(p_device_code),
    p_battery_capacity_mah,
    p_average_current_ma,
    'offline'
  )
  RETURNING * INTO v_device;

  SELECT count(*) INTO v_slot_count
  FROM public.device_slots ds
  WHERE ds.device_id = v_device.id;

  IF v_slot_count <> 21 OR EXISTS (
    SELECT 1
    FROM generate_series(1,21) n
    WHERE NOT EXISTS (
      SELECT 1 FROM public.device_slots ds
      WHERE ds.device_id = v_device.id AND ds.slot_number = n
    )
  ) THEN
    RAISE EXCEPTION 'The dispenser was not initialized with all 21 physical slots.'
      USING ERRCODE = '23514';
  END IF;

  RETURN to_jsonb(v_device);
END;
$function$;

REVOKE ALL ON FUNCTION app_private.register_medimate_device(uuid,text,text,numeric,numeric) FROM PUBLIC, anon;
GRANT USAGE ON SCHEMA app_private TO authenticated;
GRANT EXECUTE ON FUNCTION app_private.register_medimate_device(uuid,text,text,numeric,numeric) TO authenticated;

CREATE OR REPLACE FUNCTION public.register_medimate_device(
  p_patient_id uuid,
  p_device_name text,
  p_device_code text,
  p_battery_capacity_mah numeric DEFAULT NULL,
  p_average_current_ma numeric DEFAULT NULL
)
RETURNS jsonb
LANGUAGE sql
SECURITY INVOKER
SET search_path = ''
AS $function$
  SELECT app_private.register_medimate_device(
    p_patient_id, p_device_name, p_device_code,
    p_battery_capacity_mah, p_average_current_ma
  );
$function$;

REVOKE ALL ON FUNCTION public.register_medimate_device(uuid,text,text,numeric,numeric) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.register_medimate_device(uuid,text,text,numeric,numeric) TO authenticated;
