// Lưu sẵn mọi tệp để trang chạy được khi không có mạng. VERSION và FILES do tools/build_web.py điền.
const VERSION = 'e16a87c2284b', FILES = ["app.css", "app.js", "apple-touch-icon.png", "boot.js", "config.js", "cube.mjs", "cube.uninstantiated.mjs", "cube.wasm", "icon-192.png", "icon-512.png", "icon-maskable.png", "index.html", "kit.js", "manifest.webmanifest", "view3d.js", "worker.js", "./", "i18n/am.json", "i18n/ar.json", "i18n/bn.json", "i18n/de.json", "i18n/en-001.json", "i18n/en-IN.json", "i18n/en.json", "i18n/es.json", "i18n/fr.json", "i18n/hi.json", "i18n/in.json", "i18n/it.json", "i18n/ja.json", "i18n/km.json", "i18n/ko.json", "i18n/my.json", "i18n/ne.json", "i18n/pt-BR.json", "i18n/pt.json", "i18n/ru.json", "i18n/si.json", "i18n/sw.json", "i18n/th.json", "i18n/tl.json", "i18n/tr.json", "i18n/ur.json", "i18n/vi.json", "i18n/zh-CN.json", "i18n/zh-TW.json"];
addEventListener('install', (e) => e.waitUntil(caches.open(VERSION).then((c) => c.addAll(FILES)).then(() => skipWaiting())));
addEventListener('activate', (e) => e.waitUntil(caches.keys().then((all) => Promise.all(all.filter((k) => k !== VERSION).map((k) => caches.delete(k)))).then(() => clients.claim())));
addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(caches.match(e.request, { ignoreSearch: true }).then((hit) => hit || fetch(e.request)));
});
