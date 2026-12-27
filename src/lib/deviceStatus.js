/** A registered dispenser remains linked when its connection goes offline. */
export function getDeviceStatus(device, now = Date.now(), timeoutMs = 300000) {
  const heartbeat = device?.last_seen_at ? new Date(device.last_seen_at).getTime() : NaN;
  const ageMs = Number.isFinite(heartbeat) ? Math.max(0, now - heartbeat) : null;
  const online = Boolean(device && device.status === 'online' && ageMs !== null && ageMs < timeoutMs);
  const label = !device ? 'No dispenser registered' : online ? 'Online' :
    ageMs === null ? 'Registered · waiting for device' : 'Offline';
  return {online, label, ageMs, lastSeenAt: device?.last_seen_at || null, battery: device?.battery_percent ?? null};
}
