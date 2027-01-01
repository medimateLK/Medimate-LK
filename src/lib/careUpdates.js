const watched = ['patient_profiles','profiles','guardian_patient_links','doctor_patient_links',
  'medicines','medication_schedules','medication_schedule_items','medication_logs',
  'prescriptions','care_change_requests','devices','device_slots','device_events','messages','notifications'];

export function subscribeToCare(client, userId, token, refresh) {
  let disposed = false, channel, timer;
  const queue = () => {
    if (disposed || document.hidden || timer) return;
    timer = setTimeout(() => {
      timer = null;
      if (!disposed && !document.hidden) refresh();
    }, 250);
  };
  async function listen() {
    await client.realtime.setAuth(token);
    if (disposed) return;
    channel = client.channel('medimate-v4-' + userId);
    for (const table of watched) {
      for (const event of ['INSERT','UPDATE']) {
        // Each table enforces RLS. A per-column Realtime filter can reject
        // the entire channel before session restoration completes.
        channel.on('postgres_changes', {event, schema:'public', table}, payload => {
          if (table !== 'notifications' || payload.new?.recipient_user_id === userId) queue();
        });
      }
    }
    channel.subscribe();
  }
  // Polling, tab visibility and reconnect refreshes remain independent of Realtime.
  listen().catch(() => console.warn('Live updates unavailable. Periodic refresh is active.'));
  const poll = setInterval(queue, 30000);
  window.addEventListener('online', queue);
  window.addEventListener('focus', queue);
  document.addEventListener('visibilitychange', queue);
  return () => {
    disposed = true;
    clearTimeout(timer);
    clearInterval(poll);
    if (channel) client.removeChannel(channel);
    window.removeEventListener('online', queue);
    window.removeEventListener('focus', queue);
    document.removeEventListener('visibilitychange', queue);
  };
}
