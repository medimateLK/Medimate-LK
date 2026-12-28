export function getSlotAvailability(
  slots = [],
  deviceId,
  editingScheduleId = null,
  capacity = 21,
  editingMedicineId = null,
) {
  const rows = new Map(
    (slots || [])
      .filter((slot) => slot.device_id === deviceId)
      .map((slot) => [Number(slot.slot_number), slot])
  );

  return Array.from({ length: capacity }, (_, index) => {
    const slotNumber = index + 1;
    const row = rows.get(slotNumber);
    const assignedScheduleId = row?.schedule_id || null;
    const assignedMedicineId = row?.medicine_id || null;
    const configured = Boolean(row);
    const isCurrentSchedule = Boolean(
      assignedScheduleId && assignedScheduleId === editingScheduleId
    );
    const isCurrentLegacyMedicine = Boolean(
      !assignedScheduleId && assignedMedicineId &&
      assignedMedicineId === editingMedicineId
    );
    const occupied = Boolean(assignedScheduleId || assignedMedicineId);
    const isCurrent = isCurrentSchedule || isCurrentLegacyMedicine;

    return {
      slotNumber,
      configured,
      assignedScheduleId,
      assignedMedicineId,
      occupied,
      isCurrent,
      available: configured && (!occupied || isCurrent),
    };
  });
}

export function colomboDate(date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Colombo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const part = (type) => parts.find((item) => item.type === type)?.value || '';
  return part('year') + '-' + part('month') + '-' + part('day');
}

export function formatScheduleSaveError(error, slotNumber) {
  const message = String(error?.message || error || 'Unable to save this schedule.');
  if (/selected dispenser slot is already assigned/i.test(message)) {
    return 'Slot ' + (slotNumber || '') +
      ' is already assigned to another schedule or medicine. Choose a free slot, or edit the existing assignment.';
  }
  if (error?.code === '23505' && /slot/i.test(message)) {
    return 'This dispenser slot conflicts with an existing assignment. Refresh the schedule and choose a free slot.';
  }
  return message;
}
