/** A registered dispenser remains linked when its connection goes offline. */
export function getDeviceStatus(device, now = Date.now(), timeoutMs = 300000) {
  const heartbeat = device?.last_seen_at ? new Date(device.last_seen_at).getTime() : NaN;
  const ageMs = Number.isFinite(heartbeat) ? Math.max(0, now - heartbeat) : null;
  const online = Boolean(device && device.status === 'online' && ageMs !== null && ageMs < timeoutMs);
  const label = !device ? 'No dispenser registered' : online ? 'Online' :
    ageMs === null ? 'Registered · waiting for device' : 'Offline';
  return {online, label, ageMs, lastSeenAt: device?.last_seen_at || null, battery: device?.battery_percent ?? null};
}

/** Cloud save, device connectivity and a later acknowledgement are distinct. */
export function getScheduleSyncStatus(schedule, device, now = Date.now()) {
  if (!schedule?.is_active) return {state:"paused",label:"Paused"};
  if (!device || device.id !== schedule.device_id) return {state:"unassigned",label:"No linked dispenser"};
  const saved = Date.parse(schedule.updated_at || schedule.created_at || "");
  const acknowledged = Date.parse(device.last_sync_at || "");
  if (!getDeviceStatus(device, now).online) return {state:"offline",label:"Saved to cloud · dispenser offline"};
  if (!Number.isFinite(saved) || !Number.isFinite(acknowledged) || acknowledged < saved) {
    return {state:"pending",label:"Saved to cloud · awaiting device acknowledgement"};
  }
  return {state:"acknowledged",label:"Device reported sync after save · physical execution not verified"};
}

// All care views use the same device order, even when a patient has old pairings.
export function patientDevices(rows, patientId, now = Date.now()) {
  const time = value => Date.parse(value) || 0;
  return rows.filter(d => d.patient_id === patientId).sort((a,b) =>
    Number(getDeviceStatus(b,now).online) - Number(getDeviceStatus(a,now).online) ||
    time(b.last_seen_at) - time(a.last_seen_at) ||
    time(b.created_at) - time(a.created_at) || a.id.localeCompare(b.id)
  );
}
