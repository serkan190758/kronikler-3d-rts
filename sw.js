// Kronikler 3D RTS — PWA Akıllı Önbellek (3D .glb ve Three.js modellerini tarayıcıda önbelleğe alır)
const CACHE_NAME = 'kronikler-rts-web-v1';

self.addEventListener('install', (event) => {
    self.skipWaiting();
});

self.addEventListener('activate', (event) => {
    event.waitUntil(
        caches.keys().then((keys) =>
            Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
        ).then(() => self.clients.claim())
    );
});

self.addEventListener('fetch', (event) => {
    const req = event.request;
    if (req.method !== 'GET') return;
    const url = new URL(req.url);
    if (url.origin !== self.location.origin) return;

    // 3D .glb modelleri, vendor Three.js ve ikonlar: Cache-First (ikinci açılışta anında yüklenir!)
    if (url.pathname.includes('/assets/models_ai/') || url.pathname.includes('/vendor/') || url.pathname.includes('/icons/')) {
        event.respondWith(
            caches.open(CACHE_NAME).then((cache) =>
                cache.match(req).then((cached) => {
                    if (cached) return cached;
                    return fetch(req).then((resp) => {
                        if (resp && resp.ok) cache.put(req, resp.clone());
                        return resp;
                    });
                })
            )
        );
        return;
    }

    // HTML/JS/CSS: Network-First (her zaman en güncel sürümü alır, çevrimdışıysa önbellekten açar)
    event.respondWith(
        fetch(req)
            .then((resp) => {
                if (resp && resp.ok) {
                    const clone = resp.clone();
                    caches.open(CACHE_NAME).then((cache) => cache.put(req, clone));
                }
                return resp;
            })
            .catch(() => caches.match(req))
    );
});
