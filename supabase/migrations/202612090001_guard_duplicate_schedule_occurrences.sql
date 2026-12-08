create unique index if not exists medication_logs_schedule_occurrence_uidx
on public.medication_logs (schedule_id, scheduled_for)
where schedule_id is not null and scheduled_for is not null;
