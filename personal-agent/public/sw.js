// Bayquş: telefona gələn bildirişlər. Tətbiq bağlı olsa da işləyir.
self.addEventListener('push', (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch { d = { body: e.data ? e.data.text() : '' }; }
  e.waitUntil(self.registration.showNotification(d.title || 'Bayquş', {
    body: d.body || '',
    icon: '/icons/icon-192.png',
    badge: '/icons/icon-192.png',
    data: { url: d.url || '/', med: d.med || null },
    actions: d.med ? [{ action: 'take', title: 'Qəbul etdim' }] : [],
    tag: d.med ? `med-${d.med.id}-${d.med.time}` : undefined,
  }));
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const med = e.notification.data && e.notification.data.med;
  if (e.action === 'take' && med) {
    // Tətbiqi açmadan: dərman qəbulu işarələnir
    e.waitUntil(fetch(`/api/medications/${med.id}/intake`, {
      method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ time: med.time, day: med.day, taken: true }),
    }).then((r) => (r.ok ? undefined : self.clients.openWindow('/#dermanlar'))).catch(() => self.clients.openWindow('/#dermanlar')));
    return;
  }
  const url = (e.notification.data && e.notification.data.url) || '/';
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
    for (const c of list) if ('focus' in c) { if ('navigate' in c && url !== '/') c.navigate(url).catch(() => {}); return c.focus(); }
    return self.clients.openWindow(url);
  }));
});
