export function getSlotAvailability(slots = [], deviceId, editingScheduleId = null, capacity = 21) {
  const rows = new Map(
    (slots || [])
      .filter((slot) => slot.device_id === deviceId)
      .map((slot) => [Number(slot.slot_number), slot])
  );

  return Array.from({ length: capacity }, (_, index) => {
    const slotNumber = index + 1;
    const row = rows.get(slotNumber);
    const assignedScheduleId = row?.schedule_id || null;
    const configured = Boolean(row);
    const assignedToAnotherSchedule = Boolean(
      assignedScheduleId && assignedScheduleId !== editingScheduleId
    );

    return {
      slotNumber,
      configured,
      assignedScheduleId,
      available: configured && !assignedToAnotherSchedule,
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
      ' is already assigned to another schedule. Choose a free slot, or edit the existing schedule and use “Add another medicine” to share its time and slot.';
  }
  if (error?.code === '23505' && /slot/i.test(message)) {
    return 'This dispenser slot conflicts with an existing assignment. Refresh the schedule and choose a free slot.';
  }
  return message;
}
