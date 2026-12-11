-- Keep direct client edits blocked; allow the checked registration RPC to update verification fields.
CREATE OR REPLACE FUNCTION public.protect_doctor_verification_fields()
RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
 IF current_user IN ('authenticated','anon') AND
 (new.verification_status IS DISTINCT FROM old.verification_status OR new.doctor_user_id IS DISTINCT FROM old.doctor_user_id OR new.invite_code IS DISTINCT FROM old.invite_code) THEN
 RAISE EXCEPTION 'Doctor verification, owner and invite code cannot be changed by a client';
 END IF;
 RETURN NEW;
END; $$;
