// Проверка: вид на ширине 393 (iPhone 15) и 744 (iPad mini), светлая и тёмная тема; список файлов в sw.js;
// номер версии, старые сохранения, обновление в фоне, стёртая копия, работа без интернета, два приложения на одном адресе.
// Экраны самого приложения проверяет tools/app-check.js, облако — tools/cloud-check.js.
// Запуск: node tools/check.js   (нужен Playwright; скриншоты — в .work/)
const { chromium } = require('playwright');
const { execFileSync } = require('child_process');
const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const WORK = path.join(ROOT, '.work');

// Что лежит в репозитории, но самому приложению не нужно. Всё остальное должно быть в списке FILES в sw.js, тексты книг — в TEXTS.
const NOT_SITE = [/^sw\.js$/, /^(tools|src|books|docs)\//, /(^|\/)\./, /\.md$/i, /^LICENSE/i, /^CNAME$/];

const PAGE = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const SW = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
const RX_META = /(<meta name="app-build" content=")([^"]*)/, RX_BUILD = /^(const BUILD = ')([^']*)/m, RX_FILES = /^const FILES = \[([\s\S]*?)\];$/m;
const FILES = [...((SW.match(RX_FILES) || [])[1] || '').matchAll(/(['"])(.+?)\1/g)].map((m) => m[2]);
const RX_TEXTS = /^const TEXTS = \[([\s\S]*?)\];$/m, TEXTS = [...((SW.match(RX_TEXTS) || [])[1] || '').matchAll(/'(.+?)'/g)].map((m) => m[1]);

// Сайт на время проверок — в памяти: адрес → содержимое. Приложения лежат в папках, как на github.io.
const site = new Map();
let down = false; // «интернета нет»
let slow = 0;     // на сколько мс задерживать файлы, которые качает sw.js (у них ?v= в адресе)
const V = (n) => `2026-01-0${n}·${String(n).repeat(8)}`;
const putPage = (app, n) => site.set(app, PAGE.replace(RX_META, (_, a) => a + V(n)));
const putSw = (app, n, more = [], texts = TEXTS) => site.set(app + 'sw.js', SW.replace(RX_BUILD, (_, a) => a + V(n)).replace(RX_FILES, () => 'const FILES = ' + JSON.stringify([...FILES, ...more]) + ';').replace(RX_TEXTS, () => 'const TEXTS = ' + JSON.stringify(texts) + ';'));
const asked = []; // тексты книг, за которыми приходили на сайт
const put = (app, n, more) => {
  for (const f of [...FILES, ...TEXTS]) if (f !== './' && fs.existsSync(path.join(ROOT, f))) site.set(app + f, fs.readFileSync(path.join(ROOT, f)));
  putPage(app, n); putSw(app, n, more);
};
const TYPES = { js: 'text/javascript', css: 'text/css', svg: 'image/svg+xml', png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp', json: 'application/json', webmanifest: 'application/manifest+json', txt: 'text/plain; charset=utf-8' };
const server = http.createServer(async (req, res) => {
  if (slow && /\?v=|\/books-data\//.test(req.url)) await new Promise((r) => setTimeout(r, slow));
  if (down) { req.socket.destroy(); return; }
  const p = decodeURIComponent(req.url.split('?')[0]).replace(/\/index\.html$/, '/');
  if (p.includes('/books-data/')) asked.push(p.split('/').pop());
  if (!site.has(p)) { res.writeHead(404); res.end(); return; }
  // как GitHub Pages: браузеру разрешено держать файл 10 минут. В /fix/ — нельзя: иначе он откроет страницу без сети и без нашей копии
  res.writeHead(200, { 'Content-Type': TYPES[p.split('.').pop()] || 'text/html; charset=utf-8', 'Cache-Control': p.startsWith('/fix/') ? 'no-store' : 'max-age=600' });
  res.end(site.get(p));
});

let fails = 0;
const ok = (cond, what) => { console.log((cond ? '  ✓ ' : '  ✗ ') + what); if (!cond) fails++; };

(async () => {
  fs.mkdirSync(WORK, { recursive: true });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const origin = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch();

  console.log('Файлы:');
  const repo = execFileSync('git', ['-c', 'core.quotePath=false', 'ls-files', '-co', '--exclude-standard', '-z'], { cwd: ROOT, encoding: 'utf8' })
    .split('\0').filter((f) => f && fs.existsSync(path.join(ROOT, f)) && !NOT_SITE.some((rx) => rx.test(f)));
  const lost = repo.filter((f) => ![...FILES, ...TEXTS].includes(f === 'index.html' ? './' : f));
  const extra = [...FILES, ...TEXTS].filter((f) => f !== './' && !repo.includes(f));
  ok(lost.length === 0, 'все файлы сайта есть в списках FILES и TEXTS в sw.js' + (lost.length ? ' — нет: ' + lost.join(', ') : ''));
  ok(extra.length === 0, 'в списках нет лишнего' + (extra.length ? ' — лишние: ' + extra.join(', ') : ''));
  let fresh = true;
  try { execFileSync('python3', [path.join(__dirname, 'build.py'), '--check']); } catch (e) { fresh = false; }
  ok(fresh, 'книги без ошибок, сайт собран из исходников (python3 tools/build.py)');
  const mark = (PAGE.match(RX_META) || [])[2];
  ok(mark && mark === (SW.match(RX_BUILD) || [])[2], `метка в index.html и sw.js одна и та же (${mark})`);

  // ---------- номер версии: целое число, +1 в каждом PR, который меняет приложение ----------
  console.log('Версия:');
  const git = (...a) => { try { return execFileSync('git', ['-c', 'core.quotePath=false', ...a], { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 1 << 28 }).trimEnd(); } catch (e) { return null; } };
  const RX_VER = /<meta name="app-version" content="([^"]*)">/;
  const verOf = (html) => Number(((html || '').match(RX_VER) || [])[1]) || 0;
  const rawVer = (PAGE.match(RX_VER) || [])[1], ver = verOf(PAGE);
  ok(/^[1-9]\d*$/.test(rawVer || ''), `номер версии — целое число (${rawVer})`);
  const base = git('merge-base', 'origin/main', 'HEAD');
  if (!base) console.log('  – сравнить с main не с чем (нет origin/main)');
  else {
    // метки и номер сами по себе — не изменение приложения
    const bare = (t) => (t || '').replace(RX_META, '$1').replace(RX_BUILD, '$1').replace(/<meta name="app-version"[^>]*>\n?/, '').trimEnd();
    const names = (git('diff', '--name-only', base) || '').split('\n').concat(repo.filter((f) => git('cat-file', '-e', base + ':' + f) === null));
    const changed = names.some((f) => f === 'index.html' || f === 'sw.js'
      ? bare(git('show', base + ':' + f)) !== bare(fs.existsSync(path.join(ROOT, f)) ? fs.readFileSync(path.join(ROOT, f), 'utf8') : '')
      : f && !NOT_SITE.some((rx) => rx.test(f)));
    const was = verOf(git('show', base + ':index.html')), main = verOf(git('show', 'origin/main:index.html'));
    // приложение только что создано из шаблона: в main один коммит, номер в нём — от шаблона
    const first = git('rev-list', '--count', base) === '1' && git('rev-parse', '--is-shallow-repository') === 'false';
    if (!main) ok(ver >= 1, 'в main номера ещё нет — начинаем отсчёт');
    else if (!changed) ok(ver === was, `приложение не менялось — номер прежний (${was})`);
    else if (first) ok(ver === 1, 'первый PR нового приложения — версия 1');
    else ok(ver === main + 1, `приложение изменилось — номер на 1 больше, чем в main (${main} → ${main + 1})`);
  }

  put('/', 1);
  const url = origin + '/';

  console.log('Вид:');
  for (const [name, w, h] of [['iphone15', 393, 852], ['ipadmini', 744, 1133], ['ipadmini-land', 1133, 744]]) {
    for (const scheme of ['light', 'dark']) {
      const ctx = await browser.newContext({ viewport: { width: w, height: h }, colorScheme: scheme, deviceScaleFactor: 1, hasTouch: true, serviceWorkers: 'block' });
      await ctx.addInitScript(() => { window.__NOSPLASH = true; });
      const page = await ctx.newPage();
      const errs = [];
      page.on('pageerror', (e) => errs.push(String(e)));
      await page.goto(url);
      await page.waitForTimeout(300);
      const sw = await page.evaluate(() => document.documentElement.scrollWidth);
      const small = await page.evaluate(() => [...document.querySelectorAll('body *')].filter((el) => el.offsetParent && el.childNodes.length && parseFloat(getComputedStyle(el).fontSize) < 15).length);
      ok(sw <= w, `${name} ${scheme}: нет прокрутки вбок (${sw} ≤ ${w})`);
      ok(small === 0, `${name} ${scheme}: нет текста мельче 15px`);
      ok(errs.length === 0, `${name} ${scheme}: без ошибок JS ${errs.join('; ')}`);
      await page.screenshot({ path: path.join(WORK, `${name}-${scheme}.png`), fullPage: true });
      await ctx.close();
    }
  }

  // ---------- обновление: приложение само по себе, без опоры на его содержимое ----------
  // busy и экран подменяем, чтобы проверка подходила любому приложению; страницу удлиняем, чтобы было что прокручивать
  const phone = async () => {
    const ctx = await browser.newContext({ viewport: { width: 393, height: 852 } });
    await ctx.addInitScript(() => {
      window.__NOSPLASH = true; window.__busy = false; window.__screen = { tab: 'первая' }; window.__restored = null;
      const fix = (k, v) => Object.defineProperty(window, k, { get: () => v, set() {} });
      fix('appBusy', () => window.__busy);
      fix('appScreen', { save: () => window.__screen, restore: (s) => { window.__restored = s; } });
      document.addEventListener('readystatechange', () => { document.documentElement.style.minHeight = '4000px'; });
      new MutationObserver((_, o) => {
        if (!document.body) return;
        window.__early = window.appUpdated; // каким был признак, пока на экране ещё ничего нет
        document.body.style.minHeight = '4000px'; o.disconnect();
      }).observe(document, { childList: true, subtree: true });
    });
    return ctx;
  };
  const open = async (ctx, addr) => {
    const page = await ctx.newPage();
    await page.goto(origin + addr);
    await page.waitForFunction(() => navigator.serviceWorker.controller, null, { timeout: 8000 }).catch(() => {});
    await page.waitForTimeout(200);
    await page.evaluate(() => { window.__same = true; }); // пропадёт, если страница перезагрузится
    return page;
  };
  const build = (page) => page.evaluate(() => window.__upd.build);
  const found = (page) => page.evaluate(() => window.__upd.found);
  const same = (page) => page.evaluate(() => window.__same === true);
  const caches_ = (page) => page.evaluate(async () => (await caches.keys()).sort());
  const check = (page) => page.evaluate(() => window.__upd.check());
  const till = (page, key, v) => page.waitForFunction(([k, v]) => window.__upd && window.__upd[k] === v, [key, v], { timeout: 6000 }).then(() => true, () => false);
  const vis = async (page, state) => {
    await page.evaluate((s) => {
      Object.defineProperty(document, 'visibilityState', { get: () => s, configurable: true });
      document.dispatchEvent(new Event('visibilitychange'));
    }, state).catch(() => {}); // страница могла уже уйти на новую версию
    await page.waitForTimeout(1000);
  };
  const saved = (page) => page.evaluate(() => Object.keys(localStorage).sort());
  const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const updated = async (page, v) => eq(await page.evaluate(() => [window.__early, window.appUpdated]), [v, v]); // и до первого экрана, и потом

  console.log('Старые сохранения:');
  put('/saves/', 1);
  for (const s of JSON.parse(fs.readFileSync(path.join(__dirname, 'saves.json'), 'utf8'))) {
    const c = await browser.newContext({ viewport: { width: 393, height: 852 }, serviceWorkers: 'block' });
    // ключ — как APP_KEY в index.html; поменяли его в приложении — прогресс у людей пропадёт, и проверка это покажет
    // «ключи» — записи прежних приложений на том же адресе, их имена — как есть
    await c.addInitScript(([d, raw]) => {
      window.__NOSPLASH = true;
      for (const k in d) localStorage.setItem('app-' + location.pathname.replace(/[^a-z0-9]+/gi, '-') + ':' + k, JSON.stringify(d[k]));
      for (const k in raw) localStorage.setItem(k, JSON.stringify(raw[k]));
    }, [s['данные'] || {}, s['ключи'] || {}]);
    const p = await c.newPage(), bad = [];
    p.on('pageerror', (e) => bad.push(String(e)));
    await p.goto(origin + '/saves/');
    await p.waitForTimeout(300);
    for (const [sel, want] of Object.entries(s['видно'])) {
      const got = await p.evaluate((q) => { const el = document.querySelector(q); return el && (el.matches('input, textarea, select') ? el.value : el.textContent.replace(/\s+/g, ' ').trim()); }, sel);
      if (got !== want) bad.push(`${sel}: «${got}» вместо «${want}»`);
    }
    ok(bad.length === 0, s['что'] + (bad.length ? ' — ' + bad.join('; ') : ''));
    await c.close();
  }

  console.log('Обновление в фоне:');
  put('/one/', 1);
  let ctx = await phone(), page = await open(ctx, '/one/?class=7#part');
  ok(eq([await page.evaluate(() => window.__upd.on), await found(page), await caches_(page)], [true, '', ['app:/one/:' + V(1)]]), 'первый запуск — копия на устройстве, имя из адреса приложения');
  // версия может стоять и в закрытых настройках — главное, чтобы была на странице
  ok(new RegExp('Версия\\s*' + ver + '(?![\\d·.-])').test(await page.evaluate(() => { const b = document.body.cloneNode(true); b.querySelectorAll('script, style').forEach((x) => x.remove()); return b.textContent; })), `человек видит «Версия ${ver}»`);
  ok(await updated(page, false), 'обычный запуск — appUpdated: false');
  await vis(page, 'hidden'); await vis(page, 'visible');
  ok(await same(page), 'та же версия — свернули и вернулись, ничего не происходит');

  // два снимка одинаковы. Сглаживание букв браузер иногда считает заново — разница до 2 оттенков из 255 глазу не видна
  const looksSame = async (pg, one, two) => {
    if (one.equals(two)) return true;
    const p = await pg.context().newPage(), src = [one, two].map((x) => 'data:image/png;base64,' + x.toString('base64'));
    const most = await p.evaluate(async (urls) => {
      const [x, y] = await Promise.all(urls.map(async (u) => { const i = new Image(); i.src = u; await i.decode(); const c = document.createElement('canvas'); c.width = i.width; c.height = i.height; const t = c.getContext('2d'); t.drawImage(i, 0, 0); return t.getImageData(0, 0, i.width, i.height); }));
      if (x.width !== y.width || x.height !== y.height) return 255;
      let m = 0; for (let k = 0; k < x.data.length; k++) m = Math.max(m, Math.abs(x.data[k] - y.data[k])); return m;
    }, src);
    await p.close(); return most <= 2;
  };
  await page.evaluate(() => { window.scrollTo(0, 777); window.__screen = { tab: 'третья' }; });
  const keys = await saved(page);
  put('/one/', 2);
  const before = await page.screenshot();
  await check(page);
  ok(await till(page, 'found', V(2)), 'новая версия скачалась');
  await page.waitForTimeout(500);
  ok(await same(page) && await build(page) === V(1) && await looksSame(page, before, await page.screenshot()), 'на экране ничего не изменилось, перезагрузки нет');
  await vis(page, 'hidden');
  ok(await till(page, 'build', V(2)), 'свернули — включилась новая версия');
  ok(await page.evaluate(() => Math.round(window.scrollY)) === 777, 'прокрутка на месте');
  ok(eq(await page.evaluate(() => window.__restored), { tab: 'третья' }), 'свой экран вернулся (appScreen)');
  ok(await updated(page, true), 'appUpdated: true, и готов до первого экрана — заставку можно не показывать');
  const kept = await saved(page);
  ok(keys.every((k) => kept.includes(k)), 'сохранения на месте');
  ok(page.url() === origin + '/one/?class=7#part', 'адрес прежний, без служебной метки');
  ok(eq(await caches_(page), ['app:/one/:' + V(1), 'app:/one/:' + V(2)]), 'прежняя копия остаётся до следующего обновления');
  await page.reload();
  ok(await updated(page, false), 'страницу перезагрузили — appUpdated снова false');

  await page.evaluate(() => {
    window.__same = true;
    const t = document.createElement('textarea'); t.id = '__field'; document.body.prepend(t); t.focus();
  });
  put('/one/', 3);
  await check(page); await till(page, 'found', V(3));
  await vis(page, 'hidden');
  ok(await same(page), 'курсор в поле ввода — не обновляется, даже если свернули');
  await vis(page, 'visible');
  await page.evaluate(() => { document.activeElement.blur(); window.__busy = true; });
  await vis(page, 'hidden');
  ok(await same(page), 'appBusy вернула true — не обновляется');
  await vis(page, 'visible');
  await page.evaluate(() => { window.__busy = false; });
  await page.waitForTimeout(300);
  ok(await same(page), 'освободился, но приложение на экране — не перезагружается');
  await vis(page, 'hidden');
  ok(await till(page, 'build', V(3)), 'свернули свободным — обновилось');

  put('/one/', 4);
  await check(page); await till(page, 'found', V(4));
  await page.close(); page = await open(ctx, '/one/');
  ok(await till(page, 'build', V(4)), 'закрыли и открыли заново — сразу новая версия');
  ok(await updated(page, false), 'и это обычный запуск — appUpdated: false');

  console.log('Только целиком и одной версии:');
  putSw('/one/', 5); // sw.js уже новый, а страницу сервер отдаёт прежнюю
  await check(page); await page.waitForTimeout(1000);
  const at4 = ['app:/one/:' + V(3), 'app:/one/:' + V(4)];
  ok(eq([await found(page), await caches_(page)], ['', at4]), 'метки не совпали — работает прежняя версия');
  put('/one/', 5, ['img/проба 1.txt']); // файл из списка не скачивается
  await check(page); await page.waitForTimeout(1000);
  ok(eq([await found(page), await caches_(page)], ['', at4]), 'один файл не скачался — работает прежняя версия');
  site.set('/one/img/проба 1.txt', 'картинка');
  await check(page);
  ok(await till(page, 'found', V(5)), 'всё на месте — новая версия принята');
  await vis(page, 'hidden');
  ok(await till(page, 'build', V(5)), 'и включилась');

  console.log('Два приложения на одном адресе:');
  put('/one-2/', 1); put('/', 1); // похожее имя и приложение в корне
  const two = await open(ctx, '/one-2/'), root = await open(ctx, '/');
  await page.evaluate(() => caches.open('чужая копия'));
  const others = ['app:/:' + V(1), 'app:/one-2/:' + V(1), 'чужая копия'];
  put('/one/', 6);
  await check(page); await till(page, 'found', V(6)); await vis(page, 'hidden');
  ok(await till(page, 'build', V(6)), 'первое обновилось');
  ok(eq(await caches_(page), [...others, 'app:/one/:' + V(5), 'app:/one/:' + V(6)].sort()), 'чужие копии целы');
  put('/', 2);
  await check(root); await till(root, 'found', V(2)); await vis(root, 'hidden'); await till(root, 'build', V(2));
  ok(eq(await caches_(page), ['app:/:' + V(1), 'app:/:' + V(2), 'app:/one-2/:' + V(1), 'app:/one/:' + V(5), 'app:/one/:' + V(6), 'чужая копия'].sort()), 'приложение в корне тоже чужого не трогает');
  ok(await same(two) && await build(two) === V(1), 'второе не заметило');

  console.log('Копию на устройстве стёрли:');
  put('/fix/', 1, ['img/a.txt']); site.set('/fix/img/a.txt', 'картинка');
  let fix = await open(ctx, '/fix/');
  const FIX = 'app:/fix/:' + V(1);
  const DATA = TEXTS.map((f) => '/fix/' + f), HAVE = [...FILES.map((f) => '/fix/' + (f === './' ? '' : f)), ...DATA], ALL = [...HAVE, '/fix/img/a.txt'].sort(); HAVE.sort();
  const inCopy = (p) => p.evaluate(async (n) => (await (await caches.open(n)).keys()).filter((r) => !r.url.endsWith('?done')).map((r) => new URL(r.url).pathname).sort(), FIX);
  const filled = async (p) => { for (let i = 0; i < 30; i++) { if (eq(await inCopy(p), ALL)) return true; await p.waitForTimeout(200); } return false; };
  const reopen = async (p) => { await p.close(); return open(ctx, '/fix/'); };
  const foreign = (await caches_(fix)).filter((k) => k !== FIX);
  const offline = async (on) => { down = on; await ctx.setOffline(on); };

  await fix.evaluate((n) => caches.delete(n), FIX);
  slow = 1500;
  fix = await reopen(fix);
  ok(await build(fix) === V(1) && eq(await inCopy(fix), []), 'открыли с интернетом — приложение на экране раньше, чем докачалась копия');
  ok(await filled(fix) && await same(fix), 'копия докачалась сама, без перезагрузки');
  slow = 0;
  ok(eq((await caches_(fix)).filter((k) => k !== FIX), foreign), 'чужие копии целы');
  await fix.close(); await offline(true);
  fix = await ctx.newPage();
  ok(await fix.goto(origin + '/fix/').then(() => true, () => false) && await build(fix) === V(1), 'и без интернета приложение открывается');
  ok(await fix.evaluate(() => fetch('img/a.txt').then((r) => r.text(), () => '')) === 'картинка', 'файлы — тоже с устройства');

  await fix.evaluate(async (n) => (await caches.open(n)).delete('img/a.txt'), FIX);
  await fix.close(); fix = await ctx.newPage();
  ok(await fix.goto(origin + '/fix/').then(() => true, () => false) && await build(fix) === V(1), 'пропал один файл, связи нет — приложение всё равно открывается');
  await offline(false);
  fix = await reopen(fix);
  ok(await filled(fix), 'связь появилась — файл вернулся');

  await fix.evaluate(async (n) => (await caches.open(n)).delete('img/a.txt'), FIX);
  putPage('/fix/', 2); site.set('/fix/img/a.txt', 'картинка новой версии'); // страница на сайте уже другая, sw.js — ещё прежний
  fix = await reopen(fix); await fix.waitForTimeout(1000);
  ok(await build(fix) === V(1) && eq(await inCopy(fix), HAVE), 'на сайте другая версия — её файлы в копию не попадают');
  put('/fix/', 2, ['img/a.txt']);
  await check(fix); await till(fix, 'found', V(2)); await vis(fix, 'hidden');
  ok(await till(fix, 'build', V(2)) && eq((await caches_(fix)).filter((k) => k.startsWith('app:/fix/')), [FIX, 'app:/fix/:' + V(2)]), 'выкладка закончилась — обновилось как обычно');
  await fix.close();

  // ---------- тексты книг: в имени — хэш ----------
  console.log('Тексты книг:');
  const crypto = require('crypto');
  put('/txt/', 1); asked.length = 0;
  let txt = await open(ctx, '/txt/');
  const T1 = 'app:/txt/:' + V(1), T2 = 'app:/txt/:' + V(2), names = TEXTS.map((f) => f.split('/').pop());
  const books = (p, k) => p.evaluate(async (n) => (await (await caches.open(n)).keys()).map((r) => r.url).filter((u) => u.includes('/books-data/')).map((u) => u.split('/').pop()).sort(), k);
  const chapter = (p, f) => p.evaluate((u) => fetch(u).then((r) => (r.ok ? r.text() : 'нет'), () => 'нет'), f);
  ok(eq(await books(txt, T1), [...names].sort()), `первый запуск — на устройстве тексты всех книг (${names.length})`);
  // в новой версии изменилась одна книга
  const old = TEXTS[TEXTS.length - 1], body = site.get('/txt/' + old).toString() + ' ', now = old.replace(/[0-9a-f]{12}(?=\.json$)/, crypto.createHash('sha256').update(body).digest('hex').slice(0, 12)), next = [...TEXTS.slice(0, -1), now];
  putPage('/txt/', 2); putSw('/txt/', 2, [], next); site.delete('/txt/' + old); site.set('/txt/' + now, body.slice(0, 5000)); asked.length = 0; // файл выложен не целиком
  await check(txt); await txt.waitForTimeout(1200);
  ok(eq([await found(txt), (await caches_(txt)).filter((k) => k.startsWith('app:/txt/'))], ['', [T1]]), 'содержимое не совпало с хэшем — новая версия не принята, работает прежняя');
  site.set('/txt/' + now, body); asked.length = 0;
  await check(txt); ok(await till(txt, 'found', V(2)), 'файл на месте — новая версия принята');
  ok(asked.length > 0 && asked.every((f) => now.endsWith(f)), `скачана только изменённая книга, остальные взяты с устройства (${[...new Set(asked)].join(', ')})`);
  ok(eq(await books(txt, T2), next.map((f) => f.split('/').pop()).sort()), 'в новой копии — все книги');
  ok(await build(txt) === V(1) && (await chapter(txt, old)).length > 5000, 'открыта ещё прежняя версия, на сайте её файла нет — свой текст она берёт из прежней копии');
  await vis(txt, 'hidden'); await till(txt, 'build', V(2)); ok((await chapter(txt, now)).length > 5000, 'обновилась — читает новый текст');
  // файл в копии испорчен: в следующую версию он не попадёт
  const bad = TEXTS[0]; await txt.evaluate(async ([k, u]) => { for (const n of await caches.keys()) if (n.startsWith('app:/txt/')) await (await caches.open(n)).put(new URL(u, location.href).href, new Response('{')); }, [T2, bad]);
  putPage('/txt/', 3); putSw('/txt/', 3, [], next); await check(txt); await till(txt, 'found', V(3)); await vis(txt, 'hidden'); await till(txt, 'build', V(3));
  ok(await chapter(txt, bad) === site.get('/txt/' + bad).toString(), 'испорченный файл с устройства не взят — скачан заново');
  ok(eq((await caches_(txt)).filter((k) => k.startsWith('app:/txt/')), [T2, 'app:/txt/:' + V(3)]), 'копий на устройстве не больше двух');
  // один текст стёрли — вернётся сам, даже если на сайте уже другая страница
  await txt.evaluate(async (u) => { for (const n of await caches.keys()) if (n.startsWith('app:/txt/')) await (await caches.open(n)).delete(new URL(u, location.href).href); }, bad);
  putPage('/txt/', 4); await txt.close(); txt = await open(ctx, '/txt/'); await txt.waitForTimeout(900);
  ok((await books(txt, 'app:/txt/:' + V(3))).length === names.length, 'стёртый текст докачался сам'); await txt.close();
  // без интернета — чтение; appScreen и appBusy здесь настоящие
  const real = await browser.newContext({ viewport: { width: 393, height: 852 } }); await real.addInitScript(() => { window.__NOSPLASH = window.__NOECHO = true; });
  put('/real/', 1); let rp = await open(real, '/real/'); down = true; await real.setOffline(true); await rp.close(); rp = await real.newPage(); await rp.goto(origin + '/real/');
  const opened = []; for (const f of names) { const id = f.split('.')[0]; await rp.locator(`[data-a][data-book="${id}"]`).first().click(); if (await rp.evaluate(() => window.__app.UI.view) === 'book') await rp.locator('[data-a="cont"]').click(); if (await rp.waitForSelector('.th', { timeout: 4000 }).then(() => true, () => false)) opened.push(id); while (await rp.evaluate(() => window.__app.UI.view) !== 'home') await rp.locator('[data-a="back"]').first().click(); }
  ok(opened.length === names.length, `без интернета открываются все книги (${opened.length} из ${names.length})`);
  // с версии 3 (тексты внутри страницы) и с версии 6 (прежняя полка) — на новую: экран и место прежние
  down = false; await real.setOffline(false); await real.close();
  for (const [ver, at] of [[3, '453aca1'], [6, '2c03428']]) {
  const old = git('show', at + ':index.html'), oldSw = git('show', at + ':sw.js'), dir = `/v${ver}/`;
  if (!old || !oldSw) console.log(`  – версии ${ver} нет в истории git: переход с неё не проверен`);
  else {
    const c3 = await browser.newContext({ viewport: { width: 393, height: 852 } }); await c3.addInitScript(() => { window.__NOSPLASH = window.__NOECHO = true; });
    put(dir, 1); for (const f of (git('ls-tree', '--name-only', at, 'books-data/') || '').split('\n').filter(Boolean)) if (!site.has(dir + f)) site.set(dir + f, git('show', at + ':' + f)); site.set(dir, old.replace(RX_META, (_, a) => a + V(1))); site.set(dir + 'sw.js', oldSw.replace(RX_BUILD, (_, a) => a + V(1)));
    const p = await open(c3, dir); await p.locator('[data-a="book"][data-book="oblomov"]').click(); await p.locator('[data-a="ver"][data-ver="full"]').click(); await p.locator('[data-a="ch"]').nth(1).click();
    while (await p.locator('.feed .opt:not([disabled]), [data-a="more"]:not([disabled])').count()) await p.locator('.feed .opt:not([disabled]), [data-a="more"]:not([disabled])').first().click();
    await p.evaluate(() => { const e = document.querySelectorAll('.th')[12]; window.scrollTo(0, e.getBoundingClientRect().top + scrollY - 40); }); await p.waitForTimeout(500);
    const all = () => p.evaluate(() => JSON.stringify([window.__app.UI.ch, window.__app.UI.view, Object.entries(localStorage).filter(([k]) => /:b:/.test(k) && !/:pos$/.test(k)).sort()])), was = await all(), y = await p.evaluate(() => scrollY);
    put(dir, 2); await check(p); await till(p, 'found', V(2)); await vis(p, 'hidden'); const on = await till(p, 'build', V(2)); await p.waitForSelector('.th', { timeout: 4000 }).catch(() => {}); await p.waitForTimeout(200);
    ok(on && await all() === was && Math.abs(await p.evaluate(() => scrollY) - y) < 3, `с версии ${ver} — на новую: та же глава, то же место, прогресс до знака`);
    while (await p.evaluate(() => window.__app.UI.view) !== 'home') await p.locator('[data-a="back"]').first().click();
    ok(await p.locator('.book[data-book="oblomov"]').count() === 1 && await p.locator('.book').count() === 1, 'эта книга — на полке в «Читаете»'); await c3.close();
  }
  }

  console.log('Без интернета:');
  put('/one-2/', 2, ['img/проба 1.txt']); site.set('/one-2/img/проба 1.txt', 'картинка');
  await check(two); await till(two, 'found', V(2));
  for (const p of [page, two, root]) await p.close();
  down = true; await ctx.setOffline(true);
  const errs = [];
  for (const [addr, n] of [['/one/', 6], ['/one/index.html', 6], ['/one-2/?class=7', 2], ['/', 2]]) {
    const p = await ctx.newPage();
    p.on('pageerror', (e) => errs.push(String(e)));
    p.on('requestfailed', (r) => { if (r.url().startsWith(origin) && !/\/sw\.js$/.test(r.url())) errs.push(r.url()); });
    const opened = await p.goto(origin + addr).then(() => true, () => false);
    ok(opened && await till(p, 'build', V(n)), `${addr} открывается`);
    if (addr.startsWith('/one-2/') && opened) ok(await p.evaluate(() => fetch('img/проба 1.txt').then((r) => r.text(), () => '')) === 'картинка', 'файл из папки — тоже с устройства');
    if (opened) await check(p);
    await p.close();
  }
  ok(errs.length === 0, 'без ошибок ' + errs.join('; '));
  down = false; await ctx.setOffline(false);
  await ctx.close();

  await browser.close();
  server.close();
  console.log(fails ? `\nНе прошло: ${fails}` : '\nВсё прошло. Скриншоты — в .work/');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
