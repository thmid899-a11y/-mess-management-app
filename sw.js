/* ============================================================
   মেস ম্যানেজমেন্ট — service worker (offline open)
   এই file-টা index.html-এর পাশেই রাখতে হবে, নাম ঠিক "sw.js"
   (Netlify/GitHub-এ index.html-এর সঙ্গে একই folder-এ; APK-তেও
   app-এর ভিতরে একই জায়গায়)। একবার online-এ খুললেই app shell
   cache হয়ে যাবে, তারপর net ছাড়াই app খুলবে। Offline change
   ডিভাইসে (localStorage) সেভ থাকে; online হলেই app নিজে থেকে
   Supabase-এ sync করে — সেই কাজটা index.html-এর ভিতরে হয়,
   এই worker শুধু app-টা offline খোলার ব্যবস্থা করে।
   নতুন version দিলে CACHE_VERSION বাড়িয়ে দিন (v2, v3…) —
   পুরোনো cache নিজে থেকে মুছে নতুনটা বসবে।
   ============================================================ */
"use strict";

var CACHE_VERSION = "v1";
var SHELL_CACHE = "mess-shell-" + CACHE_VERSION;
var RUNTIME_CACHE = "mess-runtime-" + CACHE_VERSION;

var SUPABASE_JS =
  "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.121.0/dist/umd/supabase.js";
var FONTS_CSS =
  "https://fonts.googleapis.com/css2?family=Baloo+Da+2:wght@500;600;700;800" +
  "&family=Caveat:wght@600;700&family=Noto+Sans+Bengali:wght@400;500;600;700;800&display=swap";

/* app shell: পেজটা নিজে + online sync-এর library + font।
   একটা fail করলেও বাকিগুলো cache হবে, install আটকাবে না। */
function precache(cache, urls) {
  return Promise.all(urls.map(function (url) {
    return fetch(url, { mode: "cors", credentials: "omit" })
      .then(function (res) {
        if (res && (res.ok || res.type === "opaque")) return cache.put(url, res);
      })
      .catch(function () { /* offline/404 হলে চুপচাপ বাদ */ });
  }));
}

/* font-এর CSS-এর ভিতরে থাকা woff2 file-গুলোও cache করো,
   নইলে offline-এ font আসবে না (লেখা তবু পড়া যাবে)। */
function precacheFonts(cache) {
  return fetch(FONTS_CSS, { mode: "cors", credentials: "omit" })
    .then(function (res) {
      if (!res || !res.ok) return null;
      var copy = res.clone();
      return cache.put(FONTS_CSS, res).then(function () { return copy.text(); });
    })
    .then(function (css) {
      if (!css) return null;
      var urls = [];
      css.replace(/url\((https:[^)]+)\)/g, function (_, u) {
        urls.push(u.replace(/["']/g, ""));
        return _;
      });
      return precache(cache, urls);
    })
    .catch(function () { /* font না এলেও app চলবে */ });
}

self.addEventListener("install", function (event) {
  event.waitUntil(
    caches.open(SHELL_CACHE).then(function (cache) {
      return Promise.all([
        precache(cache, ["./", "./index.html", SUPABASE_JS]),
        precacheFonts(cache)
      ]);
    }).then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener("activate", function (event) {
  event.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.map(function (key) {
        var ours = key.indexOf("mess-shell-") === 0 ||
                   key.indexOf("mess-runtime-") === 0;
        if (ours && key !== SHELL_CACHE && key !== RUNTIME_CACHE) {
          return caches.delete(key); /* পুরোনো version-এর cache মুছে যাবে */
        }
        return null;
      }));
    }).then(function () {
      if (self.registration.navigationPreload) {
        return self.registration.navigationPreload.enable().catch(function () {});
      }
      return null;
    }).then(function () { return self.clients.claim(); })
  );
});

function isSupabaseApi(url) {
  /* হিসাবের ডাটা (Supabase API/auth) কখনো cache নয় — সবসময় সরাসরি
     network, নইলে পুরোনো হিসাব দেখাতে পারে। Offline-এ এই request
     fail করবে, app তখন ডিভাইসের সেভ করা ডাটাতেই চলবে। */
  return /\.supabase\.co$/i.test(url.hostname);
}

function isCacheableCdn(url) {
  return url.hostname === "cdn.jsdelivr.net" ||
         url.hostname === "fonts.googleapis.com" ||
         url.hostname === "fonts.gstatic.com";
}

function putInRuntime(request, response) {
  if (!response || !(response.ok || response.type === "opaque")) return response;
  var copy = response.clone();
  caches.open(RUNTIME_CACHE).then(function (cache) {
    cache.put(request, copy).catch(function () {});
  });
  return response;
}

/* পেজ খোলা (navigation): আগে network (নতুন version সঙ্গে সঙ্গে আসবে),
   net না থাকলে cache-এর app shell — offline-এও পুরো app খুলবে। */
function handleNavigation(event) {
  return Promise.resolve(event.preloadResponse)
    .then(function (preload) { return preload || fetch(event.request); })
    .then(function (res) {
      if (res && res.ok) {
        var copyA = res.clone();
        var copyB = res.clone();
        caches.open(SHELL_CACHE).then(function (cache) {
          cache.put("./index.html", copyA).catch(function () {});
          cache.put("./", copyB).catch(function () {});
        }).catch(function () {});
      }
      return res;
    })
    .catch(function () {
      return caches.match("./index.html", { ignoreSearch: true })
        .then(function (hit) { return hit || caches.match("./", { ignoreSearch: true }); })
        .then(function (hit) {
          return hit || new Response(
            "<!doctype html><html lang=\"bn\"><meta charset=\"utf-8\">" +
            "<meta name=\"viewport\" content=\"width=device-width,initial-scale=1\">" +
            "<title>মেস ম্যানেজমেন্ট</title>" +
            "<p style=\"font-family:sans-serif;padding:24px;line-height:1.7\">" +
            "ইন্টারনেট নেই, আর অ্যাপটা এই ডিভাইসে এখনো সেভ হয়নি।<br>" +
            "একবার online-এ খুললেই এরপর থেকে offline-এও খুলবে।</p>",
            { headers: { "Content-Type": "text/html; charset=utf-8" } }
          );
        });
    });
}

/* CDN library/font: cache-first (offline-এ সঙ্গে সঙ্গে আসবে),
   পেছনে নতুনটা এনে cache হালনাগাদ রাখবে (stale-while-revalidate)। */
function handleCdn(event) {
  return caches.match(event.request).then(function (hit) {
    var network = fetch(event.request)
      .then(function (res) { return putInRuntime(event.request, res); })
      .catch(function () { return hit; });
    return hit || network;
  });
}

/* একই site-এর বাকি file: stale-while-revalidate। */
function handleSameOrigin(event) {
  return caches.match(event.request).then(function (hit) {
    var network = fetch(event.request)
      .then(function (res) { return putInRuntime(event.request, res); })
      .catch(function () { return hit; });
    return hit || network;
  });
}

self.addEventListener("fetch", function (event) {
  var request = event.request;
  if (request.method !== "GET") return; /* sync-এর লেখা সরাসরি network-এ */
  var url;
  try { url = new URL(request.url); } catch (e) { return; }
  if (url.protocol !== "https:" && url.protocol !== "http:") return;
  if (isSupabaseApi(url)) return; /* ডাটা কখনো cache নয় */
  if (request.mode === "navigate") { event.respondWith(handleNavigation(event)); return; }
  if (isCacheableCdn(url)) { event.respondWith(handleCdn(event)); return; }
  if (url.origin === self.location.origin) {
    event.respondWith(handleSameOrigin(event));
  }
  /* অন্য site-এর request-এ হাত দেওয়া হয় না */
});

/* app থেকে "SKIP_WAITING" এলে নতুন version সঙ্গে সঙ্গে চালু হবে */
self.addEventListener("message", function (event) {
  if (event.data && event.data.type === "SKIP_WAITING") self.skipWaiting();
});
