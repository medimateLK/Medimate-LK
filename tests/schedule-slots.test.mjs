import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getSlotAvailability,
  colomboDate,
  formatScheduleSaveError,
} from '../src/lib/scheduleSlots.js';

test('a slot assigned to another schedule is unavailable', () => {
  const slots = [
    { device_id: 'device-a', slot_number: 14, schedule_id: 'schedule-existing', medicine_id: 'medicine-existing' },
    { device_id: 'device-a', slot_number: 15, schedule_id: null, medicine_id: null },
  ];
  const options = getSlotAvailability(slots, 'device-a', null);
  assert.equal(options.find((slot) => slot.slotNumber === 14)?.available, false);
  assert.equal(options.find((slot) => slot.slotNumber === 15)?.available, true);
});

test('the schedule currently being edited may keep its own slot', () => {
  const slots = [
    { device_id: 'device-a', slot_number: 14, schedule_id: 'schedule-current', medicine_id: 'medicine-current' },
  ];
  const options = getSlotAvailability(slots, 'device-a', 'schedule-current');
  assert.equal(options.find((slot) => slot.slotNumber === 14)?.available, true);
});

test('legacy medicine binding without schedule ID is treated as occupied', () => {
  const slots = [
    { device_id: 'device-a', slot_number: 8, schedule_id: null, medicine_id: 'medicine-legacy' },
  ];
  assert.equal(getSlotAvailability(slots, 'device-a', null).find((slot) => slot.slotNumber === 8)?.available, false);
  const edit = getSlotAvailability(slots, 'device-a', null, 21, 'medicine-legacy').find((slot) => slot.slotNumber === 8);
  assert.equal(edit?.available, true);
  assert.equal(edit?.isCurrent, true);
});

test('an unregistered slot is not offered as available', () => {
  const options = getSlotAvailability([], 'device-a', null);
  assert.equal(options.length, 21);
  assert.equal(options.find((slot) => slot.slotNumber === 14)?.configured, false);
  assert.equal(options.find((slot) => slot.slotNumber === 14)?.available, false);
});

test('the default schedule date follows Asia/Colombo across UTC midnight', () => {
  assert.equal(colomboDate(new Date('2026-12-28T18:45:00.000Z')), '2026-12-29');
});

test('duplicate slot conflicts show a practical recovery message', () => {
  const message = formatScheduleSaveError(
    { code: '23505', message: 'The selected dispenser slot is already assigned.' },
    14,
  );
  assert.match(message, /Slot 14 is already assigned/);
  assert.match(message, /edit the existing assignment/);
});
