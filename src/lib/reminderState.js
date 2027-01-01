import {careDate, eligibleOccurrences} from './adherence.js';

const MAX_CONFIRMATION_AGE = 48 * 60 * 60 * 1000;
const POPUP_AGE = 10 * 60 * 1000;

// A notification is a historical snapshot. Resolve it against the signed-in
// account's current care data before offering any action on the occurrence.
export function resolveReminder(row, data, now = Date.now()) {
  const profile = data.profile;
  if (!profile?.id || profile.account_status !== 'active' ||
      row?.recipient_user_id !== profile.id || !row.id || row.is_read) return null;
  const patient = data.patients.find(p => p.id === row.patient_id);
  if (row.patient_id && !patient) return null;
  if (row.category === 'device') return {row, patient, key: row.id};
  if (row.category !== 'medication') return null;
  const m = row.metadata || {};
  if (!m.schedule_id && !m.scheduled_for && m.action !== 'medication_confirmation') {
    return {row, patient, key: row.id}; // Informational notices have no dose actions.
  }
  if (!patient || !['patient','guardian'].includes(profile.role) ||
      m.action !== 'medication_confirmation' || !m.schedule_id || !m.scheduled_for) return null;
  const due = Date.parse(m.scheduled_for);
  const created = Date.parse(row.created_at);
  const s = data.schedules.find(x => x.id === m.schedule_id && x.patient_id === patient.id);
  if (!s?.is_active || !Number.isFinite(due) || !Number.isFinite(created) ||
      now < due || now - due >= MAX_CONFIRMATION_AGE ||
      Date.parse(s.updated_at) > created ||
      (m.slot_number != null && Number(m.slot_number) !== Number(s.slot_number))) return null;

  const [dose] = eligibleOccurrences({
    schedules: [s], day: careDate(new Date(due)), now: new Date(now), patientId: patient.id,
    items: data.scheduleItems, medicines: data.medicines, logs: data.logs,
  });
  if (!dose || Date.parse(dose.scheduledFor) !== due || dose.confirmed ||
      dose.logs.some(l => l.status === 'skipped') ||
      dose.items.some(i => !i.medicine?.is_active || i.medicine.patient_id !== patient.id)) return null;
  return {row, patient, dose, key: dose.id, slot: s.slot_number};
}

export function nextReminder(data, dismissed, now = Date.now()) {
  for (const row of data.notifications) {
    const age = now - Date.parse(row.created_at);
    if (!Number.isFinite(age) || age < -60000 || age > POPUP_AGE || row.is_read || dismissed.has(row.id)) continue;
    const resolved = resolveReminder(row, data, now);
    if (resolved) return resolved;
  }
  return null;
}

export function matchingNoticeIds(data, alert) {
  if (!alert.dose) return [alert.row.id];
  return data.notifications.filter(n => n.recipient_user_id === data.profile.id &&
    n.patient_id === alert.patient.id && n.metadata?.schedule_id === alert.dose.scheduleId &&
    Date.parse(n.metadata.scheduled_for) === Date.parse(alert.dose.scheduledFor)).map(n => n.id);
}

export function reminderFailure(error) {
  const message = error?.message || '';
  if (/Not a scheduled active occurrence|outside allowed window|schedule not found/i.test(message)) {
    return 'This reminder has expired or the schedule has changed. Review the current schedule.';
  }
  return 'Could not save this action. Check your connection and refresh the schedule before trying again.';
}
