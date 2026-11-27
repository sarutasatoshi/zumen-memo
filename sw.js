/* 図面メモ：電波がない所でもアプリを開けるようにするための仕組み（サービスワーカー）
   ・ネットにつながっているときは、いつも最新の画面を取りに行き、控えを端末に残す
   ・つながっていないときは、端末に残した控えで開く
   ・PDFを読む部品（pdf.js）も、一度使えば控えを残す
   ※図面・印・写真のデータはここでは扱わない（端末の中の別の場所に保存されている） */
const CACHE = 'zumen-memo-v1';
const FILES = ['./', './index.html', './manifest.webmanifest', './icon-192.png', './icon-512.png', './apple-touch-icon.png'];
const LIB = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/';

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

// 最新を取りに行く（4秒で返事がなければ控えを使う）
function fromNetwork(req) {
  return new Promise((res, rej) => {
    const timer = setTimeout(() => rej(new Error('timeout')), 4000);
    fetch(req, { cache: 'no-cache' }).then(r => { clearTimeout(timer); res(r); }, err => { clearTimeout(timer); rej(err); });
  });
}
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  // PDFの部品は版が決まっているので、控えがあればそれを使う
  if (req.url.startsWith(LIB)) {
    e.respondWith(caches.open(CACHE).then(async cache => {
      const hit = await cache.match(req.url);
      if (hit) return hit;
      const r = await fetch(req.url, { mode: 'cors' });
      if (r && r.ok) cache.put(req.url, r.clone());
      return r;
    }));
    return;
  }
  if (new URL(req.url).origin !== location.origin) return;
  const isPage = req.mode === 'navigate';
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    try {
      const r = await fromNetwork(req);
      if (r && r.ok) cache.put(isPage ? './' : req, r.clone());
      return r;
    } catch (err) {
      const hit = isPage ? (await cache.match('./')) || (await cache.match('./index.html'))
                         : await cache.match(req, { ignoreSearch: true });
      if (hit) return hit;
      throw err;
    }
  })());
});
