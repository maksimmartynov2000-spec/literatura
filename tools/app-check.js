// Проверка самого приложения: все экраны на iPhone, iPad и компьютере в обеих темах; книга от начала до конца;
// вопросы после глав, ошибка → глава, общий тест, место чтения, заставка, окна; тексты книг: медленная связь, нет связи, пропавший файл.
// Запуск: node tools/app-check.js        — всё; only=view | read | test | misc | add | vers | versview | texts | step | shelf | parts — часть (части можно запускать одновременно)
// Снимки — в .work/app/
const { chromium } = require('playwright');
const { spawnSync } = require('child_process');
const http = require('http');
const fs = require('fs');
const path = require('path');
const ROOT = path.resolve(__dirname, '..'), OUT = path.join(ROOT, '.work', 'app');
const only = ((process.argv.find((a) => a.startsWith('only=')) || '').slice(5) || 'view,read,test,misc,add,vers,versview,texts,step,shelf,parts').split(',');
const ONEB = (process.argv.find((a) => a.startsWith('book=')) || '').slice(5); // для vers: только эта книга
let fails = 0;
const ok = (c, what) => { console.log((c ? '  ✓ ' : '  ✗ ') + what); if (!c) fails++; };
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);

const TWO = path.join(ROOT, '.work', 'two');
const server = http.createServer((q, r) => {
  if (q.url.startsWith('/two/')) { const f = path.join(TWO, q.url.split('?')[0].slice(5) || 'index.html'), t = fs.existsSync(f); r.writeHead(t ? 200 : 404, { 'Content-Type': f.endsWith('.json') ? 'application/json' : 'text/html; charset=utf-8' }); r.end(t ? fs.readFileSync(f) : ''); return; }
  const f = path.join(ROOT, q.url.split('?')[0].replace(/^\/lit\//, '').replace(/^$/, 'index.html'));
  if (!q.url.startsWith('/lit/') || !fs.existsSync(f)) { r.writeHead(404); r.end(); return; }
  r.writeHead(200, { 'Content-Type': f.endsWith('.png') ? 'image/png' : f.endsWith('.js') ? 'text/javascript' : f.endsWith('.json') ? 'application/json' : f.endsWith('manifest') ? 'application/manifest+json' : 'text/html; charset=utf-8' });
  r.end(fs.readFileSync(f));
});

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const url = `http://127.0.0.1:${server.address().port}/lit/`, browser = await chromium.launch(), errs = [];
  const open = async (o = {}) => {
    const ctx = await browser.newContext({ viewport: { width: o.w || 393, height: o.h || 852 }, colorScheme: o.scheme || 'light', hasTouch: true, serviceWorkers: 'block', reducedMotion: o.motion ? 'no-preference' : 'reduce' });
    await ctx.addInitScript((s) => { window.__NOSPLASH = !s; window.__NOECHO = true; }, !!o.splash);
    const p = await ctx.newPage(); p.setDefaultTimeout(10000);
    p.on('pageerror', (e) => errs.push(e.message));
    p.on('request', (r) => { if (!r.url().startsWith(url.replace('/lit/', '/'))) errs.push('запрос в сеть без кода: ' + r.url()); });
    if (o.before) await o.before(p, ctx);
    await p.goto((o.two ? url.replace('/lit/', '/two/') : url) + (o.q || ''));
    // остальным проверкам текст книг нужен сразу; как он загружается — часть texts (raw)
    p.texts = () => p.evaluate(async () => { const T = window.__app.TEXT; await Promise.all(window.__app.BOOKS.map((b) => T.need(b.id))); });
    if (!o.raw) { await p.texts(); const re = p.reload.bind(p); p.reload = async () => { await re(); await p.texts(); }; }
    // «Продолжить» на полке есть только у начатых книг: у остальных — через страницу книги
    p.act = async (a, more = '') => {
      if (a === 'cont' && !await p.locator(`[data-a="cont"]${more}`).count()) { await p.locator(`[data-a="book"]${more}`).first().click(); more = ''; }
      await p.locator(`[data-a="${a}"]${more}`).first().click();
    };
    p.text = (s) => p.evaluate((q) => { const e = document.querySelector(q); return e && e.textContent.replace(/\s+/g, ' ').trim(); }, s);
    // нажимать «Дальше», пока не появится вопрос или не кончится глава; по одному нажатию — часть step
    p.more = () => p.evaluate(() => { for (let k = 0; k < 999; k++) { const b = document.querySelector('[data-a="more"]:not([disabled])'); if (!b) return; b.click(); } });
    p.pick = async (n) => { if ((await p.ui()).view === 'read') await p.more(); await p.locator(`#app .opt:not([disabled])[data-o="${n}"]`).first().click(); };
    p.ui = () => p.evaluate(() => JSON.parse(JSON.stringify(window.__app.UI)));
    p.done = () => ctx.close();
    return p;
  };
  // весь текст виден, вбок не едет, кнопки не мельче 44, вердикт на экране
  const look = (p) => p.evaluate(() => {
    const bad = [], W = document.documentElement;
    if (W.scrollWidth > innerWidth) bad.push('прокрутка вбок ' + W.scrollWidth);
    for (const e of document.querySelectorAll('body *')) {
      if (!e.offsetParent || !e.childNodes.length) continue;
      if (parseFloat(getComputedStyle(e).fontSize) < 15) bad.push('мелко: ' + e.className);
      if (e.matches('button, input')) { const r = e.getBoundingClientRect(); if (r.height < 43.5 || r.width < 43.5) bad.push(`кнопка ${Math.round(r.width)}×${Math.round(r.height)}: ${e.textContent.trim().slice(0, 20)}`); }
      if (e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== 'inline' && !e.closest('.bar-t') && !e.querySelector(':scope > .mark')) bad.push('не помещается: ' + e.className + ' ' + e.textContent.trim().slice(0, 25));
    }
    return [...new Set(bad)];
  });

  if (only.includes('view')) {
    console.log('Вид всех экранов:');
    const sizes = [['iphone15', 393, 852], ['iphone-se', 320, 568], ['iphone-land', 852, 393], ['ipadmini', 744, 1133], ['ipadpro11-land', 1194, 834], ['computer', 1440, 900]];
    await Promise.all(sizes.map(async ([name, w, h]) => {
      for (const scheme of ['light', 'dark']) {
        const p = await open({ w, h, scheme }), bad = [];
        const see = async (s) => { for (const x of await look(p)) bad.push(s + ' — ' + x); await p.screenshot({ path: path.join(OUT, `${name}-${scheme}-${s}.png`) }); };
        await see('01-polka'); await p.act('book'); await see('02-glavy'); await p.act('ch', '[data-ch="c1"]'); await see('03-chtenie');
        await p.pick(0); await see('04-proverka'); await p.more(); await see('05-konec-glavy');
        await p.act('cq'); await p.pick(3); await see('06-vopros-glavy'); await p.act('peek'); await see('07-perechitat'); await p.act('back');
        for (let i = 0; i < 3; i++) { await p.act('cq-next'); await p.pick(0); } await p.act('cq-next'); await see('08-itog-glavy');
        await p.act('back'); await p.act('back'); await p.act('tab', '[data-tab="test"]'); await see('09-test'); await p.act('test-all');
        await p.pick(2); await see('10-vopros');
        await p.evaluate(() => { const Z = window.__app.BOOK.nekrasov.quiz; while (!Z.st.done) { Z.answer(Z.cur % 5 ? 0 : 1); Z.next(); } }); await p.act('back'); await p.act('test-res'); await see('11-itog');
        await p.act('settings'); await see('12-nastroyki'); await p.act('close'); await p.act('test-all'); await see('13-zanovo');
        ok(!bad.length, `${name} ${scheme}: 13 экранов` + (bad.length ? ' — ' + bad.join('; ') : ''));
        await p.done();
      }
    }));
  }

  if (only.includes('read')) {
    console.log('Вся книга подряд:');
    const p = await open(), B = await p.evaluate(() => window.__app.BOOKS[0]);
    await p.act('cont');
    let theses = 0, self = 0, chq = 0; const wrong = [], bad = [];
    for (const [ci, c] of B.chapters.entries()) {
      await p.more();
      if ((await p.text('.ch-head h1')) !== c.title.replace(/\s+/g, ' ')) bad.push('не та глава: ' + c.title);
      for (;;) {
        const q = p.locator('.feed .q .opt:not([disabled])');
        if (await q.count()) {
          if (await p.locator('[data-a="more"]:not([disabled]), .chend').count()) bad.push(c.id + ': вопрос пропустили');
          const id = await p.locator('.feed .q').last().getAttribute('data-self'), x = c.items.find((i) => i.id === id);
          await p.pick(x.good); self++;
          if (await p.locator(`#q-${id} .verdict.good`).count() !== 1) bad.push(id + ': верный ответ не засчитан');
        }
        if (!(await p.locator('[data-a="more"]').count())) break;
        await p.more();
      }
      theses += await p.locator('.feed .th').count();
      const qs = B.test.map((t, k) => [t, k]).filter(([t]) => t.ch === c.id);
      if (qs.length) {
        await p.act('cq');
        for (const [t, k] of qs) {
          if ((await p.text('.q-t')) !== t.text.replace(/\s+/g, ' ')) bad.push('не тот вопрос: ' + t.text);
          await p.pick(k % 7 ? 0 : 2); if (k % 7 === 0) wrong.push(k); chq++;
          await p.act('cq-next');
        }
        const w = qs.filter(([, k]) => k % 7 === 0).length;
        if ((await p.text('.score')) !== `${qs.length - w} из ${qs.length}`) bad.push(c.id + ': счёт ' + await p.text('.score'));
      } else if (await p.locator('[data-a="cq"]').count()) bad.push(c.id + ': вопросов нет, а кнопка есть');
      if (ci < B.chapters.length - 1) await p.act('ch');
    }
    ok(!bad.length, 'главы, кнопки, счёт' + (bad.length ? ' — ' + bad.slice(0, 5).join('; ') : ''));
    ok(theses === 129 && self === 27 && chq === 100, `показаны все тезисы (${theses}), «Проверь себя» (${self}) и вопросы после глав (${chq})`);
    await p.act('tab'); await p.act('back');
    ok(/прочитано$/.test(await p.text('.bk[data-book="nekrasov"]')) && !(await p.locator('.book').count()), 'на полке — строкой с пометкой «прочитано», общий тест не тронут');
    await p.act('book'); await p.act('ch', '[data-ch="c0"]'); await p.locator('[data-a="cq"][data-list="bad"]').click();
    const n0 = wrong.filter((k) => B.test[k].ch === 'c0').length;
    ok((await p.text('.bar-t span')) === `вопрос 1 из ${n0}`, 'повторить ошибки главы — только ошибки');
    for (let i = 0; i < n0; i++) { await p.pick(0); await p.act('cq-next'); }
    await p.act('back');
    ok(/Верно 16 из 16/.test(await p.text('.chend')), 'исправили — ошибок в главе нет');
    await p.done();
  }

  if (only.includes('test')) {
    console.log('Общий тест:');
    const p = await open(), B = await p.evaluate(() => window.__app.BOOKS[0]);
    await p.act('book'); await p.act('tab', '[data-tab="test"]'); await p.act('test-all');
    const bad = [], wrong = [];
    for (let k = 0; k < 100; k++) {
      if ((await p.text('.q-t')) !== B.test[k].text.replace(/\s+/g, ' ')) bad.push('не тот вопрос ' + (k + 1));
      const miss = k % 4 === 1; await p.pick(miss ? 1 : 0); if (miss) wrong.push(k);
      if (miss) {
        await p.act('peek'); const t = B.test[k], mark = await p.evaluate(() => { const e = document.querySelector('.mark'); return e && [e.id, e.getBoundingClientRect().top >= 0 && e.getBoundingClientRect().top < innerHeight]; });
        if (!eq(mark, t.th ? ['t' + t.th, true] : null)) bad.push(`вопрос ${k + 1}: ссылка ведёт не туда ${mark}`);
        if ((await p.text('.ch-head h1')) !== B.chapters.find((c) => c.id === t.ch).title.replace(/\s+/g, ' ')) bad.push(`вопрос ${k + 1}: не та глава`);
        await p.act('back'); if ((await p.text('.bar-t span')) !== `вопрос ${k + 1} из 100`) bad.push('не вернулись к вопросу ' + (k + 1));
      }
      if (k === 40) { await p.reload(); if ((await p.text('.bar-t span')) !== 'вопрос 41 из 100') bad.push('после перезапуска не тот вопрос'); }
      await p.act('test-next');
    }
    ok(!bad.length, '100 вопросов по порядку, из каждой ошибки — к нужной главе и тезису, назад — к тому же вопросу' + (bad.length ? ' — ' + bad.slice(0, 5).join('; ') : ''));
    ok((await p.text('.score')) === `${100 - wrong.length} из 100` && await p.locator('.err').count() === wrong.length, 'итог и список ошибок');
    ok(await p.evaluate(() => window.__app.BOOK.nekrasov.read.count()) === 0, 'переходы к главам не отметили их прочитанными');
    await p.act('test-err');
    ok((await p.text('.bar-t span')) === `вопрос 1 из ${wrong.length}`, 'повторить ошибки — только ошибки');
    await p.pick(0); await p.act('back'); await p.act('test-all');
    ok(await p.locator('#sheet').isVisible(), 'начать заново — сначала переспросили');
    await p.act('close'); ok((await p.ui()).view === 'book', 'отмена ничего не стёрла');
    await p.done();
  }

  if (only.includes('misc')) {
    console.log('Место чтения, окна, заставка:');
    let p = await open();
    await p.act('book'); await p.act('ch', '[data-ch="c4"]'); await p.pick(1); await p.more(); await p.pick(1); await p.more();
    const top = () => p.evaluate(() => { const b = document.querySelector('.bar').getBoundingClientRect().bottom; return [...document.querySelectorAll('.th')].find((e) => e.getBoundingClientRect().bottom > b).id; });
    await p.evaluate(() => { const e = document.getElementById('t46'); window.scrollTo(0, e.getBoundingClientRect().top + scrollY - document.querySelector('.bar').offsetHeight + 20); });
    await p.waitForTimeout(500);
    const at = await top(); await p.reload(); await p.waitForTimeout(200);
    ok(at === 't46' && await top() === at, 'закрыли и открыли — тот же тезис');
    await p.setViewportSize({ width: 852, height: 393 }); await p.waitForTimeout(700); ok(await top() === at, 'повернули — тот же тезис');
    await p.setViewportSize({ width: 393, height: 852 }); await p.waitForTimeout(700);
    await p.act('settings'); await p.locator('[data-fs="2"]').click(); await p.waitForTimeout(400); await p.act('close');
    ok(await top() === at, 'крупнее текст — тот же тезис');
    await p.act('back'); await p.act('ch', '[data-ch="c4"]'); ok(await top() === at, 'вышли к главам и вернулись — тот же тезис');
    await p.act('settings');
    ok(await p.evaluate(() => document.getElementById('app').inert && window.appBusy()), 'открыто окно — страница под ним недоступна, обновление ждёт');
    await p.keyboard.press('Escape'); ok(!(await p.locator('#sheet').isVisible()), 'Esc закрывает окно');
    await p.act('back'); await p.act('reset'); await p.act('reset-yes');
    ok(await p.evaluate(() => { const x = window.__app.BOOK.nekrasov; return x.read.count() === 0 && !x.read.started(); }), 'начать чтение заново — всё с начала');
    const scr = await p.evaluate(() => { window.__app.UI.view = 'read'; window.__app.UI.ch = 'нет такой'; return window.appScreen.restore({ view: 'read', book: 'nekrasov', ch: 'c99' }) === false && window.appScreen.restore({ view: 'что-то новое' }) === false; });
    ok(scr, 'незнакомый экран из другой версии — пропускаем');
    await p.done();

    // после обновления: каждый экран возвращается сам
    p = await open(); await p.act('cont'); await p.pick(0);
    const upd = async (what) => {
      const s = await p.evaluate(() => window.appScreen.save());
      await p.evaluate(() => { window.__app.UI.view = 'home'; window.__app.UI.book = null; });
      await p.evaluate((x) => window.appScreen.restore(x), s);
      const now = await p.evaluate(() => window.appScreen.save()); delete s.at; delete now.at;
      ok(eq(s, now), 'обновление вернёт экран: ' + what);
    };
    await upd('чтение'); await p.act('back'); await p.act('ch', '[data-ch="c1"]'); await p.pick(1); await p.more(); await p.act('cq'); await p.pick(1);
    await upd('вопрос после главы'); await p.act('peek'); await upd('перечитать'); await p.act('back'); await p.act('back'); await p.act('back');
    await p.act('tab', '[data-tab="test"]'); await upd('раздел «Тест»'); await p.act('test-all'); await upd('вопрос теста');
    await p.done();

    // двойное касание «Дальше» не отвечает на следующий вопрос
    p = await open(); await p.evaluate(() => { window.__NOECHO = false; });
    await p.act('book'); await p.waitForTimeout(400); await p.act('tab', '[data-tab="test"]'); await p.waitForTimeout(400); await p.act('test-all'); await p.waitForTimeout(400);
    const bx = await p.locator('.opt[data-o="0"]').boundingBox(); await p.mouse.dblclick(bx.x + 40, bx.y + 20);
    ok(await p.evaluate(() => window.__app.BOOK.nekrasov.quiz.count(window.__app.BOOK.nekrasov.quiz.st)) === 1, 'двойное касание — один ответ');
    await p.done();

    await Promise.all([[393, 852], [320, 568], [852, 393], [1194, 834]].map(async ([w, h]) => {
      const res = await Promise.all([1, 2, 3, 4, 5, 6].map(async (n) => {
        const s = await open({ w, h, splash: 1, q: '?scene=' + n }); await s.waitForTimeout(200);
        const r = await s.evaluate(() => { const c = document.querySelector('.sp-page').getBoundingClientRect(), v = document.querySelector('.sp-src').getBoundingClientRect(), a = document.querySelector('.sp-art').getBoundingClientRect(); return c.top >= 0 && c.bottom <= innerHeight && c.right <= innerWidth && v.bottom <= c.bottom && a.bottom <= c.bottom && a.height > 40 && window.appBusy(); });
        await s.screenshot({ path: path.join(OUT, `splash-${w}-${n}.png`) }); await s.done(); return r;
      }));
      ok(res.every(Boolean), `заставка ${w}×${h}: 6 сцен помещаются` + (res.every(Boolean) ? '' : ' ' + res));
    }));
    p = await open({ splash: 1 }); await p.locator('#splash').click(); ok(await p.locator('#splash').count() === 1, 'касание раньше 5 с заставку не закрывает');
    await p.waitForTimeout(5200); ok(await p.locator('#splash.ready').count() === 1, 'с 5-й секунды — «Коснитесь, чтобы начать»');
    await p.locator('#splash').click(); ok(await p.locator('#splash').count() === 0 && !(await p.evaluate(() => window.appBusy())), 'коснулись — открылась полка');
    await p.goto(url + '?app-v=1'); ok(await p.locator('#splash').count() === 0, 'после обновления заставки нет');
    await p.done();
  }
  // ---------- книга в нескольких пересказах ----------
  if (only.includes('versview')) {
    console.log('Пересказы, вид всех экранов:');
    const sizes = [['iphone15', 393, 852], ['iphone-se', 320, 568], ['iphone-land', 852, 393], ['ipadmini', 744, 1133], ['ipadpro11-land', 1194, 834], ['computer', 1440, 900]];
    await Promise.all(sizes.map(async ([name, w, h]) => {
      for (const scheme of ['light', 'dark']) {
        const p = await open({ w, h, scheme }), bad = [];
        const see = async (s) => { for (const x of await look(p)) bad.push(s + ' — ' + x); await p.screenshot({ path: path.join(OUT, `v-${name}-${scheme}-${s}.png`) }); };
        const line = async (s) => { const y = await p.evaluate(() => [...document.querySelectorAll('.vers button')].map((e) => { const r = e.getBoundingClientRect(), g = document.createRange(); g.selectNodeContents(e); const t = g.getBoundingClientRect(); return [Math.round(r.top), t.left >= r.left && t.right <= r.right && t.height < 30, r.right <= innerWidth]; })); if (y.length !== 3 || y.some((z) => z[0] !== y[0][0] || !z[1] || !z[2])) bad.push(s + ' — переключатель не в одну строку: ' + JSON.stringify(y)); };
        await p.evaluate(() => { document.documentElement.dataset.size = ''; }); await p.act('book', '[data-book="chto-delat"]'); await line('обычный текст'); await see('01-kratko'); await p.act('ver', '[data-ver="mid"]'); await see('02-sredne');
        const years = async (s) => { if (await p.evaluate(() => { const l = [...document.querySelectorAll('.nb')]; return !l.length || l.some((e) => e.getClientRects().length !== 1); })) bad.push(s + ' — годы в «О книге» разорваны'); }; await years('обычный текст'); await p.act('settings'); await p.locator('[data-fs="2"]').click(); await p.act('close'); await line('крупный текст'); await years('крупный текст'); await see('03-krupno'); await p.act('settings'); await p.locator('[data-fs="1"]').click(); await p.act('close');
        await p.act('ch', '[data-ch="P2"]'); await p.more(); await see('04-ugadayka'); await p.pick(1); await see('05-ne-ugadali'); await p.more();
        await p.act('ch', '[data-ch="P3"]'); await p.act('ch', '[data-ch="G1"]'); await see('06-chtenie'); for (let k = 0; k < 3; k++) { await p.pick(k === 1 ? 2 : 0); await p.more(); }
        await p.locator('.disc').scrollIntoViewIfNeeded(); await see('07-k-uroku'); await p.act('back'); await p.locator('.self').scrollIntoViewIfNeeded(); await see('08-voprosy-chteniya'); await p.act('fix'); await p.pick(1); await p.act('cq-next'); await see('09-itog-povtoreniya'); await p.act('back');
        await p.act('tab', '[data-tab="test"]'); await see('10-test'); await p.act('test-all'); await p.pick(2); await see('11-vopros'); await p.act('peek'); await see('12-perechitat'); await p.act('back');
        await p.evaluate(() => { const Z = window.__app.BOOK['chto-delat'].quiz; while (!Z.st.done) { Z.answer(Z.cur % 5 ? 0 : 1); Z.next(); } }); await p.act('back'); await p.act('test-res'); await see('13-itog'); await p.act('back'); await p.act('tab', '[data-tab="read"]'); await p.act('reset'); await see('14-zanovo'); await p.act('close'); await p.act('back'); await see('15-polka');
        ok(!bad.length, `${name} ${scheme}: 15 экранов, переключатель в одну строку` + (bad.length ? ' — ' + bad.slice(0, 6).join('; ') : '')); await p.done();
      }
    }));
  }

  if (only.includes('vers')) {
    // каждая книга с пересказами; сколько в ней чего — считаем по текстам, у «Что делать?» числа закреплены
    const inText = (book, ver) => { const l = fs.readFileSync(path.join(ROOT, 'books', book, `read-${ver}.txt`), 'utf8').split('\n').map((x) => x.trim()).filter((x) => x && !x.startsWith('//')); return [l.filter((x) => !/^([#?=]|[+-] )/.test(x)).length, l.filter((x) => /^\? /.test(x)).length, l.filter((x) => x.startsWith('?>')).length]; };
    const VB = fs.readdirSync(path.join(ROOT, 'books')).filter((d) => fs.existsSync(path.join(ROOT, 'books', d, 'read-short.txt')) && (!ONEB || d === ONEB));
    for (const BK of VB) {
    const VS = ['short', 'mid', 'full'].filter((v) => fs.existsSync(path.join(ROOT, 'books', BK, `read-${v}.txt`)));
    console.log(`Пересказы от начала до конца: ${BK} (${VS.length})`);
    await Promise.all(VS.map(async (ver) => {
      const p = await open(), V = await p.evaluate(([k, v]) => window.__app.BOOK[k].vers[v].b, [BK, ver]), norm = (s) => s.replace(/[{}«»„“]/g, '').replace(/\s+/g, ' ').trim();
      const T = await p.evaluate((k) => window.__app.BOOKS.find((b) => b.id === k).discuss, BK), bad = [], cnt = { t: 0, u: 0, g: 0, d: 0 }, miss = [], places = {};
      await p.act('book', `[data-book="${BK}"]`); await p.act('ver', `[data-ver="${ver}"]`); await p.act('ch', `[data-ch="${V.chapters[0].id}"]`);
      for (const [ci, c] of V.chapters.entries()) {
        await p.more();
        if (norm(await p.text('.ch-head h1')) !== norm(c.title)) bad.push('не та глава ' + c.id);
        for (;;) {
          if (await p.locator('.feed .opt:not([disabled])').count()) {
            const id = await p.locator('.feed .q').last().getAttribute('data-self'), x = c.items.find((i) => i.id === id), right = (cnt.u + cnt.g) % 3 !== 1;
            if (await p.locator('[data-a="more"]:not([disabled]), .chend').count()) bad.push(id + ': вопрос пропускает дальше без ответа');
            const seen = await p.locator('.feed .q').last().locator('.opt').evaluateAll((l) => l.map((e) => [+e.dataset.o, e.textContent.replace(/\s+/g, ' ').trim()]));
            if (!eq(seen.map((s) => s[0]).sort(), [0, 1, 2, 3]) || seen.some(([o, s]) => norm(s) !== norm(x.opts[o]))) bad.push(id + ': варианты не те');
            const at = seen.findIndex((s) => s[0] === 0); places[at] = (places[at] || 0) + 1;
            const note = await p.locator(`#q-${id} .q-note`).count(); if (note !== (x.guess ? 1 : 0)) bad.push(id + ': пометка угадайки');
            await p.locator(`#q-${id} .opt[data-o="${right ? 0 : 2}"]`).click(); const v = await p.text(`#q-${id} .verdict`);
            if (v !== (x.guess ? (right ? 'Угадали!' : 'Не угадали — бывает') : right ? 'Верно' : 'Неверно')) bad.push(id + ': вердикт ' + v);
            if (norm(await p.text(`#q-${id} .why`)) !== norm(x.why)) bad.push(id + ': пояснение');
            if (x.guess) cnt.g++; else { cnt.u++; if (!right) miss.push(id); }
          }
          if (!(await p.locator('[data-a="more"]').count())) break;
          await p.more();
        }
        const got = await p.locator('.feed .th').evaluateAll((l) => l.map((e) => { const n = e.querySelector('.n'), s = e.textContent; return (n ? s.replace(n.textContent, '') : s); })), want = c.items.filter((i) => i.k === 't');
        if (got.length !== want.length || want.some((x, k) => !norm(got[k]).endsWith(norm(x.text)))) bad.push(c.id + ': тезисы не те'); cnt.t += got.length;
        const d = await p.locator('.disc li').allTextContents(); if (!eq(d.map(norm), (T[c.id] || []).map(norm))) bad.push(c.id + ': «К уроку»'); cnt.d += d.length;
        if (ci < V.chapters.length - 1) await p.act('ch');
      }
      const want = inText(BK, ver), D = Object.values(T).flat().length;
      if (BK === 'chto-delat' && (!eq(want, { short: [50, 8, 2], mid: [150, 25, 6], full: [500, 79, 24] }[ver]) || D !== 13)) bad.push('тексты «Что делать?» изменились: ' + want);
      ok(!bad.length && eq([cnt.t, cnt.u, cnt.g], want) && cnt.d === D && D >= V.chapters.length, `«${V.name}»: тезисов ${cnt.t}, вопросов ${cnt.u}, угадаек ${cnt.g}, «К уроку» ${cnt.d} — все показаны слово в слово` + (bad.length ? ' — ' + bad.slice(0, 5).join('; ') : ''));
      // порядок случайный: в короткой книге (12–15 вопросов) одно место может честно не выпасть, поэтому там — хотя бы три разных
      if (ver === 'full') ok(cnt.u >= 60 ? [0, 1, 2, 3].every((k) => places[k] >= cnt.u / 12) : [0, 1, 2, 3].filter((k) => places[k]).length >= 3, 'верный вариант стоит на разных местах: ' + JSON.stringify(places));
      await p.act('back'); ok(await p.locator('.list .done, .list [aria-label*="прочит"], .list .tick').count() === V.chapters.length || await p.evaluate((k) => window.__app.BOOK[k].read.count(), BK) === V.chapters.length, `все ${V.chapters.length} глав прочитаны`);
      ok((await p.text('.self')).includes(`Верно с первого раза: ${cnt.u - miss.length} из ${cnt.u}.`) && (miss.length === 0 || (await p.text('.self')).includes(`(${miss.length})`)), 'счёт по ходу чтения — без угадаек');
      if (miss.length) { await p.act('fix'); for (let k = 0; k < miss.length; k++) { await p.locator('.opt[data-o="0"]').click(); await p.act('cq-next'); } await p.act('back'); ok(/Все ошибки исправлены/.test(await p.text('.self')) && (await p.text('.self')).includes(`${cnt.u - miss.length} из ${cnt.u}`), 'повторили ошибки — исправлены, счёт «с первого раза» прежний'); }
      // тест: вопросы по порядку, из ошибки — к эпизоду перед вопросом
      await p.act('tab', '[data-tab="test"]'); await p.act('test-all'); let w = 0; const no = [];
      for (const [k, q] of V.test.entries()) {
        if ((await p.text('.q-t')) !== q.text.replace(/\s+/g, ' ')) no.push('не тот вопрос ' + (k + 1));
        const wrong = k % 3 === 1; await p.locator(`.opt[data-o="${wrong ? 3 : 0}"]`).click();
        if (wrong) {
          w++; await p.act('peek'); const m = await p.evaluate(() => { const l = [...document.querySelectorAll('.th.mark')], r = l[0] && l[0].getBoundingClientRect(); return l.length ? [+l[0].id.slice(1), +l[l.length - 1].id.slice(1), l.length, r.top >= 0 && r.top < innerHeight] : null; });
          const c = V.chapters.find((y) => y.id === q.ch), at = c.items.findIndex((y) => y.id === q.id), prev = c.items.slice(0, at).filter((y) => y.k === 't').pop();
          if (!m || m[0] !== q.th || m[1] !== prev.n || m[2] !== q.to - q.th + 1 || !m[3]) no.push(`вопрос ${k + 1}: не тот эпизод ${m}`); await p.act('back');
        }
        await p.act('test-next');
      }
      ok(!no.length && (await p.text('.score')) === `${V.test.length - w} из ${V.test.length}`, `тест: ${V.test.length} вопросов, из каждой ошибки — к эпизоду перед вопросом` + (no.length ? ' — ' + no.slice(0, 4).join('; ') : ''));
      ok(await p.evaluate(([k, v]) => window.__app.BOOK[k].all.every((x) => x.b.vid === v || (!x.read.started() && !x.quiz.st)) && window.__app.BOOKS.every((b) => { const x = window.__app.BOOK[b.id]; return b.id === k || (x.all || [x]).every((y) => !y.read.started() && !y.quiz.st); }), [BK, ver]), 'другие пересказы и другие книги не тронуты');
      await p.act('back'); await p.act('tab', '[data-tab="read"]'); await p.act('reset'); await p.act('reset-yes');
      ok(await p.evaluate((k) => { const x = window.__app.BOOK[k]; return !x.read.started() && x.quiz.fin(); }, BK), 'начать заново — чтение с начала, итог теста цел'); await p.done();
    }));
    }

    console.log('Пересказы: место, экраны, заставка:');
    let p = await open(); await p.act('book', '[data-book="chto-delat"]'); await p.act('ver', '[data-ver="mid"]'); await p.act('ch', '[data-ch="G2"]'); await p.pick(0); await p.more();
    const top = () => p.evaluate(() => { const b = document.querySelector('.bar').getBoundingClientRect().bottom; return [...document.querySelectorAll('.th')].find((e) => e.getBoundingClientRect().bottom > b).id; });
    await p.evaluate(() => { const e = document.getElementById('t27'); window.scrollTo(0, e.getBoundingClientRect().top + scrollY - document.querySelector('.bar').offsetHeight + 20); }); await p.waitForTimeout(500);
    const at = await top(); await p.reload(); await p.waitForTimeout(300); ok(at === 't27' && await top() === at, 'закрыли и открыли — тот же пересказ, глава и тезис');
    const pos = () => p.evaluate(() => window.__app.store.get('b:chto-delat:mid:pos', null)), t0 = (await pos()).t; await p.waitForTimeout(1200); await p.reload(); await p.waitForTimeout(500); ok((await pos()).t === t0, 'просто открыли — место не помечено как новое');
    await p.setViewportSize({ width: 852, height: 393 }); await p.waitForTimeout(700); ok(await top() === at, 'повернули — тот же тезис'); await p.setViewportSize({ width: 393, height: 852 }); await p.waitForTimeout(700);
    await p.act('back'); await p.act('ver', '[data-ver="short"]'); await p.act('ch', '[data-ch="G1"]'); await p.act('back'); await p.act('ver', '[data-ver="mid"]'); await p.act('cont'); ok(await top() === at, 'заглянули в другой пересказ и вернулись — место у каждого своё');
    const upd = async (what) => {
      const s = await p.evaluate(() => window.appScreen.save()); await p.evaluate(() => { window.__app.UI.view = 'home'; window.__app.BOOK['chto-delat'].ver = 'full'; }); await p.evaluate((x) => window.appScreen.restore(x), s);
      const now = await p.evaluate(() => window.appScreen.save()); delete s.at; delete now.at; ok(eq(s, now) && now.ver === 'mid', 'обновление вернёт экран: ' + what);
    };
    await upd('чтение'); await p.act('back'); await upd('список глав'); await p.act('ch', '[data-ch="G1"]'); await p.pick(1); await p.act('back'); await p.act('fix'); await upd('повторение ошибок'); await p.act('back'); await p.act('tab', '[data-tab="test"]'); await p.act('test-all'); await p.pick(1); await upd('вопрос теста'); await p.act('peek'); await upd('перечитать');
    ok(await p.evaluate(() => window.appScreen.restore({ view: 'read', book: 'chto-delat', ch: 'G1', ver: 'нет' }) === false && window.appScreen.restore({ view: 'read', book: 'chto-delat', ch: 'G1' }) === false), 'незнакомый пересказ — пропускаем'); await p.done();
    // длинная глава: лента не подвисает
    p = await open(); const ms = await p.evaluate(() => { const X = window.__app.BOOK['chto-delat']; X.ver = 'full'; const R = X.read, c = R.CH[R.idx.G3]; while (!R.done(c)) { const q = R.pending(c); if (q) R.answer(q.id, 0); else R.more(c); } document.querySelector('[data-a="book"][data-book="chto-delat"]').click(); const t = performance.now(); document.querySelector('[data-a="ch"][data-ch="G3"]').click(); document.body.offsetHeight; return Math.round(performance.now() - t); }); ok(ms < 400 && await p.locator('.th').count() === 170, `глава в 170 тезисов открылась за ${ms} мс`); await p.done();
    for (const BK of VB) await Promise.all([[393, 852], [320, 568], [852, 393], [744, 1133], [1194, 834]].map(async ([w, h]) => {
      const res = await Promise.all([1, 2, 3, 4, 5, 6].map(async (n) => {
        const s = await open({ w, h, splash: 1, scheme: n % 2 ? 'light' : 'dark' }); const name = await s.evaluate((k) => { window.__app.store.set('book', k); return window.__app.BOOKS.find((b) => b.id === k).title; }, BK); await s.goto(url + '?scene=' + n); await s.waitForTimeout(200);
        const r = await s.evaluate((ttl) => { const c = document.querySelector('.sp-page').getBoundingClientRect(), v = document.querySelector('.sp-src').getBoundingClientRect(), a = document.querySelector('.sp-art').getBoundingClientRect(); return document.querySelector('.sp-title').textContent === ttl && c.top >= 0 && c.bottom <= innerHeight && c.right <= innerWidth && v.bottom <= c.bottom && a.bottom <= c.bottom && a.height > 40 && window.appBusy(); }, name);
        await s.waitForTimeout(3500); await s.screenshot({ path: path.join(OUT, `v-splash-${BK}-${w}-${n}.png`) }); await s.done(); return r;
      }));
      ok(res.every(Boolean), `заставка «${BK}» ${w}×${h}: 6 сцен помещаются` + (res.every(Boolean) ? '' : ' ' + res));
    }));
  }

  if (only.includes('parts')) {
    console.log('Названия глав и тест по частям:');
    const flat = (t) => (t || '').replace(/\s+/g, ' ').trim();
    { // список глав во всех книгах: крупно — название, мелко — место и счёт; узкий экран и крупный шрифт
      const p = await open({ w: 320, h: 693 }), books = await p.evaluate(() => window.__app.BOOKS.map((b) => b.id));
      for (const id of books) {
        await p.act('book', `[data-book="${id}"]`); const bad = [];
        for (const [w, big] of [[320, 1], [320, 2], [393, 1], [393, 2], [744, 1]]) {
          await p.setViewportSize({ width: w, height: 852 }); await p.evaluate((n) => { document.documentElement.dataset.size = n === 2 ? 'l' : ''; window.__app.store.set('size', n); }, big); await p.reload();
          for (const x of await look(p)) bad.push(`${w}/${big}: ${x}`);
          // точка в начале строки спрятана за краем, а на стыке — видна
          bad.push(...await p.evaluate(() => [...document.querySelectorAll('.dots')].flatMap((d) => { const l = d.getBoundingClientRect().left; return [...d.children].filter((e, i) => { const r = e.getBoundingClientRect(), first = Math.abs(r.left - l) < 1; return i === 0 ? !first : !first && r.left - l < 8; }).map((e) => 'точка: ' + e.textContent); })));
          if (w === 320 && big === 1) await p.screenshot({ path: path.join(OUT, `p-glavy-${id}.png`), fullPage: true });
        }
        const rows = await p.evaluate(() => [...document.querySelectorAll('.row[data-ch]')].map((e) => [e.querySelector('b').textContent, e.querySelector('small').textContent])), want = await p.evaluate((k) => { const x = window.__app.BOOK[k]; return x.read.CH.map((c) => [c.title, c.kick || '', x.b.parts[c.part].title + '|' + x.b.parts[c.part].sub]); }, id);
        rows.forEach(([b, m], i) => { const [t, k, up] = want[i].map(flat); if (!b || !(t === flat(b) || t.endsWith('. ' + flat(b)))) bad.push('название: ' + b); if (!/тезис/.test(m)) bad.push('счёт: ' + m); const last = k.split(', ').pop(); if (k && !flat(m).includes(last) && !up.includes(last)) bad.push('потеряно место: ' + k); });
        const same = rows.map((x, i) => x.join('|') + want[i][2]).filter((x, i, l) => l.indexOf(x) !== i); ok(rows.length === want.length && !bad.length && !same.length, `${id}: ${rows.length} глав, название и место на месте` + (bad.length ? ' — ' + [...new Set(bad)].slice(0, 4).join('; ') : ''));
        await p.act('back');
      }
      await p.evaluate(() => window.__app.store.set('size', 1)); await p.done();
    }
    const p = await open(), B = '[data-book="voyna-i-mir"]', row = async (id) => flat(await p.locator(`.row[data-pt="${id}"]`).textContent()), Q = (id, ver = 'mid') => p.evaluate(([i, v]) => JSON.stringify(window.__app.BOOK['voyna-i-mir'].vers[v].parts.find((x) => x.id === i).quiz.st), [id, ver]), all = () => p.evaluate(() => JSON.stringify(window.__app.BOOK['voyna-i-mir'].vers.mid.quiz.st));
    // пройти тест по части; wrong — на каких вопросах ошибиться
    const run = async (wrong = [], stop = 99) => { for (let k = 0; (await p.ui()).view === 'q' && k < stop; k++) { await p.pick(wrong.includes(k) ? 1 : 0); if (k + 1 < stop) await p.act('test-next'); } };
    await p.act('book', B); await p.act('ver', '[data-ver="mid"]'); await p.act('tab', '[data-tab="test"]'); ok(await p.locator('.row[data-pt]').count() === 10 && await row('w1') === 'Петербург, Москва, Лысые Горы9 вопросов', 'десять частей, у каждой — сколько вопросов');
    await p.act('test-all'); await p.pick(1); await p.act('test-next'); await p.pick(0); await p.act('back'); const G0 = await all();
    await p.act('part', '[data-pt="w14"]'); ok(/После Аустерлица/.test(await p.text('.bar')) && /вопрос 1 из 14/.test(await p.text('.bar')), 'начали часть 3: в шапке её название и свой счёт'); await run([1], 4); await p.act('back');
    ok(await row('w14') === 'После Аустерлицаотвечено 4 из 14продолжить' && !/%/.test(await p.text('.wrap')), 'начатая — «отвечено 4 из 14» и «продолжить», без процентов'); const T3 = await Q('w14');
    await p.act('part', '[data-pt="w1"]'); await run([2, 5]); ok((await p.ui()).view === 'end' && await p.text('.score') === '7 из 9' && await p.locator('.err').count() === 2, 'часть 1 пройдена: свой итог и свои ошибки');
    await p.act('tab', '[data-tab="test"]'); ok(await row('w1') === 'Петербург, Москва, Лысые Горыверно 7 из 9✓' && await Q('w14') === T3 && await all() === G0, 'часть 3 и общий тест не тронуты'); for (const x of await look(p)) ok(false, x); await p.screenshot({ path: path.join(OUT, 'p-test.png'), fullPage: true });
    await p.act('part', '[data-pt="w1"]'); await p.act('test-err'); ok(/вопрос 1 из 2/.test(await p.text('.bar')), '«Повторить ошибки» — только ошибки части'); await run([1]); ok(await p.text('.score') === '1 из 2' && /За всю часть: верно 7 из 9, исправлено 1 из 2/.test(await p.text('.res')), 'итог повтора и счёт всей части'); await p.screenshot({ path: path.join(OUT, 'p-povtor.png'), fullPage: true });
    await p.act('back'); ok(await row('w1') === 'Петербург, Москва, Лысые Горыверно 7 из 9 исправлено 1 из 2✓', 'в списке — прежний счёт и «исправлено 1 из 2»'); await p.act('part', '[data-pt="w1"]'); await p.act('test-err'); await run(); await p.act('back'); ok(await row('w1') === 'Петербург, Москва, Лысые Горыверно 7 из 9 ошибки исправлены✓', 'исправили остальное — «ошибки исправлены»');
    await p.act('part', '[data-pt="w1"]'); await p.act('test-all'); await p.act('test-all-yes'); await run([], 3); await p.act('back'); ok(await row('w1') === 'Петербург, Москва, Лысые Горыотвечено 3 из 9 прежде верно 7 из 9продолжить', 'начали заново — прежний счёт виден'); await p.act('part', '[data-pt="w1"]'); await p.act('test-next'); await run([0]); await p.act('back'); ok(await row('w1') === 'Петербург, Москва, Лысые Горыверно 8 из 9✓', 'дошли до конца — счёт новый');
    // часть, где ошиблись везде: повтор не путается с полным прохождением
    await p.act('part', '[data-pt="w61"]'); await run([0, 1, 2, 3, 4, 5]); await p.act('test-err'); await run([0]); await p.act('back'); ok(await row('w61') === 'Эпилогверно 0 из 6 исправлено 5 из 6✓', 'ошиблись везде — повтор всё равно повтор');
    ok(await Q('w14') === T3 && await all() === G0 && await p.evaluate(() => window.__app.BOOK['voyna-i-mir'].vers.full.parts.every((x) => !x.quiz.st)), 'часть 3, общий тест и другой пересказ не тронуты');
    await p.act('part', '[data-pt="w14"]'); ok(/вопрос 4 из 14/.test(await p.text('.bar')), 'вернулись в часть 3 — тот же вопрос'); await p.act('test-next'); await p.reload(); ok((await p.ui()).pt === 'w14' && /вопрос 5 из 14/.test(await p.text('.bar')), 'закрыли и открыли — тот же вопрос той же части');
    const s = await p.evaluate(() => window.appScreen.save()); await p.evaluate(() => { Object.assign(window.__app.UI, { view: 'home', pt: null }); }); await p.evaluate((x) => window.appScreen.restore(x), s); ok(/После Аустерлица/.test(await p.text('.bar')), 'обновление возвращает экран теста части');
    await p.pick(2); await p.act('peek'); await p.act('back'); ok(/После Аустерлица/.test(await p.text('.bar')) && (await p.ui()).view === 'q', 'из ошибки — к тезисам и обратно в тест части'); ok(await p.evaluate(() => { const U = window.__app.UI, R = window.appScreen.restore; U.view = 'home'; R({ view: 'q', book: 'voyna-i-mir', ver: 'mid', pt: 'нет' }); const no = U.view === 'home'; R({ view: 'q', book: 'voyna-i-mir', ver: 'mid', tab: 'test' }); return no && U.view === 'q' && U.pt === null; }) && /вопрос 2 из 125/.test(await p.text('.bar')), 'неизвестная часть — пропускаем; сохранение версии 9 открывает общий тест');
    await p.act('back'); await p.act('tab', '[data-tab="read"]'); await p.act('back'); ok(/Средне: тест 2 из 125 · тесты по частям: 2 из 10/.test(await p.text(B)), 'на полке — книга начата, видны и тесты по частям'); await p.done();
    // конец части
    const q = await open(); const readTo = (n) => q.evaluate((k) => { const X = window.__app.BOOK['voyna-i-mir']; X.ver = 'short'; const R = X.read; for (const c of R.CH.slice(0, k)) while (!R.done(c)) { const y = R.pending(c); if (y) R.answer(y.id, 0); else R.more(c); } }, n);
    await readTo(5); await q.act('book', B); await q.act('ch', '[data-ch="w4"]'); ok(!await q.locator('[data-a="part"]').count() && /Следующая глава.?Лысые Горы/.test(await q.text('#chend .btn[data-a="ch"]')), 'в середине части теста нет, на кнопке — название главы'); await q.act('ch', '[data-ch="w5"]');
    ok(/Часть прочитана.*5 вопросов/.test(await q.text('#chend')) && /Следующая глава · Война 1805 года.?Первый бой/.test(await q.text('#chend .btn[data-a="ch"]')), 'конец части: тест по части и «Следующая глава»'); for (const x of await look(q)) ok(false, x); await q.screenshot({ path: path.join(OUT, 'p-konec.png'), fullPage: true });
    await q.act('part'); for (let k = 0; k < 5; k++) { await q.pick(0); await q.act('test-next'); } ok(await q.text('.score') === '5 из 5' && await q.locator('[data-a="ch"][data-ch="w6"]').count() === 1, 'после теста — итог и следующая глава'); await q.act('ch', '[data-ch="w6"]'); ok((await q.ui()).ch === 'w6', 'читаем дальше'); await q.act('back'); await q.act('ch', '[data-ch="w5"]'); ok(/Тест по части: верно 5 из 5/.test(await q.text('#chend')), 'вернулись — виден итог'); await q.done();
    // где частей нет и где их меньше порога — один тест, как раньше
    const o = await open(), cnt = await o.evaluate(() => window.__app.BOOKS.flatMap((b) => window.__app.BOOK[b.id].all.map((x) => [b.id + ' ' + (x.b.vid || ''), x.parts.length, x.parts.reduce((n, y) => n + y.list.length, 0), x.quiz.N]))), has = cnt.filter((x) => x[1]);
    ok(eq(has.map((x) => [x[0], x[1]]), [['chto-delat mid', 3], ['chto-delat full', 3], ['oblomov short', 4], ['oblomov mid', 4], ['oblomov full', 4], ['prestuplenie-i-nakazanie short', 6], ['prestuplenie-i-nakazanie mid', 6], ['prestuplenie-i-nakazanie full', 6], ['voyna-i-mir short', 10], ['voyna-i-mir mid', 10], ['voyna-i-mir full', 10]]) && has.every((x) => x[2] === x[3]), 'части — у четырёх книг, каждый вопрос ровно в одной части');
    await o.act('book', '[data-book="chto-delat"]'); await o.act('ver', '[data-ver="short"]'); await o.act('tab', '[data-tab="test"]'); ok(!await o.locator('.row[data-pt]').count() && /Тест · Кратко/.test(await o.text('.wrap')), 'коротким пересказам — один тест'); await o.done();
    for (const [w, scheme] of [[320, 'dark'], [320, 'light'], [393, 'dark'], [744, 'light'], [1194, 'dark']]) for (const b of ['prestuplenie-i-nakazanie', 'chto-delat', 'oblomov']) { const x = await open({ w, h: 800, scheme }); await x.act('book', `[data-book="${b}"]`); await x.act('ver', '[data-ver="full"]'); await x.act('tab', '[data-tab="test"]'); await x.act('part'); await x.pick(1); await x.act('test-next'); const bad = await look(x); await x.act('back'); bad.push(...await look(x)); await x.screenshot({ path: path.join(OUT, `p-${b}-${w}-${scheme}.png`), fullPage: true }); await x.done(); if (bad.length) ok(false, `${b} ${w} ${scheme}: ${bad.slice(0, 3).join('; ')}`); }
  }

  if (only.includes('texts')) {
    console.log('Тексты книг:');
    // net: сколько мс задерживать текст, 'net' — нет связи, 404 — файла на сайте уже нет
    const slow = (net) => async (p, ctx) => { p.net = net; p.asked = 0; await ctx.route('**/books-data/*.json', async (r) => { p.asked++; try { if (p.net === 'net') { await r.abort('internetdisconnected'); return; } if (p.net === 404) { await r.fulfill({ status: 404, body: '' }); return; } if (p.net) await new Promise((a) => setTimeout(a, p.net)); await r.continue(); } catch (e) { /* страницу закрыли */ } }); };
    const saved = (p) => p.evaluate(() => JSON.stringify(Object.entries(localStorage).filter(([k]) => /:b:/.test(k)).sort()));
    const isView = (p, v) => p.waitForFunction((x) => window.__app.UI.view === x, v, { timeout: 5000 }).then(() => true, () => false);
    const card = (p) => p.waitForSelector('[data-a="again"]', { timeout: 5000 }).then(() => true, () => false);
    const topOf = (p) => p.evaluate(() => { const b = document.querySelector('.bar').getBoundingClientRect().bottom, e = [...document.querySelectorAll('.th')].find((x) => x.getBoundingClientRect().bottom > b); return e && e.id; });
    const bone = await open({ raw: 1, before: slow('net') });
    await bone.evaluate(() => { const R = window.__app.BOOK.oblomov.vers.mid.read; R.more(R.CH[0]); document.dispatchEvent(new Event('visibilitychange')); });
    ok(await bone.evaluate(() => window.__app.BOOKS.every((b) => (b.vers || [b]).every((v) => v.chapters.every((c) => c.items.every((x) => !x.text)) && v.test.every((q) => !q.text)))) && (await bone.text('#app')).includes('3 пересказа: 76, 169 и 501'), 'без текстов полка на месте, числа верные');
    for (const x of await look(bone)) ok(false, x); await bone.done();

    let p = await open({ raw: 1, before: slow(900) }); await p.act('cont', '[data-book="nekrasov"]');
    ok(!(await p.locator('[role="status"].muted').count()) && (await p.ui()).view === 'wait', 'первые доли секунды — без надписи, чтобы не мигало');
    await p.waitForTimeout(550); ok(/Открываю книгу/.test(await p.text('.wrap')), 'медленная связь — «Открываю книгу…»'); for (const x of await look(p)) ok(false, x);
    ok(await isView(p, 'read') && await p.locator('.th').count() > 0, 'текст пришёл — глава открылась сама');
    const n = p.asked; await p.act('back'); await p.act('ch', '[data-ch="c2"]'); ok((await p.ui()).view === 'read' && p.asked === n, 'второй раз — сразу, без загрузки');
    ok(await p.evaluate(() => window.__app.BOOKS.filter((b) => window.__app.TEXT.ok[b.id]).map((b) => b.id).join()) === 'nekrasov', 'другие книги не загружаются'); await p.done();

    // нет связи: человек остаётся на своём месте, прогресс цел
    p = await open({ raw: 1, before: slow(0) }); await p.act('book', '[data-book="otcy-i-deti"]'); await p.act('ver', '[data-ver="mid"]'); const c1 = await p.locator('[data-a="ch"]').nth(1).getAttribute('data-ch');
    await p.act('ch', `[data-ch="${c1}"]`); await isView(p, 'read'); for (;;) { await p.more(); if (!(await p.locator('.feed .opt:not([disabled])').count())) break; await p.pick(1); }
    await p.evaluate(() => { const e = document.querySelectorAll('.th')[5]; window.scrollTo(0, e.getBoundingClientRect().top + scrollY - document.querySelector('.bar').offsetHeight + 15); }); await p.waitForTimeout(500);
    const at = await topOf(p), was = await saved(p); p.net = 'net'; await p.reload();
    ok(await card(p) && /Нет связи/.test(await p.text('.wrap')), 'закрыли на главе, открыли без связи — «Нет связи»'); await p.screenshot({ path: path.join(OUT, 'net-svyazi.png') }); for (const x of await look(p)) ok(false, x);
    ok(await saved(p) === was, 'прогресс не тронут'); await p.reload(); await card(p); ok(await saved(p) === was, 'и после ещё одного запуска');
    await p.act('again'); ok(await card(p) && (await p.ui()).view === 'wait', '«Попробовать ещё раз», связи всё ещё нет — та же карточка');
    const scr = await p.evaluate(() => window.appScreen.save()); ok(scr.view === 'read' && scr.ch === c1 && scr.ver === 'mid', 'обновление в это время запомнит главу, а не карточку');
    p.net = 300; await p.act('again'); ok(await isView(p, 'read') && (await p.ui()).ch === c1 && await topOf(p) === at, `связь появилась — та же глава и тот же тезис (${at})`); ok(await saved(p) === was, 'прогресс прежний');
    p.net = 'net'; await p.reload(); await card(p); await p.act('back'); ok((await p.ui()).view === 'book' && await saved(p) === was, '«Назад» — к списку глав'); await p.waitForTimeout(100);
    p.net = 500; await p.act('ch', `[data-ch="${c1}"]`); await p.act('back'); await p.waitForTimeout(900); ok((await p.ui()).view === 'book', 'ушли, не дождавшись, — глава сама не открывается'); await p.done();

    // обновление версии: место возвращается и тогда, когда текст ещё берётся
    p = await open({ raw: 1, before: slow(0) }); await p.act('book', '[data-book="nekrasov"]'); await p.act('tab', '[data-tab="test"]'); await p.act('test-all'); await isView(p, 'q'); await p.pick(1); await p.act('peek'); await p.waitForTimeout(100);
    const s = await p.evaluate(() => window.appScreen.save()), mark = await topOf(p); await p.evaluate((x) => { sessionStorage.setItem('app:/lit/:back', JSON.stringify({ screen: x, y: scrollY, at: Date.now() })); }, s); p.net = 400; await p.goto(url + '?app-v=1');
    ok(await isView(p, 'peek') && await topOf(p) === mark, 'обновилось на «перечитать» — тот же экран и тезис'); await p.act('back'); ok((await p.ui()).view === 'q', 'и назад — к вопросу');
    // тест не начинается, пока нет текста; прежнее прохождение не теряется
    const q0 = await saved(p); p.net = 'net'; await p.goto(url); await card(p); await p.act('back'); await p.act('test-all'); await p.act('test-all-yes'); ok(await card(p) && await saved(p) === q0, '«Начать тест заново» без текста — прежние ответы целы');
    p.net = 0; await p.evaluate(() => window.dispatchEvent(new Event('online'))); ok(await isView(p, 'q') && await saved(p) !== q0, 'связь вернулась — тест начался сам'); await p.done();

    p = await open({ raw: 1, before: slow(404) }); await p.act('cont', '[data-book="nekrasov"]'); ok(await card(p) && /обновляется/.test(await p.text('.wrap')), 'файла на сайте уже нет — просим попробовать ещё раз'); p.net = 0; await p.act('again'); ok(await isView(p, 'read'), 'и открывается'); await p.done();
    // чужой или обрезанный файл не принимаем
    p = await open({ raw: 1, before: async (x, ctx) => { await ctx.route('**/books-data/*.json', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: x.cut || '{"id":"nekrasov","chapters":[],"test":[]}' })); } }); await p.act('cont', '[data-book="nekrasov"]'); ok(await card(p), 'файл не от этой версии — не принят');
    p.cut = '{"id":"nekrasov","chap'; await p.act('again'); ok(await card(p) && !(await p.evaluate(() => window.__app.TEXT.ok.nekrasov)), 'обрезанный файл — не принят'); await p.done();
  }

  if (only.includes('step')) {
    console.log('По одному тезису:');
    const st = (p) => p.evaluate(() => { const A = window.__app, x = A.BOOK[A.UI.book], c = x.read.CH[x.read.idx[A.UI.ch]], f = document.querySelector('.feed'), l = f.lastElementChild.getBoundingClientRect(), b = document.querySelector('.step .btn'), s = document.querySelector('.step'), bar = document.querySelector('.bar').getBoundingClientRect().bottom, low = s ? s.getBoundingClientRect().top : innerHeight;
      return { n: x.read.rev(c), all: c.items.length, shown: f.children.length, last: f.lastElementChild.className.includes('th') ? 't' : 'q', seen: l.bottom <= low + 1 && l.top >= bar - 1, top: l.top >= bar - 1 && l.top <= bar + 20, on: !!b && !b.disabled, step: !!b, note: b && document.querySelector('.step-n').textContent.replace(/\s+/g, ' '), h: b && b.getBoundingClientRect().height, y: b && Math.round(b.getBoundingClientRect().top), low: b && innerHeight - s.getBoundingClientRect().bottom, end: !!document.querySelector('#chend'), scroll: scrollY }; });
    const sizes = [['iphone15', 393, 852], ['iphone-se', 320, 568], ['iphone-land', 852, 393], ['ipadmini', 744, 1133], ['ipadmini-land', 1133, 744], ['computer', 1440, 900]];
    await Promise.all(sizes.map(async ([name, w, h]) => { for (const scheme of ['light', 'dark']) for (const size of [1, 2]) {
      const p = await open({ w, h, scheme }), bad = []; await p.evaluate((z) => window.__app.store.set('size', z), size); await p.reload();
      await p.act('book', '[data-book="oblomov"]'); await p.act('ver', '[data-ver="full"]'); await p.act('ch', '[data-ch="o1"]');
      const T = await p.evaluate(() => window.__app.BOOK.oblomov.read.CH[0].items.filter((x) => x.k === 't').length); let a = await st(p), t = 1, shots = {}; const y = a.y, see = async (k) => { if (!shots[k] && size === 1) { shots[k] = 1; await p.waitForTimeout(220); await p.screenshot({ path: path.join(OUT, `shag-${name}-${scheme}-${k}.png`) }); } for (const x of await look(p)) bad.push(k + ' — ' + x); };
      if (a.n !== 1 || a.shown !== 1 || a.note !== `1 из ${T}`) bad.push('начало: ' + JSON.stringify(a)); await see('1-nachalo');
      for (let k = 0; k < 400 && a.step; k++) {
        if (a.y !== y || a.h < 52 || a.low !== 0) bad.push('кнопка сдвинулась ' + a.y);
        if (a.on) { const n = a.n; await p.act('more'); a = await st(p); if (!a.end && (a.n !== n + 1 || a.shown !== a.n)) bad.push('не один шаг: ' + n + ' → ' + a.n); if (!a.end && !a.seen && !a.top) bad.push('новое не видно: пункт ' + a.n); if (a.last === 't' && !a.end) { if (++t !== +a.note.split(' ')[0]) bad.push('счёт: ' + a.note); if (t === 8) await see('2-seredina'); } if (a.last === 'q' && !a.on && !a.end) { if (a.note !== 'Выберите ответ') bad.push('у вопроса: ' + a.note); await see('3-vopros'); } }
        else { await p.locator('#app .opt:not([disabled])').first().click(); a = await st(p); const v = await p.evaluate(() => { const w = [...document.querySelectorAll('.why')].pop().getBoundingClientRect(); return w.bottom <= document.querySelector('.step').getBoundingClientRect().top || document.querySelector('.feed').lastElementChild.querySelector('.verdict').getBoundingClientRect().top <= document.querySelector('.bar').getBoundingClientRect().bottom + 40; }); if (!v) bad.push('пояснение под кнопкой'); if (!a.on) bad.push('ответили — «Дальше» не работает'); await see('4-otvet'); }
      }
      if (!a.end || a.n !== a.all || t !== T) bad.push('конец: ' + JSON.stringify(a)); await see('5-konec'); await p.act('back'); await p.act('ch', '[data-ch="o1"]'); a = await st(p); if (a.step || a.shown !== a.all || !a.end) bad.push('прочитанная глава открылась не целиком');
      ok(!bad.length, `${name} ${scheme}, текст ${size === 1 ? 'обычный' : 'крупный'}: вся глава по шагам` + (bad.length ? ' — ' + [...new Set(bad)].slice(0, 5).join('; ') : '')); await p.done();
    } }));

    let p = await open({ motion: 1 }); await p.act('cont'); await p.evaluate(() => { window.__NOECHO = false; }); await p.waitForTimeout(400);
    let b = await p.locator('.step .btn').boundingBox(); await p.mouse.dblclick(b.x + 60, b.y + 25); ok((await st(p)).n === 2, 'двойное касание — один тезис');
    await p.waitForTimeout(400); await p.mouse.click(b.x + 60, b.y + 25); await p.waitForTimeout(330); await p.mouse.click(b.x + 60, b.y + 25); ok((await st(p)).n === 4, 'через треть секунды — уже следующий'); await p.evaluate(() => { window.__NOECHO = true; });
    // плавно, без скачков назад
    await p.evaluate(() => { window.__ys = []; const f = () => { window.__ys.push(scrollY); if (window.__ys.length < 60) requestAnimationFrame(f); }; document.querySelector('.step .btn').click(); f(); }); await p.waitForTimeout(1200);
    const ys = await p.evaluate(() => window.__ys); ok(ys.every((x, i) => !i || x >= ys[i - 1] - 1) && (await st(p)).seen, 'прокрутка плавная, без рывка назад');
    await p.more(); await p.pick(0); await p.act('more'); await p.waitForTimeout(700); await p.evaluate(() => window.scrollTo(0, 0)); await p.waitForTimeout(300); await p.act('more'); await p.waitForTimeout(1500); ok((await st(p)).seen, 'прокрутили вверх перечитать — «Дальше» вернула к новому тезису');
    let n = (await st(p)).n; const y0 = (await st(p)).scroll; await p.reload(); await p.waitForTimeout(300); let z = await st(p); ok(z.n === n && z.shown === n && Math.abs(z.scroll - y0) < 3, 'закрыли и открыли посреди главы — открыто столько же, место то же'); await p.done();
    // клавиатура
    p = await open({ w: 1440, h: 900 }); await p.act('book'); await p.act('ch', '[data-ch="c4"]'); await p.evaluate(() => document.activeElement.blur()); n = (await st(p)).n;
    for (const k of ['Space', 'Enter', 'ArrowRight', 'ArrowDown']) { await p.keyboard.press(k); const m = (await st(p)).n; if (m !== n + 1) ok(false, `клавиша ${k}: ${n} → ${m}`); n = m; } ok(true, 'пробел, Enter, вправо, вниз — по одному шагу');
    for (const focus of [false, true]) for (const k of ['ArrowDown', 'Space']) { // перечитывают сверху: клавиша прокручивает, дошли до низа — открывает
      const v = await open({ w: 1200, h: 760 }), bad = []; await v.act('book'); await v.act('ch', '[data-ch="c0"]'); await v.evaluate(() => { const A = window.__app, R = A.BOOK.nekrasov.read, c = R.CH[0]; while (R.rev(c) < 9) { const q = R.pending(c); if (q) R.answer(q.id, q.good); else R.more(c); } }); await v.reload();
      while (!(await st(v)).on) await v.locator('#app .opt:not([disabled])').first().click(); // на девятом пункте — вопрос: ответить
      const m = (await st(v)).n; await v.evaluate((f) => { window.scrollTo(0, 0); if (f) document.querySelector('.step .btn').focus({ preventScroll: true }); else document.activeElement.blur(); }, focus);
      const a = await st(v); if (a.seen) bad.push('глава поместилась целиком — проверять нечего'); await v.keyboard.press(k); await v.waitForTimeout(250); const b1 = await st(v); if (b1.n !== m || b1.scroll <= a.scroll) bad.push(`сверху: ${a.n} → ${b1.n}, прокрутка ${a.scroll} → ${b1.scroll}`);
      const vis = () => v.evaluate(() => document.querySelector('.feed').lastElementChild.getBoundingClientRect().bottom <= document.querySelector('.step').getBoundingClientRect().top + 1);
      let i = 0; for (; i < 60 && !(await vis()); i++) { await v.keyboard.press(k); await v.waitForTimeout(160); if ((await st(v)).n !== m) { bad.push('открылся раньше, чем показался низ'); break; } } if (!(await vis())) bad.push('до низа не дошли');
      if (!bad.length) { await v.keyboard.press(k); if ((await st(v)).n !== m + 1) bad.push('внизу не открыла следующий'); } ok(!bad.length, `${k === 'Space' ? 'пробел' : '«вниз»'}${focus ? ', выбрана кнопка «Дальше»' : ''}: перечитывают — прокручивает, внизу — открывает` + (bad.length ? ' — ' + bad.join('; ') : '')); await v.done();
    }
    await p.more(); n = (await st(p)).n; await p.keyboard.press('Space'); await p.keyboard.press('Enter'); ok((await st(p)).n === n, 'на вопросе клавиши дальше не пускают'); await p.act('settings'); await p.keyboard.press('ArrowRight'); ok((await st(p)).n === n, 'открыто окно — не листают'); await p.done();
    // сохранение версии 4 с открытым куском; прочитанные главы — целиком
    p = await open(); await p.evaluate(() => { const c = window.__app.BOOKS[0].chapters[0], q = c.items.findIndex((x) => x.k === 'q'); window.__app.store.set('b:nekrasov:read', { rev: { c0: q + 1 }, ans: {}, t: { c0: 1 } }); window.__q = q; }); const q = await p.evaluate(() => window.__q); await p.reload(); await p.act('cont'); z = await st(p); ok(z.n === q + 1 && z.shown === q + 1 && !z.on, 'кусок, открытый в прежней версии, остаётся открытым'); await p.done();
  }

  if (only.includes('shelf')) {
    console.log('Полка: кто где стоит:');
    // запись прогресса: r — главы целиком (сколько первых; true — все), t — время, quiz — [вопросов, отвечено, закончен]
    const seed = (p, list, last) => p.evaluate(([l, b]) => {
      const A = window.__app;
      for (const { k, v, r = 0, t = 1798000000, quiz } of l) {
        const x = v ? A.BOOK[k].vers[v] : A.BOOK[k], S = { rev: {}, ans: {}, t: {}, ord: {}, fix: {} };
        x.read.CH.slice(0, r === true ? 999 : r).forEach((c) => { S.rev[c.id] = c.items.length; S.t[c.id] = t; for (const i of c.items) if (i.k === 'q') { S.ans[i.id] = 0; S.t[i.id] = t; } });
        if (r) A.store.set(x.key + 'read', S);
        if (quiz) A.store.set(x.key + 'quiz', { id: t * 1000, list: [...Array(quiz[0]).keys()], i: 0, ord: {}, ans: Object.fromEntries([...Array(quiz[1]).keys()].map((n) => [n, 0])), at: {}, done: !!quiz[2] });
      }
      if (b) A.store.set('book', b);
    }, [list, last]);
    const shelf = (p) => p.evaluate(() => ({ h: [...document.querySelectorAll('.shelf-h')].map((e) => e.textContent), on: [...document.querySelectorAll('.book')].map((e) => e.dataset.book), done: [...document.querySelectorAll('.bk')].filter((e) => e.querySelector('.ok')).map((e) => e.dataset.book), rest: [...document.querySelectorAll('.bk')].filter((e) => !e.querySelector('.ok')).map((e) => e.dataset.book) }));
    let p = await open(); const ALL = await p.evaluate(() => window.__app.BOOKS.map((b) => b.id)), not = (...l) => ALL.filter((x) => !l.includes(x)); await p.done();
    const V = 'chto-delat', cases = {
      'нет начатых': [[], null, { h: ['Все книги'], on: [], done: [], rest: ALL }],
      'начата одна': [[{ k: 'oblomov', v: 'mid', r: 2 }], 'oblomov', { h: ['Читаете', 'Другие книги'], on: ['oblomov'], done: [], rest: not('oblomov') }],
      'три в разных пересказах': [[{ k: 'oblomov', v: 'full', r: 1, t: 1798000300 }, { k: V, v: 'short', r: 1, t: 1798000200 }, { k: 'nekrasov', r: 3, t: 1798000100, quiz: [100, 5] }], V, { h: ['Читаете', 'Другие книги'], on: [V, 'oblomov', 'nekrasov'], done: [], rest: not(V, 'oblomov', 'nekrasov') }],
      'одна прочитана целиком': [[{ k: 'levsha', v: 'short', r: true, t: 1798000900, quiz: [3, 3, 1] }, { k: 'groza', v: 'mid', r: 1 }], 'levsha', { h: ['Читаете', 'Другие книги'], on: ['groza'], done: ['levsha'], rest: not('levsha', 'groza') }],
      'только прочитанная': [[{ k: 'levsha', v: 'short', r: true, t: 1798000900 }], 'levsha', { h: ['Прочитали', 'Другие книги'], on: [], done: ['levsha'], rest: not('levsha') }],
      'начаты все': [ALL.map((k, n) => ({ k, v: k === 'nekrasov' ? '' : 'short', r: n % 5 === 4 ? true : 1, t: 1798000000 + n })), ALL[0], { h: ['Читаете'], on: [ALL[0], ...ALL.filter((_, n) => n && n % 5 !== 4).reverse()], done: ALL.filter((_, n) => n % 5 === 4).reverse(), rest: [] }]
    };
    for (const [name, [list, last, want]] of Object.entries(cases)) {
      p = await open(); await seed(p, list, last); await p.reload(); const got = await shelf(p);
      ok(eq(got, want), name + (eq(got, want) ? '' : ' — ' + JSON.stringify(got))); await p.done();
    }
    p = await open(); await seed(p, [{ k: 'levsha', v: 'short', r: true }, { k: 'levsha', v: 'full', r: 1 }, { k: 'groza', v: 'short', r: true, quiz: [5, 2] }, { k: 'ionych', v: 'short', quiz: [3, 3, 1] }]); await p.reload(); let got = await shelf(p);
    ok(eq([...got.on].sort(), ['groza', 'ionych', 'levsha']) && !got.done.length, 'дочитан один пересказ из двух, брошен тест или был только тест — книга ещё карточкой'); await p.done();

    // порядок и место: меняются только при открытии полки
    p = await open({ h: 600 }); await seed(p, [{ k: 'oblomov', v: 'mid', r: 2, t: 1798000900 }, { k: V, v: 'short', r: 1 }], 'oblomov'); await p.reload();
    await p.evaluate(() => window.scrollTo(0, 700)); const y = await p.evaluate(() => scrollY); await p.evaluate(() => document.querySelector('.bk[data-book="groza"]').click()); await p.act('back');
    ok(y > 500 && await p.evaluate(() => scrollY) === y, 'заглянули в книгу и вернулись — полка на том же месте'); const was = await shelf(p);
    await p.evaluate(() => { const A = window.__app, R = A.BOOK.groza.vers.short.read; R.more(R.CH[0]); A.refresh(); });
    ok(eq(await shelf(p), was) && await p.evaluate(() => scrollY) === y, 'пришло новое, а полка на экране — книги не двигаются'); await p.evaluate(() => document.querySelector('.bk[data-book="ionych"]').click()); await p.act('back'); got = await shelf(p);
    ok(eq([...got.on].sort(), ['chto-delat', 'groza', 'oblomov']) && await p.evaluate(() => scrollY) === 0, 'открыли полку снова — книга в «Читаете»');
    await p.act('cont', '[data-book="chto-delat"]'); await p.act('back'); await p.act('back'); ok((await shelf(p)).on[0] === V, 'продолжили другую — она стала первой');
    await p.evaluate(() => { const R = window.__app.BOOK.levsha.vers.short.read; R.more(R.CH[0]); document.dispatchEvent(new Event('visibilitychange')); }); ok((await shelf(p)).on.includes('levsha'), 'свернули и вернулись в приложение — порядок новый'); await p.done();

    // с клавиатуры
    p = await open(); const seen = []; for (let k = 0; k < 40 && seen.length < ALL.length; k++) { await p.keyboard.press('Tab'); const id = await p.evaluate(() => document.activeElement.matches('.bk') ? document.activeElement.dataset.book : ''); if (id) seen.push(id); }
    ok(eq(seen, ALL), 'Tab проходит по строкам по порядку'); await p.keyboard.press('Enter'); const u = await p.ui(); ok(u.view === 'book' && u.book === ALL[ALL.length - 1], 'Enter открывает книгу'); await p.done();

    // вид: размеры текста, ширины, темы
    const high = {};
    await Promise.all([[320, 568], [393, 852], [744, 1133], [1440, 900]].map(async ([w, h]) => {
      const bad = []; for (const scheme of ['light', 'dark']) for (const [n, [name, [list, last]]] of Object.entries(cases).entries()) {
        const q = await open({ w, h, scheme }); await seed(q, list, last); await q.reload();
        for (const size of [0, 1, 2]) {
          await q.evaluate((s) => { document.documentElement.dataset.size = s; }, size);
          for (const x of await look(q)) bad.push(`${name}, ${size}: ${x}`);
          const e = await q.evaluate(() => { const l = [...document.querySelectorAll('.bk')].map((b) => { const r = b.getBoundingClientRect(), g = b.querySelector('.go').getBoundingClientRect(), t = b.querySelector('b').getBoundingClientRect(); return { h: r.height, right: Math.round(r.right - g.right), mid: Math.abs((g.top + g.bottom) / 2 - (r.top + r.bottom) / 2), w: g.width, gap: g.left - t.right }; }); return l.filter((x) => x.h < 56 || x.right !== l[0].right || x.mid > 1.5 || x.w !== 20 || x.gap < 0); });
          if (e.length) bad.push(`${name}, ${size}: строка или стрелка ${JSON.stringify(e[0])}`);
          if (size === 1 && scheme === 'light') high[w] = [...(high[w] || []), await q.evaluate(() => document.documentElement.scrollHeight)];
          await q.screenshot({ path: path.join(OUT, `polka-${w}-${scheme}-${n}-${size}.png`), fullPage: true });
        }
        await q.done();
      }
      ok(!bad.length, `ширина ${w}: пять полок, две темы, три размера текста` + (bad.length ? ' — ' + [...new Set(bad)].slice(0, 5).join('; ') : ''));
    }));
    console.log('   высота полки (' + Object.keys(cases).join(' / ') + '): ' + Object.entries(high).map(([w, l]) => `${w} px — ${l.join(' / ')}`).join('; '));
  }

  if (only.includes('add')) {
    console.log('Вторая книга — только тексты (docs/primer):');
    fs.rmSync(TWO, { recursive: true, force: true }); fs.mkdirSync(TWO, { recursive: true });
    const books = path.join(TWO, 'books'), out = path.join(TWO, 'index.html'), K = path.join(books, 'kolobok');
    fs.cpSync(path.join(ROOT, 'books'), books, { recursive: true }); fs.cpSync(path.join(ROOT, 'docs', 'primer'), books, { recursive: true });
    const build = () => { const x = spawnSync('python3', [path.join(__dirname, 'build.py'), '--books=' + books, '--out=' + out], { encoding: 'utf8' }); return [x.status, x.stdout]; };
    ok(build()[0] === 0, 'сборка прошла');
    const p = await open({ two: 1 }), n = await p.evaluate(() => window.__app.BOOKS.findIndex((b) => b.id === 'kolobok'));
    ok(n > 0 && await p.locator('.book, .bk').count() === await p.evaluate(() => window.__app.BOOKS.length), 'на полке — обе книги');
    await p.act('cont', '[data-book="kolobok"]'); await p.pick(1); await p.more(); await p.act('cq'); await p.pick(3); await p.act('peek');
    ok(await p.locator('#t1.mark').count() === 1, 'вопрос после главы и ссылка на тезис работают'); await p.act('back'); await p.act('cq-next'); await p.act('ch'); await p.more();
    ok(/Вопросы по главе/i.test(await p.text('#app')), 'глава без «Проверь себя» дочитана');
    await p.act('back'); await p.act('tab', '[data-tab="test"]'); await p.act('test-all'); await p.pick(0); await p.act('test-next'); await p.pick(0); await p.act('test-next');
    ok((await p.text('.score')) === '2 из 2', 'тест пройден'); await p.act('back'); await p.act('back'); await p.reload();
    ok(/прочитано/.test(await p.text('[data-book="kolobok"]')) && !/рочитан/.test(await p.text('[data-book="nekrasov"]')), 'прогресс у каждой книги свой');
    for (const x of await look(p)) ok(false, x); await p.screenshot({ path: path.join(OUT, 'two.png') }); await p.done();
    // пример в двух пересказах, без облака
    const v = await open({ two: 1 }); await v.act('book', '[data-book="repka"]'); await v.act('ver', '[data-ver="full"]'); await v.act('ch', '[data-ch="c0"]'); await v.pick(2); await v.more(); await v.pick(0); await v.more(); await v.act('ch');
    ok(/Почему помогла именно мышка/.test(await v.text('.disc')), 'книга в двух пересказах: чтение, угадайка, «К уроку»'); await v.act('back'); await v.act('tab', '[data-tab="test"]'); await v.act('test-all'); await v.pick(1); await v.act('peek');
    ok(eq(await v.locator('.th.mark').evaluateAll((l) => l.map((e) => e.id)), ['t2', 't3']), 'тест собрался сам, ссылка — на эпизод'); await v.act('back'); await v.act('test-next'); await v.act('back'); await v.act('tab', '[data-tab="read"]'); await v.act('reset'); await v.act('reset-yes');
    ok(await v.evaluate(() => { const x = window.__app.BOOK.repka; return !x.read.started() && x.quiz.fin(); }), '«Начать заново» без облака работает'); await v.done();
    const was = fs.readFileSync(out, 'utf8'), breaks = [
      ['test.txt', '[2 c1 т4]', '[3 c1 т4]', /test\.txt, строка \d+: номер 3/], ['test.txt', '[2 c1 т4]', '[2 c0 т4]', /тезис 4 не из главы c0/], ['test.txt', '- Волк\n', '', /вариантов 3/],
      ['read.txt', '+ Его положили', '- Его положили', /ровно один/], ['read.txt', '[c1]', '[c0]', /метка c0 уже занята/], ['read.txt', '**пригоршни две**', '**пригоршни две', /не закрыт/], ['book.txt', 'номер: 99', 'номер: 1', /встречается дважды/],
      ['../repka/read-short.txt', '- Жучка\n', '', /вариантов/], ['../repka/read-short.txt', '+ Мышка\n- Кошка', '- Кошка\n+ Мышка', /первым/], ['../repka/read-full.txt', '[c1]', '[c2]', /главы должны быть те же/], ['../repka/read-full.txt', 'большая-пребольшая}', 'большая-пребольшая', /не закрыта/], ['../repka/discuss.txt', '[c1]', '[c7]', /нет главы c7/], ['../repka/book.txt', 'full | Подробно |', 'full |', /пересказ пишется так/]];
    const bad = breaks.filter(([f, a, b, re]) => { const q = path.join(K, f), t = fs.readFileSync(q, 'utf8'); fs.writeFileSync(q, t.replace(a, b)); const [s, o] = build(); fs.writeFileSync(q, t); return !(t.includes(a) && s === 2 && re.test(o)); });
    ok(!bad.length && fs.readFileSync(out, 'utf8') === was, 'ошибки в текстах — сборка называет файл и причину, страницу не портит' + (bad.length ? ' — не поймано: ' + bad.map((x) => x[1]).join('; ') : ''));
  }
  ok(!errs.length, 'без ошибок и без запросов в сеть' + (errs.length ? ' — ' + [...new Set(errs)].slice(0, 4).join('; ') : ''));
  await browser.close(); server.close();
  console.log(fails ? `\nНе прошло: ${fails}` : '\nВсё прошло. Снимки — в .work/app/');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
