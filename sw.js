/* Service worker : permet l'installation et l'ouverture hors ligne de l'interface.
   Les données, elles, sont mises en cache par Firestore (persistance locale). */
var CACHE = 'cantine-oma-v1';
var SHELL = ['./', 'index.html', 'config.js', 'firebase-shim.js', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png'];
self.addEventListener('install', function(e){
  e.waitUntil(caches.open(CACHE).then(function(c){ return c.addAll(SHELL); }).then(function(){ return self.skipWaiting(); }));
});
self.addEventListener('activate', function(e){
  e.waitUntil(caches.keys().then(function(keys){
    return Promise.all(keys.filter(function(k){ return k !== CACHE; }).map(function(k){ return caches.delete(k); }));
  }).then(function(){ return self.clients.claim(); }));
});
self.addEventListener('fetch', function(e){
  var req = e.request;
  if(req.method !== 'GET') return;
  var url = new URL(req.url);
  var sameOrigin = url.origin === location.origin;
  var lib = /(^|\.)cdnjs\.cloudflare\.com$/.test(url.hostname) || (url.hostname === 'www.gstatic.com' && url.pathname.indexOf('/firebasejs/') === 0);
  if(!sameOrigin && !lib) return;              // API Firebase / Google : jamais interceptées
  if(url.pathname.slice(-6) === 'sw.js') return;
  e.respondWith(
    fetch(req).then(function(res){
      if(res && res.ok){ var copy = res.clone(); caches.open(CACHE).then(function(c){ c.put(req, copy); }); }
      return res;
    }).catch(function(){ return caches.match(req).then(function(hit){ return hit || (req.mode === 'navigate' ? caches.match('index.html') : undefined); }); })
  );
});
