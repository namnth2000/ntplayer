import { getMedia } from "./db.js";
import { byteRange } from "./ranges.js";

const cacheName = "ntplayer-shell-" + "__BUILD_ID__";
const assets = ["__ASSET_FILES__"];
const base = self.registration.scope;
const cachedUrls = new Set(assets.map(path => new URL(path, base).href));
const audioPrefix = new URL("__audio/", base).pathname;
const probes = new Map();

self.addEventListener("message", event => {
  const { type, id, blob } = event.data || {};
  if (typeof id !== "string" || !/^probe-[\da-f-]+$/.test(id)) return;
  if (type === "drop-probe") {
    probes.delete(id);
  } else if (type === "audio-probe" && blob instanceof Blob && event.ports[0]) {
    probes.set(id, blob);
    setTimeout(() => probes.delete(id), 15000);
    event.ports[0].postMessage("ready");
  }
});

self.addEventListener("install", event => {
  event.waitUntil((async () => {
    const cache = await caches.open(cacheName);
    await cache.addAll(assets.map(asset => new Request(new URL(asset, base), { cache: "reload" })));
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names.filter(name => name.startsWith("ntplayer-shell-") && name !== cacheName).map(name => caches.delete(name)));
    await self.clients.claim();
  })());
});

async function serveAudio(request, id) {
  const blob = id.startsWith("probe-") ? probes.get(id) : await getMedia(id);
  if (!blob) return new Response(null, { status: 404 });
  const headers = new Headers({
    "Accept-Ranges": "bytes",
    "Content-Type": blob.type || "application/octet-stream",
    "Cache-Control": "no-store"
  });
  const range = byteRange(request.headers.get("Range"), blob.size);
  if (range === false) {
    headers.set("Content-Range", "bytes */" + blob.size);
    return new Response(null, { status: 416, headers });
  }
  let body = blob;
  if (range) {
    const [start, end] = range;
    headers.set("Content-Range", "bytes " + start + "-" + end + "/" + blob.size);
    body = blob.slice(start, end + 1);
  }
  headers.set("Content-Length", String(body.size));
  return new Response(request.method === "HEAD" ? null : body, { status: range ? 206 : 200, headers });
}

self.addEventListener("fetch", event => {
  const { request } = event;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith(audioPrefix) && ["GET", "HEAD"].includes(request.method)) {
    const id = url.pathname.slice(audioPrefix.length).split(".")[0];
    event.respondWith(serveAudio(request, id).catch(() => new Response(null, { status: 500 })));
    return;
  }
  if (request.method !== "GET") return;
  if (request.mode === "navigate" && [new URL(base).pathname, new URL("index.html", base).pathname].includes(url.pathname)) {
    event.respondWith(caches.open(cacheName).then(cache => cache.match(new URL("./", base))).then(hit => hit || fetch(request)));
    return;
  }
  url.search = "";
  if (cachedUrls.has(url.href)) {
    event.respondWith(caches.open(cacheName).then(cache => cache.match(url)).then(hit => hit || fetch(request)));
  }
});
