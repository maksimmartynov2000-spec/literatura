// Проверка облака на подставном сервере (tools/cloud-mock.js): вход, два устройства, записи прежних приложений,
// случаи, где легко потерять прогресс, выбор теста, обрывы связи, размер полной записи, книга в пересказах, обновление с версии 1. Настоящий сервер не трогает, коды — вымышленные.
//   node tools/cloud-check.js [only=2,5] [-v]     снимки — в .work/cloud/
// Прежних приложений больше нет, но их записи — в облаке и в браузерах учеников. tools/old-apps.json — образцы, снятые с самих приложений 26.12.2026
// (прогресс и код — вымышленные): что лежало в браузере и в облаке и что приложение при этом показывало. Образцы не менять и не удалять.
const { chromium } = require('playwright');
const { mock } = require('./cloud-mock.js');
const { execFileSync } = require('child_process');
const http = require('http'), fs = require('fs'), path = require('path'), zlib = require('zlib');
const ROOT = path.resolve(__dirname, '..'), WORK = path.join(ROOT, '.work', 'cloud');
fs.mkdirSync(WORK, { recursive: true });
const git = (...a) => execFileSync('git', a, { maxBuffer: 1e8, stdio: ['ignore', 'pipe', 'pipe'] });
const OLD = JSON.parse(fs.readFileSync(path.join(__dirname, 'old-apps.json'), 'utf8')), PAGE = fs.readFileSync(path.join(ROOT, 'index.html'));
let ONE = null; try { ONE = git('-C', ROOT, 'show', '6b6f632:index.html'); } catch (e) { /* история git не вся */ } // версия 1: с неё обновляются
let V3P = null; try { V3P = git('-C', ROOT, 'show', '453aca1:index.html'); } catch (e) { /* то же */ } // версия 3: глава открывалась кусками до вопроса
let V9P = null; try { V9P = git('-C', ROOT, 'show', 'f676cd8:index.html'); } catch (e) { /* то же */ } // версия 9: не знает тестов по частям
const was9 = (f) => { try { return git('-C', ROOT, 'show', 'f676cd8:' + f); } catch (e) { return null; } }; // тексты книг прежней версии
const server = http.createServer((q, r) => { const u = q.url.split('?')[0], f = u.startsWith('/lit/books-data/') && path.join(ROOT, u.slice(5)), p = /[?&]one/.test(q.url) ? ONE : /[?&]v3/.test(q.url) ? V3P : /[?&]v9/.test(q.url) ? V9P : u === '/lit/' ? PAGE : f && fs.existsSync(f) ? fs.readFileSync(f) : f ? was9(u.slice(5)) : null; r.writeHead(p ? 200 : 404, { 'Content-Type': f ? 'application/json' : 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }); r.end(p); });
const A = 'TEST-2222', B = 'TEST-3333', OFF = 'TEST-4444', LIM = 3600, nap = (ms) => new Promise((r) => setTimeout(r, ms));
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
let fails = 0;

(async () => {
  await new Promise((a) => server.listen(0, '127.0.0.1', a));
  const org = `http://127.0.0.1:${server.address().port}`, br = await chromium.launch();
  const srv = () => mock({ codes: [A, B], off: [OFF], apps: ['nkz', 'nkt', 'chd', 'oid', 'bsp', 'obl', 'ion', 'cvf', 'lvs', 'plt', 'grz', 'pin', 'vim'], max: { nkz: 4000, nkt: 4000, chd: 10000, oid: 10000, bsp: 10000, obl: 10000, ion: 10000, cvf: 10000, lvs: 10000, plt: 10000, grz: 10000, pin: 10000, vim: 20000 } });
  const rec = (S, app, code = A) => { const d = S.db[code + '/' + app]; return d ? JSON.parse(zlib.inflateSync(Buffer.from(d.data, 'base64url')).toString()) : null; };
  // записать в облако так, как записало бы другое устройство; edit — поменять то, что там лежит
  const put = (S, app, x, code = A) => { const k = code + '/' + app; S.db[k] = { rev: ((S.db[k] || {}).rev || 0) + 1, data: zlib.deflateSync(JSON.stringify(x)).toString('base64url') }; };
  const edit = (S, app, f) => { const d = rec(S, app); f(d); put(S, app, d); };
  // вид записей: такими их писали и читали прежние приложения. Лишнее поле или другой тип — ошибка
  const isI = (x, hi = 1e15) => Number.isInteger(x) && x >= 0 && x <= hi, all = (x, f) => !!x && typeof x === 'object' && Object.entries(x).every(([k, v]) => f(v, k)), keysIn = (x, ...k) => Object.keys(x).every((y) => k.includes(y));
  const pairs = (x, hi) => all(x, (v) => Array.isArray(v) && v.length === 2 && isI(v[0], hi) && isI(v[1]));
  const isRun = (q) => keysIn(q, 'id', 'list', 'i', 'ord', 'ans', 'at', 'done', 'full') && isI(q.id) && isI(q.i, q.list.length - 1) && q.list.every((k) => isI(k, 999)) && typeof q.done === 'boolean' && all(q.ans, (v) => isI(v, 3)) && all(q.at, (v) => isI(v)) && all(q.ord, (v) => eq(v.slice().sort(), [0, 1, 2, 3]));
  const isPart = (q) => isRun(q) && (!q.full || (q.full.length === 3 && q.full.every((v) => isI(v, 999)) && q.full[0] <= q.full[1] && q.full[2] <= 1));
  const SHAPE = {
    nkz: (d) => eq(Object.keys(d).sort(), ['a', 'r', 'v', 'z']) && d.v === 1 && isI(d.z) && pairs(d.r, 9999) && pairs(d.a, 3),
    nkt: (d) => keysIn(d, 'v', 'q', 'g') && d.v === 1 && (d.q === null || isRun(d.q)) && (!d.g || (keysIn(d.g, 'z', 'r', 'a') && isI(d.g.z) && pairs(d.g.a, 3))),
    chd: (d) => keysIn(d, 'v', 't', 'q', 's') && d.v === 1 && (!d.s || all(d.s, (x) => all(x, isPart))) && all(d.t, (x) => keysIn(x, 'z', 'r', 'a', 'f', 'p') && isI(x.z) && all(x.r, (v) => isI(v, 9999)) && all(x.a, (v) => /^[0-3][0-9a-z]{1,8}$/.test(v)) && Array.isArray(x.f) && x.f.every((v) => typeof v === 'string') && (!x.p || (typeof x.p[0] === 'string' && isI(x.p[1]) && isI(x.p[2]) && x.p.length === 3))) && (!d.q || all(d.q, (q) => isRun(q) && !q.full))
  };
  for (const [app, d] of [['nkz', OLD.nekrasov['в облаке'].nkz], ['nkt', OLD.nekrasov['в облаке'].nkt], ['chd', OLD['chto-delat']['в облаке'].chd]]) if (!SHAPE[app](d)) { console.log('Проверка вида записи ' + app + ' не узнаёт образец'); fails++; }
  // устройство. ctx — открыть в том же браузере, skew — на сколько мс врут часы, keys — что в браузере уже лежит
  const dev = async (S, o = {}) => {
    const ctx = o.ctx || await br.newContext({ viewport: { width: 393, height: 852 }, colorScheme: o.dark ? 'dark' : 'light', hasTouch: true, serviceWorkers: 'block', reducedMotion: 'reduce' });
    if (!o.ctx) {
      await S.route(ctx);
      await ctx.addInitScript((ms) => {
        window.__NOSPLASH = window.__NOECHO = window.__CHD_NOSPLASH = window.__CHD_NOECHO = true; window.__skew = ms;
        const n = Date.now; Date.now = () => n() + window.__skew;
        try { sessionStorage.setItem('app-' + location.pathname.replace(/[^a-z0-9]+/gi, '-') + ':splash', '1'); } catch (e) { /* нет */ }
      }, o.skew || 0);
    }
    const p = await ctx.newPage(); p.setDefaultTimeout(6000); p.errs = []; p.on('pageerror', (e) => p.errs.push(String(e)));
    p.lay = async (x) => { await p.goto(org + '/pusto'); await p.evaluate((m) => { for (const k in m) localStorage.setItem(k, JSON.stringify(m[k])); }, x); };
    p.start = async () => { await p.goto(org + '/lit/?app-v=1' + (o.one ? '&one' : o.v3 ? '&v3' : o.v9 ? '&v9' : '')); await p.texts(); await nap(200); };
    p.texts = () => p.evaluate(async () => { const T = window.__app.TEXT; if (T) await Promise.all(window.__app.BOOKS.map((b) => T.need(b.id))); }); // как тексты загружаются, проверяет app-check
    const again = p.reload.bind(p); p.reload = async () => { await again(); await p.texts(); };
    if (o.keys) await p.lay(o.keys);
    await p.start();
    return p;
  };
  const login = (p, code = A, sure = false) => p.evaluate(([c, s]) => window.__app.CLOUD.login(c, s), [code, sure]);
  // синхронизация без минутного ожидания: сначала прочитать, потом записать своё
  const sync = (p) => p.evaluate(async () => {
    for (let k = 0; k < 2; k++) for (const x of window.__app.CLOUDS) {
      const s = x.get('cloud', null); if (s && s.w) { s.w = 0; x.set('cloud', s); }
      await x.c.sync({ read: 1 });
    }
  });
  const state = (p) => p.evaluate(() => window.__app.CLOUD.state.join());
  const read = (p, ch, times = 99) => p.evaluate(([id, n]) => { const R = window.__app.BOOK.nekrasov.read, c = R.CH[R.idx[id]]; while (n-- && !R.done(c)) { const q = R.pending(c); if (q) R.answer(q.id, q.good); else R.more(c); } }, [ch, times]);
  const chq = (p, m) => p.evaluate((x) => { for (const k in x) window.__app.BOOK.nekrasov.quiz.chAnswer(+k, x[k]); }, m);
  const quiz = (p, n, o = 0, start = true) => p.evaluate(([c, v, s]) => { const Z = window.__app.BOOK.nekrasov.quiz; if (s) Z.start(Z.Q.map((q, k) => k)); for (let j = 0; j < c; j++) { if (Z.st.ans[Z.cur] !== undefined) Z.next(); Z.order(Z.cur); Z.answer(v); } }, [n, o, start]);
  const got = (p) => p.evaluate(() => { const x = window.__app.BOOK.nekrasov, Z = x.quiz, G = {}; for (let k = 0; k < 100; k++) if (Z.chAns(k) !== undefined) G[k] = Z.chAns(k); return { rev: x.read.S().rev, ans: x.read.S().ans, g: G, st: Z.st, done: x.read.count() }; });
  const n = (x) => (x && x.st ? Object.keys(x.st.ans).length : 0);
  // «Продолжить» на полке есть только у начатых книг: у остальных — через страницу книги
  const act = async (p, a, more = '') => {
    if (a === 'cont' && !await p.locator(`[data-a="cont"]${more}`).count()) { await p.locator(`[data-a="book"]${more}`).first().click(); more = ''; }
    await p.locator(`[data-a="${a}"]${more}`).first().click();
  };
  const shot = (p, name) => p.screenshot({ path: path.join(WORK, name + '.png'), fullPage: true });

  const ONLY = (process.argv.find((a) => a.startsWith('only=')) || '').slice(5).split(',').filter(Boolean), V = process.argv.includes('-v'), parts = [];
  const part = (name, fn) => { if (!ONLY.length || ONLY.includes(name.split('.')[0])) parts.push([name, fn]); };

  part('1. Без кода и вход', async (ok, D) => {
    const S = srv(), p = await D(S);
    await read(p, 'c0'); await chq(p, { 0: 0, 1: 2 }); await quiz(p, 3); await p.evaluate(() => window.dispatchEvent(new Event('online'))); await nap(300);
    ok(!S.log.length && await p.evaluate(() => !Object.keys(localStorage).some((k) => /:c:/.test(k))), 'без кода — ни запросов, ни следов облака на устройстве');
    ok(await login(p, 'TEST-22') === 'form' && !S.log.length, 'неполный код в сеть не уходит');
    ok(await login(p, 'TEST-9999') === 'code' && await login(p, OFF) === 'off', 'чужой и отключённый код не подходят');
    S.fail = 'net'; ok(await login(p) === 'net' && !await p.evaluate(() => window.__app.CLOUD.on()), 'нет связи — не вошли'); S.fail = null;
    await p.reload(); await p.fill('.cl-in', 'test 2222'); await p.locator('.cl-f button').click(); await p.waitForSelector('#cl', { state: 'detached' }); await act(p, 'settings');
    ok(await state(p) === 'ok,ok' && /Прогресс сохраняется/.test(await p.textContent('#cl-set .cl-st')), 'ввели код в поле — «Прогресс сохраняется»'); await act(p, 'close');
    const r = rec(S, 'nkz'), t = rec(S, 'nkt');
    ok(r.v === 1 && r.r.c0[0] > 9 && eq(Object.keys(r).sort(), ['a', 'r', 'v', 'z']), 'чтение — в nkz, вид записи прежний');
    ok(t.v === 1 && Object.keys(t.q.ans).length === 3 && t.g.a[1][0] === 2 && eq(Object.keys(t).sort(), ['g', 'q', 'v']) && !('g' in t.q), 'тест — в nkt, ответы после глав — рядом с q');
    await p.reload(); await nap(500); ok(await state(p) === 'ok,ok', 'после перезапуска вход прежний');
    const w = S.writes().length; for (let k = 0; k < 3; k++) await sync(p); ok(S.writes().length === w, 'нового нет — лишних записей нет');
    ok(S.log.every((x) => x.method === 'POST' && x.type.startsWith('text/plain')), 'запросы по правилам сервера');
  });

  part('2. Два устройства с новым приложением', async (ok, D) => {
    const S = srv(), a = await D(S), b = await D(S);
    await read(a, 'c0'); await chq(a, { 0: 1, 5: 0 }); await quiz(a, 4); await login(a);
    await read(b, 'c1'); await chq(b, { 7: 3 }); ok(await login(b) === '', 'вошли на втором'); await sync(a);
    const x = await got(a), y = await got(b);
    ok(eq(x.g, { 0: 1, 5: 0, 7: 3 }) && eq(y.g, x.g) && x.done === 2 && y.done === 2 && n(y) === 4, 'чтение, ответы после глав и тест сложились на обоих');
    await quiz(b, 3, 0, false); await sync(b); await quiz(a, 2, 1, false); await sync(a); await sync(b);
    ok(n(await got(a)) === n(await got(b)) && eq((await got(a)).st.ans, (await got(b)).st.ans), 'одно прохождение с двух устройств — ответы одинаковы');
    await chq(a, { 9: 0 }); await nap(1100); await chq(b, { 9: 2 }); await sync(b); await sync(a); await sync(b);
    ok((await got(a)).g[9] === 2 && (await got(b)).g[9] === 2, 'на вопрос после главы ответили по-разному — на обоих последний');
    const w = S.writes().length; for (let k = 0; k < 2; k++) { await sync(a); await sync(b); } ok(S.writes().length === w, 'устройства не перетягивают запись друг у друга');
    // место под руками
    await act(a, 'cont'); await a.evaluate(() => window.scrollTo(0, 300)); await nap(600); const at = await a.evaluate(() => [window.__app.UI.ch, scrollY]);
    await read(b, 'c4'); await sync(b); await sync(a); await nap(200);
    ok(eq(at, await a.evaluate(() => [window.__app.UI.ch, scrollY])) && (await got(a)).done === 3, 'пришло новое — экран и место те же');
    await a.evaluate(() => window.__app.BOOK.nekrasov.read.reset()); await sync(a); await sync(b);
    const z = await got(b); ok(eq(z.rev, {}) && eq(z.ans, {}) && z.g[0] === 1 && n(z) > 4, '«начать чтение заново» — на обоих; тест и ответы после глав целы');
    await a.evaluate(() => window.__app.BOOK.nekrasov.quiz.chReset()); await sync(a); await sync(b); await sync(a);
    ok(eq((await got(b)).g, {}) && eq((await got(a)).g, {}) && n(await got(b)) > 4, 'сброс ответов после глав — на обоих, общий тест цел');
  });

  part('3. Записи прежних приложений в облаке', async (ok, D) => {
    const S = srv(), O = OLD.nekrasov['в облаке']; put(S, 'nkz', O.nkz); put(S, 'nkt', O.nkt);
    const p = await D(S); ok(await login(p) === '', 'ввели прежний код');
    let x = await got(p); ok(eq(x.rev, O['чтение'].rev) && eq(x.ans, O['чтение'].ans), 'виден прогресс прежнего чтения'); ok(eq(x.st.ans, O['тест'].ans) && x.st.id === O['тест'].id && !x.st.done, 'прохождение теста — то же самое');
    // новое поверх прежнего
    await chq(p, { 3: 0, 40: 2, 99: 1 }); await read(p, 'c1'); await quiz(p, 4, 1, false); await sync(p); let z = rec(S, 'nkz'), t = rec(S, 'nkt');
    ok(SHAPE.nkz(z) && SHAPE.nkt(t), 'вид записей прежний'); ok(eq(z.r.c0, O.nkz.r.c0) && eq(z.r.c2, O.nkz.r.c2) && z.r.c1[0] > 5, 'прочитанное раньше цело, новое добавилось');
    ok(t.q.id === O.nkt.q.id && Object.keys(O.nkt.q.ans).every((k) => t.q.ans[k] === O.nkt.q.ans[k] && eq(t.q.ord[k], O.nkt.q.ord[k])) && Object.keys(t.q.ans).length === 10, 'ответы прежнего теста целы, новые добавились');
    // прежний тест записал поверх нового: g он не знает, но сохраняет
    const more = (q, k, o) => { for (let j = 0; j < k; j++) { const m = Object.keys(q.ans).length; q.ans[m] = o; q.ord[m] = [2, 0, 1, 3]; q.at[m] = Math.round((Date.now() - q.id) / 1000); q.i = m; } };
    edit(S, 'nkt', (d) => more(d.q, 5, 0)); await sync(p); x = await got(p); ok(eq(x.g, { 3: 0, 40: 2, 99: 1 }) && n(x) === 15, 'ответили в прежнем тесте — в новом они есть, ответы после глав на месте');
    const q = await D(S); await login(q); ok(eq((await got(q)).g, { 3: 0, 40: 2, 99: 1 }) && n(await got(q)) === 15, 'чистое третье устройство получает всё');
    edit(S, 'nkt', (d) => { d.q = Object.assign({}, O.nkt.q, { id: Date.now(), i: 0, ord: {}, ans: {}, at: {} }); more(d.q, 1, 1); }); await sync(p);
    x = await got(p); ok(n(x) === 1 && x.st.ans[0] === 1 && eq(x.g, { 3: 0, 40: 2, 99: 1 }), 'тест начали заново в прежнем — в новом тоже, ответы после глав целы');
    await p.evaluate(() => window.__app.BOOK.nekrasov.read.reset()); await sync(p); z = rec(S, 'nkz'); ok(eq(z.r, {}) && z.z > O.nkz.r.c2[1] && SHAPE.nkz(z), 'чтение начали заново — в записи время сброса, прежнего в ней нет');
    edit(S, 'nkz', (d) => { d.r.c3 = [5, d.z + 2]; }); await sync(p); ok(eq((await got(p)).rev, { c3: 5 }), 'и дальше идут вместе');
    const w = S.writes().length; for (let k = 0; k < 2; k++) for (const d of [p, q]) await sync(d);
    const w2 = S.writes().length; for (const d of [p, q]) await sync(d); ok(S.writes().length === w2 && w2 - w <= 3, 'устройства не перетягивают записи друг у друга');
  });

  part('4. Где легко потерять прогресс', async (ok, D) => {
    { // сбросили без кода, потом вошли тем же кодом
      const S = srv(), p = await D(S); await read(p, 'c0'); await chq(p, { 1: 0 }); await quiz(p, 5); await login(p);
      await p.evaluate(() => { const x = window.__app.BOOK.nekrasov; window.__app.CLOUD.out(); x.read.reset(); x.quiz.chReset(); x.quiz.start(x.quiz.Q.map((q, k) => k)); });
      ok((await got(p)).done === 0, 'без кода сбросили'); await login(p); await sync(p);
      const x = await got(p); ok(x.done === 1 && x.g[1] === 0 && n(x) === 5 && Object.keys(rec(S, 'nkt').q.ans).length === 5, 'сброс без кода, потом тот же код — прогресс из облака вернулся, в облаке ничего не стёрлось');
    }
    { // начали без кода; код когда-то сбрасывали
      const S = srv(), a = await D(S), b = await D(S); await login(a); await read(b, 'c0'); await chq(b, { 2: 3 }); await nap(1100);
      await read(a, 'c1'); await a.evaluate(() => { const x = window.__app.BOOK.nekrasov; x.read.reset(); x.quiz.chReset(); }); await read(a, 'c4'); await sync(a);
      await login(b); await sync(a); const x = await got(a), y = await got(b);
      ok(y.done === 2 && x.done === 2 && x.g[2] === 3 && y.g[2] === 3, 'начали без кода, потом первый вход — прогресс устройства добавился, хотя код раньше сбрасывали');
    }
    { // на втором устройстве открыт старый вопрос
      const S = srv(), a = await D(S), b = await D(S); await quiz(a, 3); await login(a); await login(b); await sync(a); await sync(b);
      await act(b, 'book'); await act(b, 'tab', '[data-tab="test"]'); await act(b, 'test-go'); const at = await b.textContent('.q-t');
      await a.evaluate(() => { const Z = window.__app.BOOK.nekrasov.quiz; Z.next(); Z.order(Z.cur); Z.answer(0); Z.next(); Z.order(Z.cur); Z.answer(1); }); await sync(a);
      await sync(b); ok(await b.textContent('.q-t') !== at, 'открытый вопрос решили на другом устройстве — сразу следующий');
      await b.locator('.opt[data-o="0"]').click(); await quiz(a, 2); await sync(a); await sync(b); await act(b, 'test-next');
      const x = await got(b); ok(n(x) === 2 && x.st.id === (await got(a)).st.id, 'там начали заново — «Дальше» продолжает новое прохождение, оно не затёрто');
      await sync(b); await sync(a); ok(n(await got(a)) === 2, 'и на первом новое прохождение цело');
      // открыта глава, а чтение сбросили с другого
      await read(a, 'c4', 1); await sync(a); await sync(b); await act(b, 'back'); await act(b, 'tab', '[data-tab="read"]'); await act(b, 'ch', '[data-ch="c4"]');
      await a.evaluate(() => window.__app.BOOK.nekrasov.read.reset()); await sync(a); await sync(b); await nap(200);
      ok(await b.evaluate(() => window.__app.UI.view) === 'read' && await b.locator('.th').count() > 0, 'чтение сбросили с другого устройства — открытая глава не опустела');
    }
    for (const [skew, name] of [[-864e5, 'отстают на сутки'], [864e5, 'спешат на сутки']]) {
      const S = srv(), a = await D(S), b = await D(S, { skew }); await login(a); await login(b);
      await read(a, 'c0'); await chq(a, { 0: 0 }); await quiz(a, 2); await sync(a); await sync(b);
      await b.evaluate(() => { const x = window.__app.BOOK.nekrasov; x.read.reset(); x.quiz.chReset(); }); await sync(b); await sync(a);
      const c = await got(a); await read(a, 'c1'); await chq(a, { 5: 1 }); await quiz(a, 3); await sync(a); await sync(b); await read(b, 'c4'); await chq(b, { 5: 0 }); await quiz(b, 1); await sync(b); await sync(a);
      const x = await got(a), y = await got(b);
      ok(eq(c.rev, {}) && x.done === 2 && y.done === 2 && x.g[5] === 0 && y.g[5] === 0 && n(x) === 1 && n(y) === 1, `часы второго ${name}: сброс дошёл, новое после него не пропало, «заново» — последнее`);
    }
  });

  part('5. Какой тест продолжить', async (ok, D) => {
    for (const there of [true, false]) {
      const S = srv(), a = await D(S), b = await D(S, { dark: there }); await quiz(a, 7); await login(a); await quiz(b, 3); await read(b, 'c0'); await chq(b, { 1: 1 }); await login(b); await nap(200);
      ok(await state(b) === 'pick,wait' && await b.locator('[data-a="pick"]').count() === 2, 'и тут и там начат тест — спросили'); if (there) await shot(b, 'vybor');
      await sync(b); ok(Object.keys(rec(S, 'nkt').q.ans).length === 7 && rec(S, 'nkt').g.a[1][0] === 1 && rec(S, 'nkz').r.c0, 'пока не выбрали, тест в облаке не тронут, остальное уже сохранено');
      await b.reload(); await nap(400); ok(await b.locator('[data-a="pick"]').count() === 2, 'закрыли и открыли — вопрос на месте');
      await b.locator(`[data-a="pick"][data-there="${there ? 1 : ''}"]`).click(); await nap(200); await sync(b); await sync(a);
      const want = there ? 7 : 3; ok(n(await got(b)) === want && n(await got(a)) === want && Object.keys(rec(S, 'nkt').q.ans).length === want && await state(b) === 'ok,ok', `выбрали ${there ? 'облачный' : 'здешний'} — он на обоих`);
    }
    const S = srv(), a = await D(S), b = await D(S); await quiz(a, 7); await login(a); await login(b); ok(n(await got(b)) === 7 && await state(b) === 'ok,ok', 'здесь теста нет — взяли облачный без вопросов');
  });

  part('6. Отключить код, другой код', async (ok, D) => {
    const S = srv(), p = await D(S); await login(p); await read(p, 'c0'); await sync(p);
    await p.reload(); await nap(300); await act(p, 'settings'); await p.locator('text=Отключить код').first().click(); await shot(p, 'otklyuchit'); await p.evaluate(() => window.__app.CLOUD.out()); const w = S.log.length;
    await read(p, 'c1'); await nap(1800); ok(S.log.length === w && (await got(p)).done === 2, 'отключили — прогресс на месте, запросов нет');
    ok(await login(p, B) === 'other' && !S.db[B + '/nkz'], 'другой код — сначала переспросили'); ok(await login(p, B, true) === '' && Object.keys(rec(S, 'nkz', B).r).length === 2, 'подтвердили — прогресс добавился к нему');
    ok(Object.keys(rec(S, 'nkz').r).length === 1, 'запись прежнего кода не тронута');
  });

  part('7. Обрывы связи', async (ok, D) => {
    const S = srv(), a = await D(S); await quiz(a, 4); await read(a, 'c0'); await login(a);
    const b = await D(S); S.fail = (r) => (r.app === 'nkt' ? 'net' : null); ok(await login(b) === '' && (await got(b)).done === 1, 'связь пропала между записями — вошли, чтение есть'); await nap(200);
    ok(/wait/.test(await state(b)), 'карточка говорит, что ещё не всё сохранено'); S.fail = null; await sync(b); ok(n(await got(b)) === 4 && await state(b) === 'ok,ok', 'связь вернулась — тест пришёл сам');
    await quiz(b, 2, 0, false); await chq(b, { 8: 1 }); let once = true; S.fail = (r) => (r.write && r.app === 'nkt' && once ? ((once = false), 'lost') : null); await sync(b); S.fail = null; await sync(b); await sync(a);
    ok(n(await got(a)) === 6 && (await got(a)).g[8] === 1, 'ответ сервера потерялся — ничего не пропало и не задвоилось');
    for (const f of ['net', 'html', 'busy', 'often']) { S.fail = f; await chq(b, { 10: 2 }); await sync(b); ok((await got(b)).g[10] === 2 && /wait/.test(await state(b)), `«${f}» — на устройстве сохранено, отправит позже`); S.fail = null; await b.evaluate(() => window.__app.CLOUDS.forEach((x) => { const s = x.get('cloud', {}); s.e = ''; x.set('cloud', s); })); await sync(b); }
    S.db[A + '/nkt'] = { rev: S.db[A + '/nkt'].rev + 1, data: zlib.deflateSync('{"v":2,"q":null}').toString('base64url') }; await chq(b, { 11: 0 }); await sync(b);
    ok(await state(b) === 'new,bad' && rec(S, 'nkt').v === 2, 'запись из более новой версии не затирается, об этом сказано');
  });

  // ---------- книга в нескольких пересказах ----------
  const V3 = ['short', 'mid', 'full'];
  // книги с пересказами: папка, запись в облаке, [тезисы, вопросы в чтении вместе с угадайками, вопросы теста] по текстам
  const FULL = fs.readdirSync(path.join(ROOT, 'books')).filter((d) => fs.existsSync(path.join(ROOT, 'books', d, 'read-short.txt'))).map((d) => {
    const f = (n) => fs.readFileSync(path.join(ROOT, 'books', d, n), 'utf8').split('\n').map((x) => x.trim()).filter((x) => x && !x.startsWith('//'));
    const vs = V3.filter((v) => fs.existsSync(path.join(ROOT, 'books', d, `read-${v}.txt`))), want = vs.map((v) => { const l = f(`read-${v}.txt`); return [l.filter((x) => !/^([#?=]|[+-] )/.test(x)).length, l.filter((x) => x[0] === '?').length, l.filter((x) => /^\? /.test(x)).length]; });
    return [d, f('book.txt').find((x) => x.startsWith('облако:')).split(':')[1].trim(), want, vs];
  });
  // прочитать главу пересказа; good(номер вопроса) — какой вариант выбрать; times — сколько раз «Дальше»
  const vRead = (p, v, ch, o = 0, times = 999) => p.evaluate(([id, h, a, m]) => { const R = window.__app.BOOK['chto-delat'].vers[id].read, c = R.CH[R.idx[h]]; while (m-- && !R.done(c)) { const q = R.pending(c); if (q) R.answer(q.id, a); else R.more(c); } }, [v, ch, o, times]);
  const vQuiz = (p, v, k, o = 0, start = true) => p.evaluate(([id, m, a, s]) => { const Z = window.__app.BOOK['chto-delat'].vers[id].quiz; if (s) Z.start(Z.Q.map((q, j) => j)); while (m--) { if (Z.st.ans[Z.cur] !== undefined) Z.next(); Z.order(Z.cur); Z.answer(a); } }, [v, k, o, start]);
  const vReset = (p, v) => p.evaluate((id) => window.__app.BOOK['chto-delat'].vers[id].read.reset(), v);
  const sort = (x) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.keys(x).sort().map((k) => [k, sort(x[k])])) : x);
  const srt = (o) => Object.fromEntries(Object.entries(o || {}).sort(([x], [y]) => (x < y ? -1 : 1)));
  // чтение в том же виде, что в old-apps.json («видно»): { пересказ: { r: открыто тезисов, a: ответы, f: исправленные, p: место } }, и ещё тест: q, id
  const vGot = async (p, bk = 'chto-delat') => {
    const x = await p.evaluate((k0) => {
      const X = window.__app.BOOK[k0], out = {};
      for (const v of ['short', 'mid', 'full'].filter((n) => X.vers[n])) {
        const { read: R, quiz: Z, key } = X.vers[v], S = R.S(), pos = window.__app.store.get(key + 'pos', null);
        out[v] = { r: Object.fromEntries(R.CH.filter((c) => S.rev[c.id]).map((c) => [c.id, c.items.slice(0, S.rev[c.id]).filter((i) => i.k === 't').length])), a: S.ans, f: Object.keys(S.fix).sort(), p: pos && pos.k ? [pos.ch, pos.k] : null, q: Z.st ? Z.st.ans : {}, id: Z.st && Z.st.id };
      }
      return out;
    }, bk);
    for (const v in x) { x[v].r = srt(x[v].r); x[v].a = srt(x[v].a); }
    return x;
  };
  const only = (x, ...k) => Object.fromEntries(V3.filter((v) => x[v]).map((v) => [v, k.map((f) => x[v][f])]));
  const none = (x) => eq(x.r, {}) && eq(x.a, {});
  part('11. Пересказы: два устройства', async (ok, D) => {
    const S = srv(), a = await D(S), b = await D(S);
    await vRead(a, 'short', 'G1'); await vRead(a, 'full', 'G1', 1, 6); await vQuiz(a, 'short', 3); ok(!S.log.length, 'без кода запросов нет'); await login(a);
    await vRead(b, 'short', 'G2', 2); await vRead(b, 'mid', 'P2'); await vQuiz(b, 'mid', 5, 1); ok(await login(b) === '', 'вошли на втором'); await sync(a); await sync(b);
    let x = await vGot(a), y = await vGot(b);
    ok(eq(only(x, 'r', 'a', 'q'), only(y, 'r', 'a', 'q')) && x.short.r.G1 && x.short.r.G2 && x.full.r.G1 && x.mid.r.P2 && n({ st: { ans: x.short.q } }) === 3 && n({ st: { ans: x.mid.q } }) === 5, 'чтение, ответы и тесты всех пересказов сложились на обоих');
    const d = rec(S, 'chd'); ok(d.v === 1 && eq(Object.keys(d).sort(), ['q', 't', 'v']) && eq(Object.keys(d.t.short).sort(), ['a', 'f', 'r', 'z']) && eq(Object.keys(d.q), ['mid', 'short']), 'вид записи прежний, тест — новым полем верхнего уровня');
    const w = S.writes().length; for (let k = 0; k < 2; k++) { await sync(a); await sync(b); } ok(S.writes().length === w, 'нового нет — записей нет');
    // начать заново один пересказ
    const keepA = only(x, 'q'), others = [x.mid, x.full].map((z) => [z.r, z.a]);
    await vReset(a, 'short'); await sync(a); await sync(b); await sync(a); await sync(b); x = await vGot(a); y = await vGot(b);
    ok(none(x.short) && none(y.short) && eq([x.mid, x.full].map((z) => [z.r, z.a]), others) && eq([y.mid, y.full].map((z) => [z.r, z.a]), others), '«Кратко» начали заново — на обоих, «Средне» и «Подробно» целы');
    ok(eq(only(x, 'q'), keepA) && eq(only(y, 'q'), keepA), 'тесты при этом не тронуты');
    // второе устройство было без связи: читало дальше, а там сбросили
    S.fail = (q) => (q.device === S.devB ? 'net' : null); S.devB = await b.evaluate(() => window.__app.store.get('c:chd:dev', '')); await vRead(b, 'mid', 'G3', 0, 3); await vRead(b, 'full', 'G4', 0, 2);
    await vReset(a, 'mid'); await sync(a); S.fail = null; await sync(b); await sync(a); x = await vGot(a); y = await vGot(b);
    ok(none(x.mid) && none(y.mid) && x.full.r.G4 && y.full.r.G4, 'сбросили, пока второе было без связи, — стёртое не вернулось, другой пересказ с него дошёл');
    await vRead(b, 'mid', 'G1', 0, 2); await sync(b); await sync(a); x = await vGot(a); ok(x.mid.r.G1 > 0 && eq(x.mid, (await vGot(b)).mid), 'после сброса дальше идут вместе');
    // место чтения: последнее; под руками не листаем, а предлагаем
    await vRead(a, 'full', 'G2'); await sync(a); await sync(b); await act(a, 'book', '[data-book="chto-delat"]'); await act(a, 'ver', '[data-ver="full"]'); await act(a, 'ch', '[data-ch="G2"]'); await nap(500);
    await act(b, 'book', '[data-book="chto-delat"]'); await act(b, 'ver', '[data-ver="full"]'); await act(b, 'ch', '[data-ch="G2"]'); await nap(1200); const at = await b.evaluate(() => scrollY);
    await a.evaluate(() => { const e = document.querySelectorAll('.feed .th')[30]; window.scrollTo(0, e.getBoundingClientRect().top + scrollY - 40); }); await nap(900); await sync(a); await sync(b); await nap(200);
    ok(await b.evaluate(() => scrollY) === at && await b.locator('.offer').count() === 1, 'на другом дочитали дальше — экран стоит, под шапкой предложение перейти'); await b.screenshot({ path: path.join(WORK, 'dalshe.png') });
    await act(b, 'offer-go'); await nap(500); ok(eq((await vGot(b)).full.p, (await vGot(a)).full.p) && await b.locator('.offer').count() === 0, '«Перейти» — тот же тезис'); await b.reload(); await nap(300); ok(eq((await vGot(b)).full.p, (await vGot(a)).full.p), 'закрыли и открыли — место то же');
  });

  part('12. Запись прежнего приложения с пересказами', async (ok, D) => {
    const S = srv(), O = OLD['chto-delat']['в облаке'], was = O['видно'], t0 = O.chd.t; put(S, 'chd', O.chd); const p = await D(S); ok(await login(p) === '', 'ввели прежний код');
    let x = await vGot(p); ok(eq(only(x, 'r', 'a', 'f', 'p'), only(was, 'r', 'a', 'f', 'p')), 'виден весь прогресс прежнего: главы, ответы, места чтения');
    await vQuiz(p, 'short', 4, 1); await vQuiz(p, 'full', 9); await vRead(p, 'mid', 'G2', 0, 8); await vRead(p, 'short', 'G2'); await sync(p); let d = rec(S, 'chd');
    ok(SHAPE.chd(d), 'вид записи прежний'); ok(V3.every((v) => Object.keys(t0[v].r).every((c) => d.t[v].r[c] >= t0[v].r[c]) && Object.keys(t0[v].a).every((q) => d.t[v].a[q] === t0[v].a[q])) && d.t.mid.r.G2 > 0 && d.t.short.r.G2 > 0, 'прежнее в записи цело до знака, новое добавилось');
    // прежнее записало поверх: q верхнего уровня оно не знает, но сохраняет
    const s36 = () => Math.floor(Date.now() / 1000 + 2).toString(36); edit(S, 'chd', (y) => { y.t.short.r.G3 = 4; y.t.full.a[Object.keys(t0.full.a)[0]] = '1' + s36(); y.t.short.p = ['G3', 12, Math.floor(Date.now() / 1000) + 2]; });
    await sync(p); x = await vGot(p); ok(x.short.r.G3 === 4 && x.full.a[Object.keys(t0.full.a)[0]] === 1 && eq(x.short.p, ['G3', 12]) && Object.keys(x.full.q).length === 9 && Object.keys(x.short.q).length === 4, 'прочитали в прежнем — в новом чтение, ответ и место пришли, тест на месте');
    const bad = await p.evaluate(() => { const X = window.__app.BOOK['chto-delat'].vers.mid, id = X.quiz.Q.find((t) => X.read.S().ans[t.id] > 0).id; X.read.fixed(id); return id; }); await sync(p); ok(rec(S, 'chd').t.mid.f.includes(bad), 'исправленная ошибка — в записи');
    await vReset(p, 'mid'); await sync(p); d = rec(S, 'chd'); ok(d.t.mid.z === t0.mid.z + 1 && eq(d.t.mid.r, {}) && eq(d.t.mid.a, {}) && d.t.short.r.G1 && d.t.full.r.P1 && SHAPE.chd(d), '«Средне» начали заново — в записи это видно, остальное цело');
    edit(S, 'chd', (y) => { y.t.mid.r.G1 = 3; }); await sync(p); ok((await vGot(p)).mid.r.G1 === 3, 'и дальше идут вместе');
    edit(S, 'chd', (y) => { y.t.full = { z: y.t.full.z + 1, r: {}, a: {}, f: [] }; }); await sync(p); x = await vGot(p); ok(none(x.full) && !none(x.short) && Object.keys(x.full.q).length === 9, '«Подробно» начали заново в прежнем — в новом тоже, тест и «Кратко» целы');
    const w = S.writes().length; for (let k = 0; k < 3; k++) await sync(p); ok(S.writes().length - w <= 1, 'лишних записей нет');
  });

  part('13. Прежнее приложение с пересказами в том же браузере', async (ok, D) => {
    const O = OLD['chto-delat'], a = O['на устройстве'], b = O['на устройстве, позже'], c = O['на устройстве, с кодом и сбросом'], S = srv(), p = await D(S, { keys: a['ключи'] }); let x = await vGot(p);
    const raw = () => p.evaluate(() => Object.fromEntries(Object.keys(localStorage).filter((k) => k.startsWith('chd:')).map((k) => [k, JSON.parse(localStorage.getItem(k))]))), sameAs = async (y) => eq(srt(await raw()), srt(y));
    ok(eq(only(x, 'r', 'a', 'f', 'p'), only(a['видно'], 'r', 'a', 'f', 'p')) && !S.log.length, 'прогресс подхватился без кода: главы, ответы, места'); ok(await sameAs(a['ключи']), 'записи прежнего приложения не тронуты'); await shot(p, 'podhvatil');
    await vReset(p, 'short'); await p.reload(); await nap(200); x = await vGot(p); ok(none(x.short) && !none(x.mid), 'начали заново здесь — при следующем открытии стёртое не вернулось');
    await p.lay(b['ключи']); await p.start(); x = await vGot(p); ok(x.short.r.G2 === b['видно'].short.r.G2 && !x.short.r.G1 && x.mid.r.G2 === b['видно'].mid.r.G2, 'дочитали в прежнем — в новом появилось только новое'); ok(await sameAs(b['ключи']), 'и эти записи не тронуты');
    // в прежнем был код и там начинали заново
    const S2 = srv(); put(S2, 'chd', c.chd); const f = await D(S2, { keys: c['ключи'] }); await login(f); await sync(f); x = await vGot(f); ok(eq(only(x, 'r', 'a'), only(c['видно'], 'r', 'a')) && !x.mid.r.G1, 'в прежнем начинали заново с кодом — стёртое не вернулось');
  });

  part('14. Пересказы: где легко потерять', async (ok, D) => {
    { const S = srv(), p = await D(S); await vRead(p, 'mid', 'G1', 1); await vQuiz(p, 'mid', 5); await login(p); const was = only(await vGot(p), 'r', 'a', 'q');
      await p.evaluate(() => window.__app.CLOUD.out()); await vReset(p, 'mid'); await vQuiz(p, 'mid', 0); ok(none((await vGot(p)).mid), 'без кода сбросили'); await login(p); await sync(p); ok(eq(only(await vGot(p), 'r', 'a', 'q'), was) && rec(S, 'chd').t.mid.r.G1, 'сброс без кода, потом тот же код — всё вернулось, в облаке ничего не стёрлось'); }
    { const S = srv(), a = await D(S), b = await D(S); await login(a); await vRead(a, 'full', 'G1', 0, 5); await vReset(a, 'full'); await vRead(a, 'full', 'P1'); await sync(a); await vRead(b, 'full', 'G2', 0, 4); await login(b); await sync(a); const x = await vGot(a), y = await vGot(b);
      ok(x.full.r.P1 && x.full.r.G2 && !x.full.r.G1 && eq(x.full.r, y.full.r), 'начали без кода, потом вошли — прогресс добавился, хотя код раньше сбрасывали'); }
    { const S = srv(), a = await D(S), b = await D(S); await vRead(a, 'mid', 'G1'); await login(a); await login(b); await act(b, 'cont', '[data-book="chto-delat"]'); await act(b, 'back'); await act(b, 'ch', '[data-ch="G1"]'); await nap(500);
      await vReset(a, 'mid'); await sync(a); await sync(b); await nap(300); ok(await b.evaluate(() => window.__app.UI.view) === 'read' && await b.locator('.feed .th').count() > 0 && Object.keys((await vGot(b)).mid.r).length <= 1, 'открытую главу сбросили с другого устройства — экран не опустел, стёртое не вернулось'); await sync(a); ok(none((await vGot(a)).mid) || (await vGot(a)).mid.r.G1 < 15, 'и на первом тоже');
      await vQuiz(a, 'mid', 2); await sync(a); await sync(b); await act(b, 'back'); await act(b, 'tab', '[data-tab="test"]'); await act(b, 'test-go'); const t = await b.textContent('.q-t'); await vQuiz(a, 'mid', 2, 0, false); await sync(a); await sync(b); ok(await b.textContent('.q-t') !== t, 'открытый вопрос теста решили на другом — сразу следующий'); }
    for (const [skew, name] of [[-864e5, 'отстают на сутки'], [864e5, 'спешат на сутки']]) {
      const S = srv(), a = await D(S), b = await D(S, { skew }); await login(a); await login(b); await vRead(a, 'mid', 'G1', 1); await vRead(a, 'full', 'P2'); await sync(a); await sync(b); await vReset(b, 'mid'); await sync(b); await sync(a); const c = await vGot(a);
      await vRead(a, 'mid', 'G2', 2); await sync(a); await sync(b); await vRead(b, 'mid', 'G3', 0, 9); await vQuiz(b, 'mid', 2); await sync(b); await sync(a); const x = await vGot(a), y = await vGot(b);
      ok(none(c.mid) && c.full.r.P2 && x.mid.r.G2 && x.mid.r.G3 && !x.mid.r.G1 && eq(only(x, 'r', 'a', 'q'), only(y, 'r', 'a', 'q')), `часы второго ${name}: сброс дошёл, новое после него не пропало`); }
    const S = srv(), a = await D(S), b = await D(S); await vQuiz(a, 'full', 7); await login(a); await vQuiz(b, 'full', 3); await vRead(b, 'full', 'P1'); await login(b); await nap(200);
    ok(await state(b) === 'pick,wait' && await b.locator('[data-a="pick"]').count() === 2 && /Пересказ «Подробно»/.test(await b.textContent('#app')), 'и тут и там начат тест пересказа — спросили, какой продолжить'); await shot(b, 'vybor-pereskaz');
    await sync(b); ok(Object.keys(rec(S, 'chd').q.full.ans).length === 7 && rec(S, 'chd').t.full.r.P1, 'пока не выбрали, тест в облаке не тронут, чтение сохранено'); await b.locator('[data-a="pick"][data-there=""]').click(); await nap(200); await sync(b); await sync(a); ok(Object.keys((await vGot(a)).full.q).length === 3 && await state(b) === 'ok,ok', 'выбрали здешний — он на обоих');
  });

  if (!ONE) console.log('– версии 1 нет в истории git: обновление с неё не проверено');
  else part('15. Обновление с версии 1', async (ok, D) => {
    const S = srv(), a = await D(S, { one: 1 }), b = await D(S, { one: 1 }); // a — с кодом, b — без
    for (const p of [a, b]) { await read(p, 'c0'); await read(p, 'c4', 2); await chq(p, { 0: 0, 5: 2, 17: 1 }); await quiz(p, 9); await act(p, 'cont'); await p.evaluate(() => window.scrollTo(0, 500)); await nap(500); }
    await login(a); await sync(a); const all = (p) => p.evaluate(() => JSON.stringify(Object.keys(localStorage).filter((k) => /:b:nekrasov:/.test(k)).sort().map((k) => [k, localStorage.getItem(k)]))), w0 = JSON.stringify([rec(S, 'nkz'), rec(S, 'nkt')]);
    for (const [p, name] of [[a, 'с кодом'], [b, 'без кода']]) {
      const g = await got(p), l = await all(p), y = await p.evaluate(() => scrollY); await p.goto(p.url().split('?')[0] + '?app-v=2'); await p.texts(); await nap(500); ok(await p.evaluate(() => window.__app.BOOKS.length) > 1, `${name}: открылась новая версия`);
      ok(eq(await got(p), g) && await all(p) === l && Object.keys(g.st.ans).length === 9, `${name}: чтение, ответы, тест и место «Кому на Руси» те же до знака`); ok(await p.evaluate(() => window.__app.UI.view) === 'read' && Math.abs(await p.evaluate(() => scrollY) - y) < 3, `${name}: открылся тот же экран на том же месте`);
    }
    await sync(a); ok(JSON.stringify([rec(S, 'nkz'), rec(S, 'nkt')]) === w0, 'в облаке записи «Кому на Руси» не изменились');
    await vRead(a, 'short', 'G1'); await sync(a); ok(rec(S, 'chd').t.short.r.G1 === 5 && await state(a) === 'ok,ok', 'вводить код снова не нужно: новая книга подключилась к нему сама');
  });

  part('18. Личный код: на полке и в настройках', async (ok, D) => {
    const S = srv(), card = (p) => p.locator('#cl').count(), note = (p) => p.locator('#cl-note').innerText().then((t) => t.trim()), cl = (p, k) => p.locator(`#cl-set [data-cl="${k}"]`).click(), wide = (p) => p.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
    const p = await D(S); ok(await card(p) === 1 && await note(p) === '', 'код не введён — карточка на полке'); await shot(p, 'polka-do'); await act(p, 'settings'); ok(!await p.locator('#cl-set').count(), 'в настройках раздела ещё нет'); await act(p, 'close');
    await p.fill('.cl-in', 'TEST-9999'); await p.locator('.cl-f button').click(); await p.waitForSelector('.cl-msg.bad'); ok(await card(p) === 1 && /Такого личного кода нет/.test(await p.textContent('#cl')), 'код с ошибкой — карточка на месте и говорит об этом');
    await p.fill('.cl-in', A); await p.locator('.cl-f button').click(); await p.waitForSelector('#cl', { state: 'detached' }); ok(/Личный код теперь в настройках/.test(await p.textContent('#toast')), 'вошли — карточки нет, сказано, где код'); await p.screenshot({ path: path.join(WORK, 'polka-voshli.png') });
    await p.reload(); await nap(400); ok(!await card(p) && await note(p) === '' && !(await p.textContent('#app')).includes(A), 'после перезапуска на полке про код ничего'); await shot(p, 'polka-posle');
    await act(p, 'settings'); const set = () => p.textContent('#cl-set'); ok(/Прогресс сохраняется/.test(await set()) && !(await set()).includes(A) && await wide(p), 'в настройках — состояние; самого кода не видно'); await p.screenshot({ path: path.join(WORK, 'nastroyki-kod.png') });
    await cl(p, 'code'); ok((await set()).includes(A), '«Показать код» — показан'); await act(p, 'close'); await act(p, 'settings'); ok(!(await set()).includes(A), 'открыли заново — опять скрыт');
    await cl(p, 'form'); await p.fill('#cl-set .cl-in', OFF); await p.locator('#cl-set .cl-f button').click(); await p.waitForSelector('#cl-set .cl-msg.bad'); ok(await p.evaluate(() => window.__app.CLOUD.on()), 'другой код не подошёл — прежний на месте'); await cl(p, 'back');
    // нет связи: до суток — молчим, дольше — строка
    S.fail = 'net'; await act(p, 'close'); await read(p, 'c0', 3); await sync(p); await nap(200); ok(await note(p) === '' && await p.evaluate(() => window.__app.store.get('clw', 0)) > 0, 'нет связи — на полке ничего');
    await p.evaluate(() => { window.__skew += 23 * 36e5; }); await sync(p); await nap(100); ok(await note(p) === '', 'через 23 часа — ничего');
    await p.evaluate(() => { window.__skew += 2 * 36e5; }); await sync(p); await nap(100); ok(/больше суток не сохраняется/.test(await note(p)) && await wide(p), 'больше суток — строка на полке'); await shot(p, 'polka-sutki');
    await act(p, 'settings-code'); ok(await p.locator('#cl-set').isVisible(), 'ссылка из строки ведёт к разделу в настройках'); await act(p, 'close'); S.fail = null; await sync(p); await nap(100); ok(await note(p) === '' && !await p.evaluate(() => window.__app.store.get('clw', 0)), 'сохранилось — строки нет');
    // отключили
    await act(p, 'settings'); await cl(p, 'out'); await cl(p, 'yes'); ok(await card(p) === 1 && !await p.locator('#cl-set').count(), 'отключили — карточка вернулась, раздела в настройках нет'); await act(p, 'close'); await p.reload(); ok(await card(p) === 1, 'и после перезапуска');
    // полка: после входа книги с других устройств — в «Читаете»; дальше чужое новое переставляет её только при следующем открытии
    { const S2 = srv(), a = await D(S2), b = await D(S2), on = () => b.locator('.book').evaluateAll((l) => l.map((e) => e.dataset.book)), ob = (k) => a.evaluate((n) => { const R = window.__app.BOOK[n].vers.short.read; R.more(R.CH[0]); }, k);
      await ob('oblomov'); await login(a); await sync(a); await b.fill('.cl-in', A); await b.locator('.cl-f button').click(); await b.waitForSelector('#cl', { state: 'detached' }); await nap(200); ok(eq(await on(), ['oblomov']), 'вошли по коду — книга с другого устройства сразу в «Читаете»');
      await ob('groza'); await sync(a); await sync(b); await nap(500); const still = await on(), has = await b.evaluate(() => window.__app.BOOK.groza.read.started()); await act(b, 'book', '[data-book="oblomov"]'); await act(b, 'back');
      ok(has && eq(still, ['oblomov']) && eq((await on()).sort(), ['groza', 'oblomov']), 'новое с другого устройства — на своё место при следующем открытии полки'); await a.close(); await b.close(); }
    // код перестал приниматься; вошли ещё в прежней версии; прошлая неудача не мигает при запуске
    const q = await D(S); await q.evaluate((c) => window.__app.store.set('c:nkz:cloud', { code: c, was: 'x', w: 1, d: 1 }), OFF); await q.reload(); await nap(400); ok(!await card(q) && /Личный код отключён/.test(await note(q)), 'код отключён — карточки нет, строка на полке есть'); await q.close();
    const o = await D(S, { v3: 1 }); await login(o); await o.goto(org + '/lit/?app-v=1'); await o.texts(); await nap(300); ok(!await card(o) && await o.evaluate(() => window.__app.CLOUD.on()), 'вошли в версии 3 — после обновления карточки сразу нет');
    await o.evaluate(() => { const s = window.__app.store, c = s.get('c:nkz:cloud'); s.set('c:nkz:cloud', Object.assign(c, { d: 1, e: 'net' })); s.set('clw', Date.now() - 3 * 864e5); }); let blink = false; const again = o.reload(); for (let k = 0; k < 20; k++) { blink = blink || /суток/.test(await o.textContent('#app').catch(() => '')); await nap(20); } await again; await nap(300); ok(!blink && await note(o) === '', 'три дня назад не сохранилось, теперь связь есть — строка не мигает');
  });

  if (!V9P) console.log('– версии 9 нет в истории git: общий код с ней не проверен');
  else part('19. Версия 9 не знает тестов по частям, но хранит их', async (ok, D) => {
    const run = (id, list, left = 0) => { const q = { id, list, i: 0, ord: {}, ans: {}, at: {}, done: !left }; list.slice(0, list.length - left).forEach((k, j) => { q.ord[k] = [1, 0, 3, 2]; q.ans[k] = j % 3 ? 0 : 2; q.at[k] = 9 * j; }); return q; };
    const s0 = { short: { w1: run(1766700000000, [0, 1, 2, 3, 4]) }, full: { w6: Object.assign(run(1766700500000, [10, 13]), { full: [9, 10, 1] }), w14: run(1766700900000, [26, 27, 28, 29], 2) } };
    const S = srv(); put(S, 'vim', { v: 1, t: { short: { z: 0, r: { w1: 2 }, a: {}, f: [] } }, s: s0 });
    const p = await D(S, { v9: 1 }); ok(await p.evaluate(() => document.querySelector('meta[name=app-version]').content) === '9', 'открыта настоящая версия 9'); ok(await login(p) === '', 'версия 9 входит по коду с такой записью');
    const act9 = (f) => p.evaluate(f); await sync(p); const same = () => eq(sort(rec(S, 'vim').s), sort(s0));
    ok(await act9(() => window.__app.BOOK['voyna-i-mir'].vers.short.read.S().rev.w1) === 2, 'чтение из записи видно');
    await act9(() => { const X = window.__app.BOOK['voyna-i-mir'].vers.short, R = X.read, c = R.CH[0]; while (!R.done(c)) { const q = R.pending(c); if (q) R.answer(q.id, 0); else R.more(c); } }); await sync(p); ok(rec(S, 'vim').t.short.a.s1 && same(), 'ответили на вопрос в чтении — тесты по частям целы');
    await act9(() => { const Z = window.__app.BOOK['voyna-i-mir'].vers.short.quiz; Z.start(Z.Q.map((q, k) => k)); Z.order(0); Z.answer(1); }); await sync(p); ok(rec(S, 'vim').q.short.ans[0] === 1 && same(), 'начали общий тест — тоже');
    await act9(() => window.__app.BOOK['voyna-i-mir'].vers.short.read.reset()); await sync(p); ok(rec(S, 'vim').t.short.z === 1 && same(), 'начали чтение заново — тоже'); await p.reload(); await sync(p); ok(same() && await state(p) === 'ok,ok', 'открыли версию 9 ещё раз — всё на месте');
    const w = await D(S); await login(w); await sync(w); ok(await w.evaluate(() => { const X = window.__app.BOOK['voyna-i-mir'].vers, s = X.full.parts.find((y) => y.id === 'w6').quiz.score(); return X.short.parts[0].quiz.fin() && s.good === 9 && s.all === 10 && X.full.parts.find((y) => y.id === 'w14').quiz.st.list.length === 4 && X.short.quiz.st.ans[0] === 1; }), 'версия 10 на том же коде видит и части, и тест из версии 9');
  });

  part('20. Тест по частям: два устройства', async (ok, D) => {
    const S = srv(), W = 'voyna-i-mir', a = await D(S), b = await D(S);
    // m ответов подряд в тесте части; start: 1 — всё заново, 2 — повтор ошибок
    const go = (p, id, m, o = 0, start = 0, ver = 'mid') => p.evaluate(([k, i, n0, v, s, w]) => { const X = window.__app.BOOK[k]; X.ver = w; const Z = X.parts.find((y) => y.id === i).quiz; if (s) Z.start(s === 2 ? Z.wrong() : Z.all(), s === 2); while (n0-- && !Z.st.done) { if (Z.st.ans[Z.cur] !== undefined) Z.next(); Z.order(Z.cur); Z.answer(v); if (Z.count(Z.st) === Z.st.list.length) Z.next(); } }, [W, id, m, o, start, ver]);
    const at = (p, id, ver = 'mid') => p.evaluate(([k, i, w]) => { const Z = window.__app.BOOK[k].vers[w].parts.find((y) => y.id === i).quiz, s = Z.score(); return [Z.count(Z.st), Z.fin(), s && [s.good, s.all, s.bad, s.fixed]]; }, [W, id, ver]);
    // до входа: одна часть у каждого своя, одна — у обоих. При входе не спрашиваем, остаётся, где больше
    await go(a, 'w1', 3, 0, 1); await go(a, 'w6', 16, 0, 1); await nap(20); await go(b, 'w1', 5, 0, 1); await go(b, 'w6', 2, 1, 1); await go(b, 'w14', 4, 0, 1); await login(a); await sync(a); await login(b); await sync(b); await sync(a);
    for (const [p, n1] of [[a, 'первом'], [b, 'втором']]) ok(eq([await at(p, 'w1'), await at(p, 'w6'), await at(p, 'w14')], [[5, false, null], [16, true, [16, 16, 0, 0]], [4, false, null]]) && await state(p) === 'ok,ok' && !await p.locator('[data-a="pick"]').count(), `вошли по коду на ${n1}: без вопросов, в каждой части осталось, где отвечено больше`);
    ok(SHAPE.chd(rec(S, 'vim')) && !rec(S, 'vim').q, 'вид записи, общий тест не появился');
    // дальше: разные части — вместе, одна — складывается
    await go(a, 'w14', 3); await go(b, 'w1', 2); await go(b, 'w21', 1, 0, 1); await sync(a); await sync(b); await sync(a); for (const p of [a, b]) ok(eq([(await at(p, 'w14'))[0], (await at(p, 'w1'))[0], (await at(p, 'w21'))[0]], [7, 7, 1]), 'разные части на двух устройствах — всё вместе');
    await go(a, 'w1', 1, 1); await sync(a); await sync(b); await go(b, 'w1', 1); await sync(b); await sync(a); ok(eq(await at(a, 'w1'), [9, true, [8, 9, 1, 0]]) && eq(await at(a, 'w1'), await at(b, 'w1')), 'одну часть дошли до конца вдвоём — счёт один');
    // повтор ошибок и «заново»
    await go(b, 'w1', 1, 0, 2); await sync(b); await sync(a); ok(eq(await at(a, 'w1'), [1, true, [8, 9, 1, 1]]), 'повтор ошибок виден на другом, счёт прежний'); await go(a, 'w1', 2, 0, 1); await sync(a); await sync(b); ok(eq(await at(b, 'w1'), [2, false, [8, 9, 1, 0]]) && (await at(b, 'w14'))[0] === 7, 'часть начали заново — на другом тоже, прежний счёт и другие части целы');
    // без связи: разные ответы в одной части — остаётся данный раньше
    await go(a, 'w14', 1, 2); await nap(1100); await go(b, 'w14', 1, 0); await sync(b); await sync(a); await sync(b); ok((await at(a, 'w14'))[0] === 8 && eq(await at(a, 'w14'), await at(b, 'w14')), 'один вопрос на двух устройствах — ответ один');
    await go(a, 'w1', 3, 0, 1, 'full'); await sync(a); await sync(b); ok((await at(b, 'w1', 'full'))[0] === 3 && (await at(b, 'w1'))[0] === 2, 'у каждого пересказа свои части');
    const n1 = S.writes().length; for (let k = 0; k < 2; k++) for (const p of [a, b]) await sync(p); ok(S.writes().length === n1, 'записи не перетягивают');
    // экран: тест части открыт, на другом его прошли до конца
    await b.evaluate((k) => { window.__app.BOOK[k].ver = 'mid'; }, W); await act(b, 'book', `[data-book="${W}"]`); await act(b, 'tab', '[data-tab="test"]'); await act(b, 'part', '[data-pt="w14"]'); await b.locator('.opt:not([disabled])').first().waitFor({ timeout: 2000 }).catch(() => act(b, 'test-next')); await go(a, 'w14', 99); await sync(a); await sync(b); await nap(300); ok(await b.evaluate(() => window.__app.UI.view) === 'end' && /из\s14/.test(await b.textContent('.score')), 'на другом устройстве часть дошли до конца — здесь открылся итог');
    // новое устройство без прогресса; сломанное поле не мешает
    const c = await D(S); await login(c); await sync(c); ok(eq(await at(c, 'w14'), await at(a, 'w14')) && eq(await at(c, 'w6'), [16, true, [16, 16, 0, 0]]), 'новое устройство получает все части');
    edit(S, 'vim', (d) => { d.s = { mid: { w1: 5, w6: { list: [999] }, w99: { list: [0] } }, full: 7 }; }); const e = await D(S); ok(await login(e) === '' && eq(await at(e, 'w6'), [0, false, null]) && !e.errs.length, 'непонятное в записи пропускаем');
  });

  if (!V3P) console.log('– версии 3 нет в истории git: общий код с ней не проверен');
  else part('17. Версия 3 (кусками) и новая (по тезису) на одном коде', async (ok, D) => {
    const S = srv(), a = await D(S), b = await D(S, { v3: 1 }); await login(a); await login(b);
    // k нажатий «Дальше»; вопросы — верно
    const go = (p, bk, v, ch, k) => p.evaluate(([i, w, h, m]) => { const X = window.__app.BOOK[i], R = (w ? X.vers[w] : X).read, c = R.CH[R.idx[h]]; while (m--) { const q = R.pending(c); if (q) R.answer(q.id, q.good); else R.more(c); } }, [bk, v, ch, k]);
    const at = (p, bk, v, ch) => p.evaluate(([i, w, h]) => { const X = window.__app.BOOK[i], R = (w ? X.vers[w] : X).read, c = R.CH[R.idx[h]], o = c.items.slice(0, R.rev(c)); return [o.filter((x) => x.k === 't').length, o.filter((x) => x.k === 'q' && R.S().ans[x.id] !== undefined).length, R.done(c)]; }, [bk, v, ch]);
    const len = await a.evaluate(() => window.__app.BOOK.oblomov.vers.full.read.CH[0].items.length);
    await go(a, 'nekrasov', '', 'c0', 2); await go(a, 'oblomov', 'full', 'o1', 2); await sync(a); const same0 = await a.evaluate(() => JSON.stringify(window.__app.BOOK.oblomov.vers.full.read.S().rev)); await sync(a); ok(await a.evaluate(() => JSON.stringify(window.__app.BOOK.oblomov.vers.full.read.S().rev)) === same0, 'облако само вопрос не открывает'); await sync(b);
    ok(eq(await at(b, 'nekrasov', '', 'c0'), [2, 0, false]) && eq(await at(b, 'oblomov', 'full', 'o1'), [2, 0, false]), 'остановились посреди куска в новой — в прежней открыто столько же');
    await go(b, 'nekrasov', '', 'c0', 3); await go(b, 'oblomov', 'full', 'o1', 3); const w = [await at(b, 'nekrasov', '', 'c0'), await at(b, 'oblomov', 'full', 'o1')]; await sync(b); await sync(a);
    ok(eq([await at(a, 'nekrasov', '', 'c0'), await at(a, 'oblomov', 'full', 'o1')], w) && w[0][1] === 1 && w[1][1] === 1, 'прочитали и ответили в прежней — в новой то же: ' + JSON.stringify(w));
    let prev = w[1][0], fall = false; for (let k = 0; k < 6; k++) { await go(k % 2 ? b : a, 'oblomov', 'full', 'o1', 2); await sync(k % 2 ? b : a); await sync(k % 2 ? a : b); const x = await at(a, 'oblomov', 'full', 'o1'), y = await at(b, 'oblomov', 'full', 'o1'); if (x[0] < prev || !eq(x.slice(0, 2), y.slice(0, 2))) fall = JSON.stringify([x, y]); prev = x[0]; } ok(!fall, 'читают по очереди — открытое не убывает и совпадает ' + (fall || ''));
    await go(a, 'oblomov', 'full', 'o1', len * 2); await sync(a); await sync(b); ok((await at(b, 'oblomov', 'full', 'o1'))[2] && (await at(a, 'oblomov', 'full', 'o1'))[2], 'дочитали главу в новой — прочитана и в прежней');
    ok(SHAPE.chd(rec(S, 'obl')) && SHAPE.nkz(rec(S, 'nkz')), 'вид записей прежний'); const n0 = S.writes().length; for (let k = 0; k < 2; k++) for (const d of [a, b]) await sync(d); const n1 = S.writes().length; for (const d of [a, b]) await sync(d); ok(S.writes().length === n1 && n1 - n0 <= 2, 'записи друг у друга не перетягивают');
  });

  for (const [BK, REC, want, VS] of FULL) part(`16. Полная запись пересказов: ${REC}`, async (ok, D) => {
    const S = srv(), p = await D(S); await login(p); await p.evaluate((k) => { window.__app.store.set('book', k); }, BK);
    // всё руками (нажатия по кнопкам): все пересказы, каждый — с ошибками, повторением ошибок и тестом; время идёт как у живого читателя
    for (const v of VS) await p.evaluate(async ([bk, ver]) => {
      const click = (s) => { const e = document.querySelector('#app ' + s); if (!e) throw Error('нет кнопки ' + s); e.click(); }, has = (s) => document.querySelector('#app ' + s), X = window.__app.BOOK[bk], tick = (s) => { window.__skew += Math.round(s * (0.3 + Math.random()) * 1000); };
      const pick = (good) => { tick(20); click(`.opt:not([disabled])[data-o="${good ? 0 : 1 + Math.floor(Math.random() * 3)}"]`); };
      while (window.__app.UI.view !== 'home') click('[data-a="back"]'); click(`[data-a="book"][data-book="${bk}"]`); click(`[data-a="ver"][data-ver="${ver}"]`);
      for (const c of X.read.CH) { tick(60000); click(`[data-a="ch"][data-ch="${c.id}"]`); for (;;) { if (has('.feed .opt:not([disabled])')) pick(Math.random() < 0.6); else if (has('[data-a="more"]')) { tick(25); click('[data-a="more"]'); } else break; } click('[data-a="back"]'); }
      if (has('[data-a="fix"]')) { click('[data-a="fix"]'); while (has('.opt:not([disabled])')) { pick(true); click('[data-a="cq-next"]'); } click('[data-a="back"]'); }
      click('[data-a="tab"][data-tab="test"]'); click('[data-a="test-all"]'); const pass = () => { while (window.__app.UI.view === 'q') { pick(Math.random() < 0.6); click('[data-a="test-next"]'); } }; pass();
      for (const y of X.parts) { click('[data-a="back"]'); click(`[data-a="part"][data-pt="${y.id}"]`); pass(); }
    }, [BK, v]);
    await sync(p); const d = rec(S, REC), len = S.db[A + '/' + REC].data.length, x = await vGot(p, BK); const lim = S.max[REC]; console.log(`   ${REC} ${len} знаков из ${lim}`);
    ok(VS.every((v, k) => eq([Object.values(x[v].r).reduce((s, y) => s + y, 0), Object.keys(x[v].a).length, Object.keys(x[v].q).length], want[k])) && Object.values(d.q).every((q) => q.done), 'пройдено всё: ' + JSON.stringify(want)); ok(len <= lim * 0.9, 'запись помещается с запасом'); const sGot = (z) => z.evaluate((k) => Object.fromEntries(window.__app.BOOK[k].all.filter((y) => y.parts.length).map((y) => [y.b.vid, Object.fromEntries(y.parts.map((w) => [w.id, w.quiz.st]))])), BK), s0 = await sGot(p); ok(eq(sort(d.s || {}), sort(s0)) && all(s0, (y) => all(y, (w) => w.done)), `тесты всех частей в записи: ${Object.values(s0).reduce((m, y) => m + Object.keys(y).length, 0)}`);
    S.part = Math.ceil(len / 3); const n0 = S.log.length; // сервер отдаёт запись частями
    const q = await D(S); await login(q); const y = await vGot(q, BK), ps = S.log.slice(n0).filter((l) => !l.write && l.app === REC && l.out === 'ok').map((l) => l.part);
    ok([0, 1, 2].every((k) => ps.includes(k)) && eq(only(x, 'r', 'a', 'f', 'q'), only(y, 'r', 'a', 'f', 'q')), 'чистое устройство получает всё, запись прочитана тремя частями'); ok(eq(sort(await sGot(q)), sort(s0)), 'и тесты всех частей'); await act(q, 'book', `[data-book="${BK}"]`); await shot(q, 'vse-proydeno-' + REC);
    ok(eq(Object.keys(S.db).filter((k) => S.db[k]), [A + '/' + REC]) || Object.keys(S.db).every((k) => k === A + '/' + REC || !Object.keys((rec(S, k.split('/')[1]) || {}).r || {}).length), 'записи других книг не тронуты');
    ok(SHAPE.chd(d), 'вид записи прежний');
  });

  part('8. Полная запись помещается', async (ok, D) => {
    const S = srv(), p = await D(S), tick = (s) => p.evaluate((x) => { window.__skew += x * 1000; }, Math.round(s)), rnd = (a, b) => a + Math.random() * (b - a);
    await login(p); const B0 = await p.evaluate(() => window.__app.BOOKS[0].chapters.map((c) => c.id)); let bad = 0;
    const pick = async () => { const o = Math.random() < 0.6 ? 0 : 1 + Math.floor(Math.random() * 3); if (o) bad++; await p.locator(`.opt[data-o="${o}"]`).click(); };
    for (const c of B0) { // каждая глава — в свой день, вопросы после неё — руками
      await tick(rnd(4e4, 2e5)); await read(p, c); const list = await p.evaluate((id) => window.__app.BOOK.nekrasov.quiz.ofCh[id].length, c); if (!list) continue;
      if (await p.evaluate(() => window.__app.UI.view) !== 'book') { await p.reload(); await nap(80); while (await p.evaluate(() => window.__app.UI.view) !== 'home') await act(p, 'back'); await act(p, 'book'); }
      await act(p, 'ch', `[data-ch="${c}"]`); await act(p, 'cq'); for (let k = 0; k < list; k++) { await tick(rnd(5, 90)); await pick(); await act(p, 'cq-next'); }
    }
    const g1 = Object.keys((await got(p)).g).length;
    await p.reload(); await nap(100); while (await p.evaluate(() => window.__app.UI.view) !== 'home') await act(p, 'back'); await act(p, 'book'); await act(p, 'tab', '[data-tab="test"]'); await act(p, 'test-all');
    for (let k = 0; k < 100; k++) { await tick(k % 25 === 24 ? rnd(4e4, 2e5) : rnd(5, 90)); await pick(); await act(p, 'test-next'); }
    await sync(p); const x = await got(p), size = { nkt: S.db[A + '/nkt'].data.length, nkz: S.db[A + '/nkz'].data.length };
    ok(g1 === 100 && x.st.done && Object.keys(x.st.at).length === 100 && Object.keys(x.st.ord).length === 100 && x.done === B0.length, 'книга прочитана, 100 вопросов после глав и 100 вопросов теста отвечены');
    ok(size.nkt <= LIM && size.nkz <= LIM, `полная запись: nkt ${size.nkt}, nkz ${size.nkz} знаков — не больше ${LIM} (предел сервера 4000)`); console.log(`   nkt ${size.nkt} · nkz ${size.nkz} знаков из 4000`);
    ok(eq(Object.keys(rec(S, 'nkt').g.a).length, 100) && await state(p) === 'ok,ok', 'в облаке — всё, ничего не урезано');
    ok(SHAPE.nkt(rec(S, 'nkt')) && SHAPE.nkz(rec(S, 'nkz')) && Object.keys(rec(S, 'nkz').r).length === B0.length, 'вид полных записей прежний');
  });

  part('9. Прежние приложения в том же браузере', async (ok, D) => {
    const O = OLD.nekrasov, a = O['на устройстве'], b = O['на устройстве, позже'], S = srv(), p = await D(S, { keys: a['ключи'] }); let x = await got(p);
    ok(eq(x.rev, a['чтение'].rev) && eq(x.st.ans, a['тест'].ans) && x.st.id === a['тест'].id && !S.log.length, 'без кода: прогресс прежних подхвачен, в сеть ничего');
    await p.evaluate(() => window.__app.BOOK.nekrasov.read.reset()); await p.reload(); await nap(100); ok(eq((await got(p)).rev, {}), 'сбросили в новом — прежнее не возвращается');
    await p.lay(b['ключи']); await p.start(); x = await got(p); ok(eq(x.rev, { c2: 4 }) && n(x) === 7, 'продолжили в прежнем — новое добавилось');
    await chq(p, { 4: 0 }); await quiz(p, 2, 0, false); await read(p, 'c1'); ok(await p.evaluate((m) => Object.keys(m).every((k) => localStorage.getItem(k) === JSON.stringify(m[k])), b['ключи']), 'записи прежних приложений новое не меняет');
  });

  part('10. Предупреждения о сбросе', async (ok, D) => {
    const S = srv(), p = await D(S); await read(p, 'c0'); await chq(p, { 0: 0 }); await quiz(p, 3); await act(p, 'book');
    await act(p, 'reset'); ok(!/устройств/.test(await p.textContent('#sheet')), 'без кода — про другие устройства ни слова'); await act(p, 'close'); await login(p);
    await act(p, 'reset'); const s1 = await p.textContent('#sheet'); ok(/устройств/.test(s1), 'с кодом — чтение сотрётся на всех устройствах: ' + s1.replace(/\s+/g, ' ').slice(0, 160)); await shot(p, 'sbros'); await act(p, 'close');
    await act(p, 'tab', '[data-tab="test"]'); await act(p, 'test-all'); const s2 = await p.textContent('#sheet'); ok(/устройств/.test(s2), 'и тест: ' + s2.replace(/\s+/g, ' ').slice(0, 160));
  });

  // части независимы: у каждой свой сервер и свои браузеры; идут по четыре
  let next = 0; const run = async () => { for (;;) {
    const x = parts[next++]; if (!x) return; const [name, fn] = x, out = [], open = [], t = Date.now(); let bad = 0;
    const ok = (c, w) => { if (!c) bad++; if (!c || V) out.push((c ? '  ✓ ' : '  ✗ ') + w); }, D = async (...a) => { const p = await dev(...a); open.push(p); return p; };
    try { await fn(ok, D); } catch (e) { ok(false, String(e.stack || e).split('\n').slice(0, 12).join('\n    ')); }
    for (const p of open) if (p.errs.length) ok(false, 'ошибки JS: ' + p.errs.slice(0, 2).join(' | ')); for (const c of new Set(open.map((p) => p.context()))) await c.close();
    fails += bad; console.log([`${name} — ${bad ? 'НЕ ПРОШЛО' : 'ok'}, ${Math.round((Date.now() - t) / 1000)} с`, ...out].join('\n'));
  } };
  await Promise.all([run(), run(), run(), run()]);
  await br.close(); server.close(); console.log(fails ? `\nНе прошло: ${fails}` : '\nВсё прошло. Снимки — в .work/cloud/'); process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
