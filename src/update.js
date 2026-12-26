// ---------- обновление в фоне ----------
// Новую версию скачивает sw.js, пока приложением пользуются: ничего не показываем и не перезагружаем под пальцами.
// Скачалась — включается, когда приложение свернули; не успела — когда в него вернулись и ещё не тронули;
// или сама, при следующем запуске. Экран и прокрутка возвращаются на место.
const BUILD = (document.querySelector('meta[name="app-build"]') || {}).content || '';
const UPD_ON = !!BUILD && BUILD !== 'dev' && 'serviceWorker' in navigator && /^https?:$/.test(location.protocol);
const BASE = new URL('./', location.href).pathname; // адрес приложения: у каждого на github.io свои ключи
const sess = {
  get(k) { try { return JSON.parse(sessionStorage.getItem('app:' + BASE + ':' + k) || 'null'); } catch (e) { return null; } },
  set(k, v) { try { sessionStorage.setItem('app:' + BASE + ':' + k, JSON.stringify(v)); return true; } catch (e) { return false; } },
  del(k) { try { sessionStorage.removeItem('app:' + BASE + ':' + k); } catch (e) { /* нет хранилища */ } }
};
let updNew = '';    // метка скачанной версии, которая ждёт включения
let updReg = null;

function isBusy() {
  const a = document.activeElement;
  if (a && (a.matches('input, textarea, select') || a.isContentEditable)) return true;
  try { return !!window.appBusy(); } catch (e) { return true; } // не поняли, занято ли, — не мешаем
}

// какая версия лежит на устройстве — отвечает sw.js
function updAsk() {
  const c = navigator.serviceWorker.controller;
  if (!c) return;
  const ch = new MessageChannel();
  ch.port1.onmessage = (e) => {
    updNew = typeof e.data === 'string' && e.data !== BUILD ? e.data : '';
    if (document.visibilityState !== 'visible') updGo();
  };
  c.postMessage('build', [ch.port2]);
}

// Есть ли на сайте версия новее: браузер сверяет короткий sw.js, остальное скачивается, только если она есть.
// Ответ: true — есть, false — нет, null — проверить не вышло.
async function updCheck() {
  if (!UPD_ON || navigator.onLine === false) return null;
  try {
    if (updReg) await updReg.update();
    else { updReg = await navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }); updAsk(); }
    return !!(updNew || (updReg.active && (updReg.installing || updReg.waiting)));
  } catch (e) { return null; }
}

// адрес без служебной метки; остальные параметры (?class=7) остаются
const query = () => location.search.slice(1).split('&').filter((p) => p && !/^(app-v=|v=\d{4}-\d\d-\d\d(·|%C2%B7))/i.test(p));

function updGo() {
  if (!updNew || isBusy()) return false;
  const was = sess.get('upd');
  if (was && was.to === updNew && Date.now() - was.at < 600000) return false; // только что пробовали, а версия прежняя: по кругу не ходим
  let screen;
  try { screen = window.appScreen.save(); } catch (e) { return false; } // экран не запомнить — включится при следующем запуске
  if (!sess.set('back', { screen, y: Math.round(window.scrollY), at: Date.now() }) || !sess.set('upd', { to: updNew, at: Date.now() })) return false;
  location.replace(location.pathname + '?' + query().concat('app-v=' + encodeURIComponent(updNew)).join('&') + location.hash);
  return true;
}

// открылись после обновления — возвращаем экран и прокрутку
(() => {
  const back = sess.get('back');
  sess.del('back');
  const q = query().join('&');
  if (location.search.slice(1) !== q) { try { history.replaceState(null, '', location.pathname + (q ? '?' + q : '') + location.hash); } catch (e) { /* не страшно */ } }
  if (!window.appUpdated || !back || Date.now() - back.at > 86400000) return;
  try {
    if (back.screen && window.appScreen.restore(back.screen, back.y)) return; // вернулись к тому же абзацу — прокручивать не нужно
  } catch (e) { /* не вышло — останется экран, который открыл boot() */ }
  window.scrollTo({ top: back.y || 0, behavior: 'instant' });
})();

if (UPD_ON) {
  navigator.serviceWorker.addEventListener('controllerchange', updAsk);
  updCheck();
  // со значка приложение часто не открывается заново, а продолжается с прошлого раза — само за новой версией не сходит
  document.addEventListener('visibilitychange', () => { if (!updGo() && document.visibilityState === 'visible') updCheck(); });
  window.addEventListener('pageshow', (e) => { if (e.persisted && !updGo()) updCheck(); });
  window.addEventListener('online', updCheck);
  setInterval(() => { if (document.visibilityState === 'visible') updCheck(); }, 600000);
}

// для проверок (tools/)
window.__upd = { get build() { return BUILD; }, get on() { return UPD_ON; }, get found() { return updNew; }, check: updCheck, busy: isBusy };
window.__app = { UI, BOOK, BOOKS, CLOUD, CLOUDS, TEXT, splash, store, refresh };
