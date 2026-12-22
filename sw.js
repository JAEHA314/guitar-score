// 이전 버전이 남긴 오프라인 캐시와 서비스 워커를 정리하고 스스로 해제합니다.
// 홈 화면 앱이 옛 화면(index.html)을 붙들고 있으면, 주소에 버전표를 붙여 새로 받아오게 합니다. (v170)
const VER = '20261222i170';
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) await caches.delete(k);
    await self.registration.unregister();
    for (const c of await self.clients.matchAll({ type: 'window' })) {
      if (c.url.indexOf('r=' + VER) < 0) { const u = new URL(c.url); u.searchParams.set('r', VER); c.navigate(u.href); }
    }
  })());
});
