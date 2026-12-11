CREATE OR REPLACE FUNCTION public.propose_care_change(p_patient_id uuid, p_record_type text, p_record_id uuid, p_payload jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_user uuid:=auth.uid();v_guardian uuid;v_id uuid;
begin
 if v_user is null then raise exception 'Authentication required';end if;
 if not exists(select 1 from public.profiles where id=v_user and role='doctor') then raise exception 'Doctor role required';end if;
 if not exists(select 1 from public.doctor_patient_links where doctor_user_id=v_user and patient_id=p_patient_id and status='active') then raise exception 'Doctor is not linked to patient';end if;
 if not exists(select 1 from public.profiles where id=v_user and account_status='active') or not exists(select 1 from public.doctor_profiles where doctor_user_id=v_user and verification_status in ('self_registered','verified')) then raise exception 'Active authorized Doctor required';end if;
 if p_record_type not in ('medicine','prescription') or p_payload is null or jsonb_typeof(p_payload)<>'object' then raise exception 'Invalid proposal';end if;
 if p_record_id is not null and ((p_record_type='medicine' and not exists(select 1 from public.medicines where id=p_record_id and patient_id=p_patient_id)) or (p_record_type='prescription' and not exists(select 1 from public.prescriptions where id=p_record_id and patient_id=p_patient_id))) then raise exception 'Record does not belong to patient';end if;
 if p_record_type='medicine' and (nullif(btrim(p_payload->>'name'),'') is null or nullif(btrim(p_payload->>'dose_unit'),'') is null or (p_payload->>'dose_amount') !~ '^[0-9]+([.][0-9]+)?$' or (p_payload->>'dose_amount')::numeric<=0) then raise exception 'Invalid medicine dose or name';end if;
 select guardian_user_id into v_guardian from public.guardian_patient_links where patient_id=p_patient_id order by created_at limit 1;
 if v_guardian is null then raise exception 'No linked Guardian';end if;
 insert into public.care_change_requests(patient_id,doctor_user_id,guardian_user_id,record_type,record_id,payload) values(p_patient_id,v_user,v_guardian,p_record_type,p_record_id,p_payload) returning id into v_id;
 insert into public.notifications(recipient_user_id,patient_id,title,body,category,channel,is_read)
 values(v_guardian,p_patient_id,'Approval requested','A connected Doctor submitted a '||p_record_type||' proposal.','prescription','in_app',false);
 return v_id;
end;$function$;

CREATE OR REPLACE FUNCTION public.review_care_change(p_request_id uuid, p_accept boolean)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare r public.care_change_requests%rowtype;v_id uuid;v_name text;
begin
 select * into r from public.care_change_requests where id=p_request_id for update;
 if not found or r.status<>'pending' then raise exception 'Request unavailable or already reviewed';end if;
 if auth.uid() is distinct from r.guardian_user_id or not exists(select 1 from public.guardian_patient_links where patient_id=r.patient_id and guardian_user_id=auth.uid()) then raise exception 'Guardian authorization required';end if;
 if p_accept is null then raise exception 'Review decision required';end if;
 if p_accept then
  if r.record_type='medicine' then
   if nullif(trim(r.payload->>'name'),'') is null or coalesce((r.payload->>'dose_amount')::numeric,0)<=0 or nullif(r.payload->>'dose_unit','') is null then raise exception 'Incomplete medicine proposal';end if;
   if r.record_id is null then
    insert into public.medicines(patient_id,created_by,name,strength,dosage_form,dose_amount,dose_unit,route,instructions,is_active)
    values(r.patient_id,auth.uid(),r.payload->>'name',r.payload->>'strength',r.payload->>'dosage_form',(r.payload->>'dose_amount')::numeric,r.payload->>'dose_unit',coalesce(nullif(r.payload->>'route',''),'Oral'),r.payload->>'instructions',true) returning id into v_id;
   else
    update public.medicines set name=r.payload->>'name',strength=r.payload->>'strength',dosage_form=r.payload->>'dosage_form',dose_amount=(r.payload->>'dose_amount')::numeric,dose_unit=r.payload->>'dose_unit',route=coalesce(nullif(r.payload->>'route',''),'Oral'),instructions=r.payload->>'instructions',updated_at=now() where id=r.record_id and patient_id=r.patient_id returning id into v_id;
   end if;
  else
   if r.record_id is null then
    insert into public.prescriptions(patient_id,uploaded_by,doctor_name,clinic_name,prescription_date,notes)
    values(r.patient_id,auth.uid(),r.payload->>'doctor_name',r.payload->>'clinic_name',coalesce(nullif(r.payload->>'prescription_date','')::date,current_date),r.payload->>'notes') returning id into v_id;
   else
    update public.prescriptions set doctor_name=r.payload->>'doctor_name',clinic_name=r.payload->>'clinic_name',prescription_date=coalesce(nullif(r.payload->>'prescription_date','')::date,current_date),notes=r.payload->>'notes' where id=r.record_id and patient_id=r.patient_id returning id into v_id;
   end if;
  end if;
  if v_id is null then raise exception 'Record update failed';end if;
 end if;
 update public.care_change_requests set status=case when p_accept then 'accepted' else 'rejected' end,reviewed_by=auth.uid(),reviewed_at=now(),applied_record_id=v_id where id=p_request_id;
 insert into public.notifications(recipient_user_id,patient_id,title,body,category,channel,is_read)
 values(r.doctor_user_id,r.patient_id,case when p_accept then 'Proposal approved' else 'Proposal rejected' end,'Guardian reviewed your '||r.record_type||' proposal.','prescription','in_app',false);
 return v_id;
end;$function$;