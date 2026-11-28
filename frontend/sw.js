/* Service worker: app shell + React are served from cache (works on weak / no network).
 * Bump VERSION on every release so users get the new files. */
var VERSION = 'cm-1.0.0';
var CDN = [
  'https://cdnjs.cloudflare.com/ajax/libs/react/18.3.1/umd/react.production.min.js',
  'https://cdnjs.cloudflare.com/ajax/libs/react-dom/18.3.1/umd/react-dom.production.min.js',
  'https://cdn.jsdelivr.net/npm/react@18.3.1/umd/react.production.min.js',
  'https://cdn.jsdelivr.net/npm/react-dom@18.3.1/umd/react-dom.production.min.js'
];
var CORE = [
  './', 'index.html', 'css/styles.css',
  'js/config.js', 'js/store.js', 'js/api.js', 'js/app.js',
  'manifest.webmanifest', 'images/icon.svg', 'images/icon-192.png', 'images/icon-512.png'
];

self.addEventListener('install', function (e) {
  e.waitUntil(
    caches.open(VERSION).then(function (cache) {
      var jobs = CORE.map(function (u) { return cache.add(new Request(u, { cache: 'reload' })).catch(function () {}); });
      // only the first CDN of each pair is needed offline
      jobs.push(cache.add(CDN[0]).catch(function () {}));
      jobs.push(cache.add(CDN[1]).catch(function () {}));
      return Promise.all(jobs);
    }).then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener('activate', function (e) {
  e.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.filter(function (k) { return k !== VERSION; }).map(function (k) { return caches.delete(k); }));
    }).then(function () { return self.clients.claim(); })
  );
});

self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET') return;
  var url = new URL(req.url);
  var isCdn = url.hostname === 'cdnjs.cloudflare.com' || url.hostname === 'cdn.jsdelivr.net';
  if (url.origin !== self.location.origin && !isCdn) return; // never touch the Apps Script API

  e.respondWith(
    caches.open(VERSION).then(function (cache) {
      return cache.match(req).then(function (hit) {
        // versioned CDN files are immutable: cache-first, no revalidation
        if (hit && isCdn) return hit;
        var net = fetch(req).then(function (res) {
          if (res && (res.ok || res.type === 'opaque')) cache.put(req, res.clone());
          return res;
        }).catch(function () { return null; });
        if (hit) { e.waitUntil(net); return hit; } // stale-while-revalidate
        return net.then(function (res) {
          return res || (req.mode === 'navigate' ? cache.match('index.html') : Response.error());
        });
      });
    })
  );
});
