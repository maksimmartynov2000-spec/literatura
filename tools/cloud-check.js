// Проверка облака на подставном сервере (tools/cloud-mock.js): вход, два устройства, прежние приложения рядом с новым в обе стороны,
// случаи, где легко потерять прогресс, выбор теста, обрывы связи, размер полной записи. Настоящий сервер не трогает, коды — вымышленные.
//   node tools/cloud-check.js [only=2,5] [-v]     снимки — в .work/cloud/
// Страницы прежних приложений берёт из их репозиториев (того же владельца) и кладёт в .work/old/; версии закреплены: с ними новое и должно уживаться.
const { chromium } = require('playwright');
const { mock } = require('./cloud-mock.js');
const { execFileSync } = require('child_process');
const http = require('http'), fs = require('fs'), path = require('path'), zlib = require('zlib');
const ROOT = path.resolve(__dirname, '..'), WORK = path.join(ROOT, '.work', 'cloud'), OLDD = path.join(ROOT, '.work', 'old');
fs.mkdirSync(WORK, { recursive: true });
const OLD = { read: ['edition-of-new-game', 'e307fbd'], test: ['komu-na-rusi-zhit-horosho', '33571e8'] };
const git = (...a) => execFileSync('git', a, { maxBuffer: 1e8, stdio: ['ignore', 'pipe', 'pipe'] });
const oldPage = ([repo, rev]) => {
  const d = path.join(OLDD, repo);
  if (!fs.existsSync(d)) { fs.mkdirSync(OLDD, { recursive: true }); git('clone', '-q', String(git('-C', ROOT, 'remote', 'get-url', 'origin')).trim().replace(/[^/]+$/, repo), d); }
  return git('-C', d, 'show', rev + ':index.html');
};
const PAGES = { '/lit/': fs.readFileSync(path.join(ROOT, 'index.html')), ['/' + OLD.read[0] + '/']: oldPage(OLD.read), ['/' + OLD.test[0] + '/']: oldPage(OLD.test) };
const server = http.createServer((q, r) => { const p = PAGES[q.url.split('?')[0]]; r.writeHead(p ? 200 : 404, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }); r.end(p); });
const A = 'TEST-2222', B = 'TEST-3333', OFF = 'TEST-4444', LIM = 3600, nap = (ms) => new Promise((r) => setTimeout(r, ms));
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
let fails = 0;

(async () => {
  await new Promise((a) => server.listen(0, '127.0.0.1', a));
  const org = `http://127.0.0.1:${server.address().port}`, br = await chromium.launch();
  const srv = () => mock({ codes: [A, B], off: [OFF], apps: ['nkz', 'nkt'], max: 4000 });
  const rec = (S, app, code = A) => { const d = S.db[code + '/' + app]; return d ? JSON.parse(zlib.inflateSync(Buffer.from(d.data, 'base64url')).toString()) : null; };
  // устройство; kind: new | read | test. ctx — открыть в том же браузере. skew — на сколько мс врут часы
  const dev = async (S, kind = 'new', o = {}) => {
    const ctx = o.ctx || await br.newContext({ viewport: { width: 393, height: 852 }, colorScheme: o.dark ? 'dark' : 'light', hasTouch: true, serviceWorkers: 'block', reducedMotion: 'reduce' });
    if (!o.ctx) {
      await S.route(ctx);
      await ctx.addInitScript((ms) => {
        window.__NOSPLASH = window.__NOECHO = true; window.__skew = ms;
        const n = Date.now; Date.now = () => n() + window.__skew;
        try { sessionStorage.setItem('app-' + location.pathname.replace(/[^a-z0-9]+/gi, '-') + ':splash', '1'); } catch (e) { /* нет */ }
      }, o.skew || 0);
    }
    const p = await ctx.newPage(); p.setDefaultTimeout(6000); p.errs = []; p.kind = kind; p.on('pageerror', (e) => p.errs.push(String(e)));
    await p.goto(org + (kind === 'new' ? '/lit/' : '/' + OLD[kind][0] + '/') + '?app-v=1'); await nap(200);
    return p;
  };
  const login = (p, code = A, sure = false) => p.evaluate(([c, s]) => (window.__app ? window.__app.CLOUD : window.__cloud).login(c, s), [code, sure]);
  // синхронизация без минутного ожидания: сначала прочитать, потом записать своё
  const sync = (p) => p.evaluate(async () => {
    const all = window.__app ? window.__app.CLOUDS : [{ c: window.__cloud }];
    for (let k = 0; k < 2; k++) {
      for (const x of all) {
        if (x.get) { const s = x.get('cloud', null); if (s && s.w) { s.w = 0; x.set('cloud', s); } }
        else for (const n of Object.keys(localStorage)) if (/:cloud$/.test(n) && !/:c:/.test(n)) { const s = JSON.parse(localStorage.getItem(n)); if (s.w) { s.w = 0; localStorage.setItem(n, JSON.stringify(s)); } }
        await x.c.sync({ read: 1 });
      }
    }
  });
  const state = (p) => p.evaluate(() => (window.__app ? window.__app.CLOUD : window.__cloud).state.join());
  // действия в новом приложении
  const read = (p, ch, times = 99) => p.evaluate(([id, n]) => { const R = window.__app.BOOK.nekrasov.read, c = R.CH[R.idx[id]]; while (n-- && !R.done(c)) { const q = R.pending(c); if (q) R.answer(q.id, q.good); else R.more(c); } }, [ch, times]);
  const chq = (p, m) => p.evaluate((x) => { for (const k in x) window.__app.BOOK.nekrasov.quiz.chAnswer(+k, x[k]); }, m);
  const quiz = (p, n, o = 0, start = true) => p.evaluate(([c, v, s]) => { const Z = window.__app.BOOK.nekrasov.quiz; if (s) Z.start(Z.Q.map((q, k) => k)); for (let j = 0; j < c; j++) { if (Z.st.ans[Z.cur] !== undefined) Z.next(); Z.order(Z.cur); Z.answer(v); } }, [n, o, start]);
  const got = (p) => p.evaluate(() => {
    if (window.__app) { const x = window.__app.BOOK.nekrasov, Z = x.quiz, G = {}; for (let k = 0; k < 100; k++) if (Z.chAns(k) !== undefined) G[k] = Z.chAns(k); return { rev: x.read.S().rev, ans: x.read.S().ans, g: G, st: Z.st, done: x.read.count() }; }
    if (window.__quiz) return { st: window.__quiz.st };
    /* global S */ return { rev: S.rev, ans: S.ans };
  });
  const n = (x) => (x && x.st ? Object.keys(x.st.ans).length : 0);
  // действия в прежних
  const oRead = (p, ch, k) => p.evaluate(([c, v]) => { /* global stamp, save */ S.rev[c] = v; S.t[c] = stamp(); save(); }, [ch, k]);
  const oTest = async (p, k, fresh) => {
    if (fresh) await p.click(await p.isVisible('[data-a="go"]') ? '[data-a="go"]' : '[data-a="all"]');
    for (let j = 0; j < k; j++) { if (await p.isVisible('[data-a="next"]')) await p.click('[data-a="next"]'); await p.click('.opt[data-o="0"]'); }
  };
  const act = (p, a, more = '') => p.locator(`[data-a="${a}"]${more}`).first().click();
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
    await p.reload(); await p.fill('.cl-in', 'test 2222'); await p.locator('.cl-f button').click(); await p.waitForSelector('.cl-st');
    ok(await state(p) === 'ok,ok' && /Сохранено в облаке/.test(await p.textContent('.cl-st')), 'ввели код в поле — «Сохранено в облаке»'); await shot(p, 'kod');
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

  part('3. Прежние приложения и новое', async (ok, D) => {
    const S = srv(), r = await D(S, 'read'), t = await D(S, 'test');
    await oRead(r, 'c0', 16); await oRead(r, 'c2', 4); await oTest(t, 6, true); await login(r); await login(t); await sync(r); await sync(t);
    const p = await D(S); ok(await login(p) === '', 'ввели тот же код в новом');
    let x = await got(p); ok(x.rev.c0 === 16 && x.rev.c2 === 4 && n(x) === 6, 'виден прогресс обоих прежних приложений');
    ok(eq(x.st, (await got(t)).st) || eq(x.st.ans, (await got(t)).st.ans), 'прохождение теста — то же самое');
    // новое поверх прежнего
    await chq(p, { 3: 0, 40: 2, 99: 1 }); await read(p, 'c1'); await quiz(p, 4, 1, false); await sync(p); await sync(r); await t.click('[data-a="home"]'); await sync(t);
    ok((await got(r)).rev.c1 > 5 && (await got(r)).rev.c0 === 16, 'прочитанное в новом видно в прежнем');
    ok(n(await got(t)) === 10 && eq((await got(t)).st.ans, (await got(p)).st.ans), 'новое записало поверх — ответы и ошибки прежнего теста целы, новые добавились');
    // прежнее поверх нового
    await t.click('[data-a="go"]'); await oTest(t, 5); await sync(t);
    ok(eq(Object.keys(rec(S, 'nkt').g.a).sort(), ['3', '40', '99']) && Object.keys(rec(S, 'nkt').q.ans).length === 15, 'прежний тест записал поверх — ответы после глав в записи целы');
    await sync(p); x = await got(p); ok(eq(x.g, { 3: 0, 40: 2, 99: 1 }) && n(x) === 15, 'и в новом: ответы после глав на месте, ответы теста пришли');
    const q = await D(S); await login(q); ok(eq((await got(q)).g, { 3: 0, 40: 2, 99: 1 }), 'чистое третье устройство получает всё');
    // «Начать заново» в прежнем тесте
    await t.click('[data-a="home"]'); await t.click('[data-a="all"]'); if (await t.isVisible('[data-sure]')) await t.click('[data-sure]'); await t.click('.opt[data-o="1"]'); await sync(t); await sync(p);
    x = await got(p); ok(n(x) === 1 && eq(x.g, { 3: 0, 40: 2, 99: 1 }), 'тест начали заново в прежнем — в новом тоже, ответы после глав целы');
    await p.evaluate(() => window.__app.BOOK.nekrasov.read.reset()); await sync(p); await sync(r);
    ok(eq((await got(r)).rev, {}), 'чтение начали заново в новом — в прежнем тоже');
    await oRead(r, 'c3', 5); await sync(r); await sync(p); ok(eq((await got(p)).rev, { c3: 5 }), 'и дальше идут вместе');
    const w = S.writes().length; for (let k = 0; k < 2; k++) for (const d of [p, r, t, q]) await sync(d);
    const w2 = S.writes().length; for (const d of [p, r, t, q]) await sync(d); ok(S.writes().length === w2 && w2 - w <= 4, 'старое и новое не перетягивают записи друг у друга');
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
      const S = srv(), a = await D(S), b = await D(S); await quiz(a, 3); await login(a); await login(b);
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
      const S = srv(), a = await D(S), b = await D(S, 'new', { skew }); await login(a); await login(b);
      await read(a, 'c0'); await chq(a, { 0: 0 }); await quiz(a, 2); await sync(a); await sync(b);
      await b.evaluate(() => { const x = window.__app.BOOK.nekrasov; x.read.reset(); x.quiz.chReset(); }); await sync(b); await sync(a);
      const c = await got(a); await read(a, 'c1'); await chq(a, { 5: 1 }); await quiz(a, 3); await sync(a); await sync(b); await read(b, 'c4'); await chq(b, { 5: 0 }); await quiz(b, 1); await sync(b); await sync(a);
      const x = await got(a), y = await got(b);
      ok(eq(c.rev, {}) && x.done === 2 && y.done === 2 && x.g[5] === 0 && y.g[5] === 0 && n(x) === 1 && n(y) === 1, `часы второго ${name}: сброс дошёл, новое после него не пропало, «заново» — последнее`);
    }
  });

  part('5. Какой тест продолжить', async (ok, D) => {
    for (const there of [true, false]) {
      const S = srv(), a = await D(S), b = await D(S, 'new', { dark: there }); await quiz(a, 7); await login(a); await quiz(b, 3); await read(b, 'c0'); await chq(b, { 1: 1 }); await login(b); await nap(200);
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
    await p.reload(); await nap(300); await p.locator('text=Отключить код').first().click(); await shot(p, 'otklyuchit'); await p.evaluate(() => window.__app.CLOUD.out()); const w = S.log.length;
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
    const t = await D(S, 'test'), r = await D(S, 'read'); await login(t); await login(r);
    ok(n(await got(t)) === 100 && (await got(t)).st.done && Object.keys((await got(r)).rev).length === B0.length, 'прежние приложения полную запись читают');
    if (await t.isVisible('[data-a="all"]')) await t.click('[data-a="all"]'); if (await t.isVisible('[data-sure]')) await t.click('[data-sure]'); await t.click('.opt[data-o="0"]'); await sync(t); ok(Object.keys(rec(S, 'nkt').g.a).length === 100 && Object.keys(rec(S, 'nkt').q.ans).length === 1, 'и пишут поверх, не теряя ответов после глав');
  });

  part('9. Прежние приложения в том же браузере', async (ok, D) => {
    const S = srv(), r = await D(S, 'read'), ctx = r.context(), t = await D(S, 'test', { ctx }); await oRead(r, 'c0', 16); await oTest(t, 5, true);
    const p = await D(S, 'new', { ctx }); let x = await got(p); ok(x.rev.c0 === 16 && n(x) === 5 && !S.log.length, 'без кода: прогресс прежних подхвачен, в сеть ничего');
    await p.evaluate(() => window.__app.BOOK.nekrasov.read.reset()); await p.reload(); await nap(100); ok(eq((await got(p)).rev, {}), 'сбросили в новом — прежнее не возвращается');
    await oRead(r, 'c2', 4); await oTest(t, 2); await p.reload(); await nap(100); x = await got(p); ok(eq(x.rev, { c2: 4 }) && n(x) === 7, 'продолжили в прежнем — новое добавилось');
    await chq(p, { 4: 0 }); await quiz(p, 2, 0, false); ok(n(await got(t)) === 7 && (await got(r)).rev.c0 === 16, 'записи прежних приложений новое не меняет');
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
