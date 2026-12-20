/* SHIFTPRO Service Worker - v6.5.0
   Strategy:
   - precache: app shell (HTML, CSS, JS, locales, icons, manifest)
   - runtime: network-first for navigations, cache-first for static assets
   - cleanup: drop old caches on activate
*/
const SW_VERSION = 'shiftpro-shell-v6.5.58-walletsync3';
const APP_SHELL = [
  './',
  './index.html?v=6.5.56-swcache1',
  './privacy-policy.html?v=6.5.56-swcache1',
  './manifest.json?v=6.5.56-swcache1',
  './css/style.css?v=6.5.56-swcache1',
  './css/animations.css?v=6.5.56-swcache1',
  './css/ios-style.css?v=6.5.56-swcache1',
  './css/law-reader.css?v=6.5.56-swcache1',
  './css/wallet.css?v=6.5.56-swcache1',
  './css/cloud.css?v=6.5.56-swcache1',
  // ملفات i18n (مهمة للتشغيل الأول)
  './locales/ar.js?v=6.5.56-swcache1',
  './locales/en.js?v=6.5.56-swcache1',
  './locales/index.js?v=6.5.56-swcache1',
  // موديولات التطبيق
  './js/utils.js?v=6.5.56-swcache1',
  './js/storage.js?v=6.5.56-swcache1',
  './js/cloud-config.js?v=6.5.56-swcache1',
  './js/cloud.js?v=6.5.56-swcache1',
  './js/clock.js?v=6.5.56-swcache1',
  './js/official-holidays.js?v=6.5.56-swcache1',
  './js/leaves.js?v=6.5.56-swcache1',
  './js/shift-templates.js?v=6.5.56-swcache1',
  './js/undo-redo.js?v=6.5.56-swcache1',
  './js/smart-notifications.js?v=6.5.56-swcache1',
  './js/pdf-export.js?v=6.5.56-swcache1',
  './js/charts.js?v=6.5.56-swcache1',
  './js/backup.js?v=6.5.56-swcache1',
  './js/app-lock.js?v=6.5.56-swcache1',
  './js/storage-hybrid.js?v=6.5.56-swcache1',
  './js/ux-enhancements.js?v=6.5.56-swcache1',
  './js/ical-export.js?v=6.5.56-swcache1',
  './js/calendar.js?v=6.5.56-swcache1',
  './js/attendance.js?v=6.5.56-swcache1',
  './js/salary.js?v=6.5.56-swcache1',
  './js/reports.js?v=6.5.56-swcache1',
  // مكتبات التصدير والرسوم — محلية حتى تعمل بدون إنترنت
  './vendor/xlsx.full.min.js?v=6.5.56-swcache1',
  './vendor/jspdf.umd.min.js?v=6.5.56-swcache1',
  './vendor/html2canvas.min.js?v=6.5.56-swcache1',
  './vendor/chart.umd.min.js?v=6.5.56-swcache1',
  './js/settings.js?v=6.5.56-swcache1',
  './js/cloud-ui.js?v=6.5.56-swcache1',
  './js/auth-gate.js?v=6.5.56-swcache1',
  './js/welcome-messages.js?v=6.5.56-swcache1',
  // ====== Smart Wallet modules ======
  './js/wallet.js?v=6.5.56-swcache1',
  './js/wallet-forms.js?v=6.5.56-swcache1',
  './js/wallet-reports.js?v=6.5.56-swcache1',
  './js/app.js?v=6.5.56-swcache1',
  // ====== Egyptian Labor Law dataset + reader ======
  // Dataset: order matters only at runtime (script tags in index.html);
  // for caching the order is irrelevant.
  './js/law-reader.js?v=6.5.56-swcache1',
  './js/data/law-data.js?v=6.5.56-swcache1',
  './js/data/book-1-chapter-1.js?v=6.5.56-swcache1',
  './js/data/book-1-chapter-2.js?v=6.5.56-swcache1',
  './js/data/book-2-chapter-1.js?v=6.5.56-swcache1',
  './js/data/book-2-chapter-2.js?v=6.5.56-swcache1',
  './js/data/book-2-chapter-3.js?v=6.5.56-swcache1',
  './js/data/book-3-chapter-1.js?v=6.5.56-swcache1',
  './js/data/book-3-chapter-2.js?v=6.5.56-swcache1',
  './js/data/book-3-chapter-3.js?v=6.5.56-swcache1',
  './js/data/book-4-articles.js?v=6.5.56-swcache1',
  './js/data/book-4-chapter-1.js?v=6.5.56-swcache1',
  './js/data/book-4-chapter-2.js?v=6.5.56-swcache1',
  './js/data/book-4-chapter-3.js?v=6.5.56-swcache1',
  './js/data/book-4-chapter-4.js?v=6.5.56-swcache1',
  './js/data/book-4-chapter-5.js?v=6.5.56-swcache1',
  './js/data/book-5-chapter-1.js?v=6.5.56-swcache1',
  './js/data/book-5-chapter-2.js?v=6.5.56-swcache1',
  // أيقونات PWA
  './icon-192.png',
  './icon-512.png',
  './apple-touch-icon.png',
  './favicon-32.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(SW_VERSION).then((cache) => {
      // Cache individually so one missing file doesn't break the whole install
      return Promise.allSettled(
        APP_SHELL.map((url) =>
          /* cache: 'reload' يتخطى كاش المتصفح، فتُخزَّن نسخة النشر الجديدة
             لا نسخة قديمة عالقة من نفس الرابط */
          cache.add(new Request(url, { cache: 'reload' })).catch((err) => {
            console.warn('[SW] Skip caching', url, err);
          })
        )
      );
    }).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => {
      return Promise.all(
        keys.filter((k) => k !== SW_VERSION).map((k) => caches.delete(k))
      );
    }).then(() => self.clients.claim())
  );
});

// Message: skip waiting on demand (used for "apply update" button)
self.addEventListener('message', (event) => {
  if (event.data === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  // Only handle GET
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  // Ignore cross-origin requests (e.g., dicebear avatar)
  if (url.origin !== self.location.origin) return;

  // Navigations -> network first, fall back to cached index.html (offline)
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then((res) => {
          const copy = res.clone();
          caches.open(SW_VERSION).then((c) => c.put('./index.html?v=6.5.56-swcache1', copy)).catch(()=>{});
          return res;
        })
        .catch(() => caches.match(req).then((cached) => cached || caches.match('./index.html?v=6.5.56-swcache1')))
    );
    return;
  }

  // Static assets -> cache first, then network
  event.respondWith(
    /* مطابقة تامة أولًا: الطلب يحمل ?v=<build>، والنسخة القديمة في الكاش
       مسجّلة بدون ?v، فالمطابقة مع تجاهل البحث كانت تُعيد ملفات بناء سابق
       حتى بعد نشر بناء جديد. المطابقة التامة تُجبر الشبكة على جلب الجديد،
       ويبقى تجاهل البحث احتياطًا للطلبات بلا ?v (مثل روابط الصور). */
    caches.match(req).then((exact) => exact || caches.match(req, { ignoreSearch: true })).then((cached) => {
      if (cached) return cached;
      return fetch(req)
        .then((res) => {
          // Only cache same-origin successful responses
          if (!res || res.status !== 200 || res.type !== 'basic') return res;
          const copy = res.clone();
          caches.open(SW_VERSION).then((c) => c.put(req, copy)).catch(()=>{});
          return res;
        })
        .catch(() => cached);
    })
  );
});
