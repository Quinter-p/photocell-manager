// 只缓存应用文件。交接数据留在 IndexedDB，所有 API 请求直连主库。
const cacheName = "photocell-shell-17";
const files = ["/","/settings","/legacy","/navigation.js","/navigation.css","/manage","/manage.css","/manage.js","/manage-art.png","/time-axis.js","/plot.js","/testing","/mobile.js","/mobile.css","/optics.png","/testing.mjs","/style.css","/app.mjs","/offline.mjs","/model.mjs","/records.mjs","/workshop","/workshop.mjs",
  "/src/styles.css","/src/ui.js","/src/samples.js","/src/controls.js","/src/trace.js","/src/trays.js","/src/map.js","/src/archive.js","/src/templates.js","/src/forms.js","/src/app.js"];
// 整套资源缓存成功后让下一次刷新使用新版本，不主动刷新现有的录入页面。
self.addEventListener("install", e => e.waitUntil((async () => {
  const cache=await caches.open(cacheName);
  await cache.addAll(files);
  await self.skipWaiting();
})()));
self.addEventListener("activate", e => e.waitUntil((async () => {
  for (const key of await caches.keys())
    if (key.startsWith("photocell-shell-") && key !== cacheName) await caches.delete(key);
  await self.clients.claim();
})()));
self.addEventListener("fetch", e => {
  const url = new URL(e.request.url);
  if (e.request.method === "GET" && url.origin === self.location.origin && files.includes(url.pathname))
    e.respondWith(caches.open(cacheName).then(c => c.match(url.pathname)).then(r => r || fetch(e.request)));
});
