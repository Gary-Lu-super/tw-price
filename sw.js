// Service worker：在背景幫網頁留一份備份，沒有網路時也打得開（看到的是上次連線時的資料）。
//
// 做法是「先連網路，連不上才用備份」：有網路時永遠拿最新的檔案，並順手更新備份。
// 用備份時，畫面上的「更新時間」是備份那時候的；超過一天半，網頁會在最上面提醒。
// 改了網頁的檔案之後，把下面的 VERSION 加 1，舊的備份就會被清掉。

const VERSION = 1;
const PREFIX = 'pricewatch-v';
const CACHE = `${PREFIX}${VERSION}`;
const SHELL = [
  './',
  'index.html',
  'manifest.webmanifest',
  'css/app.css',
  'js/main.js',
  'js/format.js',
  'js/chart.js',
  'js/parts.js',
  'js/view_today.js',
  'js/view_item.js',
  'js/view_forecast.js',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/icon-maskable-512.png',
  'icons/apple-touch-icon.png',
  'data/today.json',
  'data/series.json',
  'data/forecast.json',
];

self.addEventListener('install', (event) => {
  // cache: 'reload' 是叫瀏覽器不要拿自己暫存的舊檔案來當備份，一定要向網站拿。
  const requests = SHELL.map((url) => new Request(url, { cache: 'reload' }));
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(requests)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      // 只清「自己的舊版本」。同一個網址底下（例如同一個 GitHub 帳號的其他網站）別人的備份不能動。
      .then((names) => Promise.all(
        names.filter((name) => name.startsWith(PREFIX) && name !== CACHE).map((name) => caches.delete(name)),
      ))
      .then(() => self.clients.claim()),
  );
});

async function networkFirst(request) {
  const cache = await caches.open(CACHE);
  const saved = () => cache.match(request, { ignoreSearch: true });
  try {
    // no-cache：每次都向網站確認檔案有沒有變（沒變的話網站只回一句「沒變」，很省）。
    // 這樣可以減少「有的檔案是新的、有的還是瀏覽器暫存的舊檔」。不是完全不會發生：
    // 網頁還開著沒關時，瀏覽器可能直接用記憶體裡的舊程式，最多約 10 分鐘（GitHub Pages 的暫存時間）。
    const response = await fetch(request, { cache: 'no-cache' });
    if (response.ok) {
      // 備份存不進去（例如手機空間滿了）不影響這一次：照樣把剛拿到的新檔案交給網頁。
      await cache.put(request, response.clone()).catch(() => undefined);
      return response;
    }
    // 伺服器有回應但檔案拿不到（例如正在更新網站的那幾秒）：有備份就先用備份。
    return (await saved()) ?? response;
  } catch (error) {
    const backup = await saved();
    if (backup) return backup;
    throw error;
  }
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return;
  event.respondWith(networkFirst(request));
});
