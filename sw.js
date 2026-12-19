/* عامل الخدمة: يجعل المنظومة قابلة للتثبيت كتطبيق، ويحفظ ملفات الواجهة الثابتة للتحميل السريع.
   الشبكة أولًا دائمًا (فيصل أي تحديث فورًا)، والنسخة المحفوظة عند انقطاع الإنترنت فقط.
   لا يمسّ أي طلب إلى خادم Google: البيانات لا تُحفظ في المتصفح. */
var CACHE = 'a400-shell-v3';
var FILES = ['./', 'index.html', 'server.txt', 'shell.js', 'shell.css', 'app.js', 'app.css', 'code128.js', 'qrcode.js', 'rules.js', 'register-import.js', 'favicon.svg', 'icon-192.png', 'manifest.webmanifest'];

self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) { return c.addAll(FILES); }).catch(function () {}).then(function () { return self.skipWaiting(); }));
});
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) { return k !== CACHE; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});
self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return; // خادم Google لا يمرّ من هنا
  e.respondWith(
    fetch(req).then(function (res) {
      if (res && res.ok) { var copy = res.clone(); caches.open(CACHE).then(function (c) { c.put(req, copy); }); }
      return res;
    }).catch(function () {
      return caches.match(req).then(function (hit) { return hit || caches.match('index.html'); });
    })
  );
});
