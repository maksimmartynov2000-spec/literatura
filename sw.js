// Служебный файл (service worker): приложение открывается с устройства сразу, даже без сети,
// а новая версия скачивается в фоне и включается, когда приложение свернули или открыли заново.
// - У каждой версии своя копия файлов. Метку версии сюда и в index.html ставит tools/stamp.py, она одна и та же.
// - Новая копия принимается только целиком и только если страница в ней — той же версии: сразу после выкладки серверы
//   несколько минут отдают то новые файлы, то прежние. Не сошлось — работает прежняя копия, попробуем в следующий раз.
// - Тексты книг — отдельные файлы (TEXTS), в имени каждого — хэш содержимого. Книга не менялась — имя прежнее, и файл берётся
//   из прежней копии, а не из сети. Скачан он или взят с устройства — содержимое сверяется с хэшем.
// - Прежняя копия остаётся до следующего обновления: открытая страница прежней версии найдёт в ней свои тексты.
// - Копию на устройстве стёрли (целиком или частично) — при открытии с интернетом она докачивается сама (repair).
// - Когда новая версия включена, страница узнаёт об этом по событию controllerchange (src/update.js).
const BUILD = '2026-12-26·f18b76e9';
// Все файлы сайта, кроме самого sw.js. './' — это index.html. Добавили картинку — впишите: 'img/cat.png'.
const FILES = ['./', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png', 'icon-maskable-512.png', 'apple-touch-icon.png'];
// Тексты книг. Список ставит tools/build.py — руками не править.
const TEXTS = [
  'books-data/nekrasov.e55102ac5fd3.json',
  'books-data/chto-delat.a50c4020c098.json',
  'books-data/otcy-i-deti.d390e36b268a.json',
  'books-data/bespridannica.14902d0002f1.json',
  'books-data/oblomov.72a354bff8d6.json',
  'books-data/ionych.b51c1c0f4e33.json',
  'books-data/chelovek-v-futlyare.061130250eec.json',
  'books-data/levsha.f9e673f2ec45.json',
  'books-data/palata-6.1145d81cae0f.json',
  'books-data/groza.664729253a26.json',
  'books-data/prestuplenie-i-nakazanie.99a1e2394f05.json',
  'books-data/voyna-i-mir.1651671f5f64.json',
];

// Адрес github.io общий для всех приложений, поэтому имя копии берём из адреса приложения. Вручную не прописывать.
const BASE = new URL(self.registration.scope).pathname; // например, /drobi/
const MINE = 'app:' + BASE + ':';
const CACHE = MINE + BUILD;
const HOME = new URL('./', self.registration.scope).href;
const URLS = new Set(FILES.map((f) => new URL(f, HOME).href));
const BOOKS = new Set(TEXTS.map((f) => new URL(f, HOME).href));
const DONE = HOME + '?done'; // отметка «копия скачана целиком» и когда: на сайте такого файла нет

async function load(cache, url) {
  // метка в адресе — чтобы не получить прежний файл из кэша браузера или GitHub Pages
  const r = await fetch(new Request(url + '?v=' + encodeURIComponent(BUILD), { cache: 'reload' }));
  if (r.status !== 200) throw new Error(url + ': ' + r.status);
  if (url === HOME) {
    const text = await r.clone().text();
    if (!text.includes('<meta name="app-build" content="' + BUILD + '">')) throw new Error('страница другой версии');
  }
  await cache.put(url, r);
}

// ---------- тексты книг ----------
const isBook = (url) => /\/books-data\/[a-z0-9-]+\.[0-9a-f]{12}\.json$/.test(url) && url.startsWith(HOME);
async function whole(url, r) { // содержимое совпало с хэшем в имени
  const h = await crypto.subtle.digest('SHA-256', await r.clone().arrayBuffer());
  return url.includes('.' + [...new Uint8Array(h)].map((x) => x.toString(16).padStart(2, '0')).join('').slice(0, 12) + '.json');
}
const mine = async () => (await caches.keys()).filter((k) => k.startsWith(MINE));
// файл из копий на устройстве: сначала своей версии, потом прежних
async function onDevice(url) {
  for (const k of [CACHE, ...(await mine()).filter((x) => x !== CACHE)]) {
    const r = await caches.match(url, { cacheName: k });
    if (r) return r;
  }
  return null;
}
async function loadBook(cache, url) {
  const old = await onDevice(url);
  if (old && await whole(url, old)) { await cache.put(url, old); return; }
  // имя меняется вместе с содержимым, поэтому годится и то, что браузер только что скачал для страницы; не совпало — заново из сети
  for (const how of ['default', 'reload']) {
    const r = await fetch(new Request(url, { cache: how }));
    if (r.status === 200 && await whole(url, r)) { await cache.put(url, r); return; }
  }
  throw new Error(url + ': не скачался целиком');
}

async function install() {
  try {
    const cache = await caches.open(CACHE);
    await Promise.all([...[...URLS].map((u) => load(cache, u)), ...[...BOOKS].map((u) => loadBook(cache, u))]);
    await cache.put(DONE, new Response(String(Date.now())));
  } catch (e) {
    await caches.delete(CACHE);
    throw e;
  }
  await self.skipWaiting();
}
// Каких-то файлов своей версии на устройстве нет — докачиваем. Сначала страница: если на сайте уже другая версия,
// load остановится на сверке меток и ничего не запишет. Нет связи — тоже ничего страшного: попробуем при следующем открытии.
// Тексты книг сверяются сами, по хэшу, поэтому их докачиваем в любом случае.
let repairing = null;
async function repair() {
  const cache = await caches.open(CACHE);
  const lost = async (all) => { const have = await Promise.all(all.map((u) => cache.match(u))); return all.filter((u, i) => !have[i]); };
  await Promise.all((await lost([...BOOKS])).map((u) => loadBook(cache, u).catch(() => {})));
  const files = await lost([...URLS]);
  if (files.length) {
    await load(cache, HOME);
    await Promise.all(files.filter((u) => u !== HOME).map((u) => load(cache, u)));
  }
  if (!(await cache.match(DONE)) && !(await lost([...BOOKS])).length) await cache.put(DONE, new Response(String(Date.now()))); // копия снова целая
}
// удаляем только свои копии: остаётся нынешняя и последняя из прежних, скачанных целиком; чужие не трогаем
async function clean() {
  const old = (await mine()).filter((k) => k !== CACHE);
  const at = await Promise.all(old.map(async (k) => { const r = await caches.match(DONE, { cacheName: k }); return r ? +(await r.text()) || 0 : -1; }));
  const best = Math.max(...at), keep = best < 0 ? '' : old[at.lastIndexOf(best)];
  await Promise.all(old.filter((k) => k !== keep).map((k) => caches.delete(k)));
}
self.addEventListener('install', (e) => e.waitUntil(install()));
self.addEventListener('activate', (e) => e.waitUntil(clean().then(() => self.clients.claim())));
// страница спрашивает, какая версия лежит на устройстве
self.addEventListener('message', (e) => { if (e.data === 'build' && e.ports[0]) e.ports[0].postMessage(BUILD); });

self.addEventListener('fetch', (e) => {
  const req = e.request;
  // Range — звук и видео: Safari ждёт от них ответ по частям, поэтому такие запросы идут в сеть
  if (req.method !== 'GET' || req.headers.has('range')) return;
  const u = new URL(req.url);
  if (u.searchParams.has('upd')) return; // так проверяли обновление прежние версии шаблона — им нужен ответ сайта
  let url = u.origin + u.pathname;
  if (url === HOME + 'index.html') url = HOME;
  if (isBook(url)) { e.respondWith(onDevice(url).catch(() => null).then((r) => r || fetch(req))); return; } // и для страницы прежней версии
  if (!URLS.has(url)) return; // не наш файл — из сети
  const answer = caches.open(CACHE).then((c) => c.match(url)).catch(() => null).then((r) => r || fetch(req));
  e.respondWith(answer);
  // приложение открыли: сначала отдаём страницу, потом проверяем, цела ли копия, — открытие не ждёт
  if (req.mode === 'navigate' && url === HOME) {
    e.waitUntil(answer.catch(() => {}).then(() => (repairing = repairing || repair().catch(() => {}).then(() => { repairing = null; }))));
  }
});
