// ===================== Книга в нескольких пересказах =====================
// У каждого пересказа своё чтение, тест и место: ключи b:<книга>:<пересказ>:read|quiz|pos|ask. Тест по части: …:pt:<метка первой главы части>:quiz|ask. Общие: b:<книга>:ver — какой открыт, cz, took.
// Чтение на устройстве — как в progress.js, и ещё ord (порядок вариантов) и fix (ошибки, исправленные при повторении).
// Место: { ch, at, k: тезис вверху экрана, t: когда туда пришли, секунды }.
// В облаке одна запись на книгу, та же, что у прежнего приложения, — v: 1, t: { пересказ: { z, r, a, f, p } }, q: { пересказ: общий тест }:
//   z  сколько раз «Начать заново» с этим кодом → большее; у кого меньше — у того прежнее чтение не считается
//   r  { глава: сколько тезисов открыто }       → большее
//   a  { вопрос: ответ (одна цифра) и время в секундах, base36 } → вместе; ответили по-разному — последний
//   f  [вопросы, исправленные при повторении]   → вместе
//   p  [глава, тезис, время] — место чтения     → последнее; время одно — то, что дальше
//   q  прежнее приложение не знает, но хранит: оно на верхнем уровне. Правила — как у nkt (makeQuiz)
//   s  { пересказ: { метка первой главы части: тест по части } } — с версии 10, вид как у q и ещё full; версия 9 его не знает, но хранит
// Прежнего приложения больше нет, но вид записи не менять: в облаке и на устройствах лежит прогресс учеников.
// Тесты по частям — у пересказа, где частей не меньше двух, а вопросов не меньше PART_MIN: в коротком делить нечего
const PART_MIN = 15;
function partTests(m, key) {
  const nums = (ids) => m.test.map((q, k) => k).filter((k) => ids.includes(m.test[k].ch));
  const l = m.parts.map((p, i) => { const ch = m.chapters.filter((c) => c.part === i).map((c) => c.id); return { id: ch[0], title: p.title, ch, list: nums(ch) }; }).filter((p) => p.list.length);
  return l.length < 2 || m.test.length < PART_MIN ? [] : l.map((p) => Object.assign(p, { quiz: makeQuiz(m, key + 'pt:' + p.id + ':', p) }));
}
function makeRetell(b) {
  const P = 'b:' + b.id + ':', all = {};
  for (const v of b.vers) {
    const m = Object.assign({}, b, v, { id: b.id, vid: v.id }), key = P + v.id + ':';
    all[v.id] = { b: m, key, read: makeReader(m, key), quiz: makeQuiz(m, key), parts: partTests(m, key) };
  }
  const list = Object.values(all), ids = Object.keys(all);
  const posGet = (x) => { const p = store.get(x.key + 'pos', null); return isObj(p) && typeof p.ch === 'string' && isInt(p.k, 1, 99999) ? [p.ch, p.k, isTime(p.t)] : null; };
  const posNewer = (p, q) => !q || p[2] > q[2] || (p[2] === q[2] && p[1] > q[1]);
  const posSet = (x, p) => store.set(x.key + 'pos', { ch: p[0], k: p[1], t: p[2], at: { id: 't' + p[1], d: 12 } });

  // прежнее приложение считает открытые тезисы, это — тезисы вместе с вопросами между ними
  const theses = (c, n) => c.items.slice(0, n).filter((i) => i.k === 't').length;
  // открыто t тезисов с другого устройства. Вопрос после последнего из них открываем, только если на него ответили: иначе он выскочил бы сам, без «Дальше»
  const opened = (c, t, ans) => { let n = 0, k = 0; while (n < c.items.length && (c.items[n].k === 'q' ? k < t || ans[c.items[n].id] !== undefined : k < t)) { if (c.items[n].k === 't') k++; n++; } return t > 0 ? n : 0; };
  const items = (c, t) => { let n = 0, k = 0; while (n < c.items.length && (c.items[n].k === 'q' || k < t)) { if (c.items[n].k === 't') k++; n++; } return t > 0 ? n : 0; };

  // ---------- прогресс прежнего приложения в этом же браузере: берём только новое, сброшенное здесь не возвращаем ----------
  function old(had) {
    had = isObj(had) ? had : {};
    const now = {};
    for (const x of list) {
      const id = x.b.vid, o = foreign(b.oldApp + ':v:' + id), R = x.read, S = R.S(), h = isObj(had[id]) ? had[id] : { rev: {}, ans: [], fix: [] };
      if (!isObj(o)) { if (had[id]) now[id] = had[id]; continue; }
      const rev = isObj(o.rev) ? o.rev : {}, ans = isObj(o.ans) ? o.ans : {}, at = isObj(o.at) ? o.at : {}, fix = isObj(o.fix) ? o.fix : {}, ord = isObj(o.ord) ? o.ord : {};
      for (const c of R.CH) if (isInt(rev[c.id], 1, 9999) && rev[c.id] > (h.rev[c.id] || 0)) S.rev[c.id] = Math.max(S.rev[c.id] || 0, items(c, rev[c.id]));
      for (const q of R.qs) {
        if (isPerm(ord[q]) && !S.ord[q]) S.ord[q] = ord[q];
        if (isInt(ans[q], 0, 3) && !h.ans.includes(q) && S.ans[q] === undefined) { S.ans[q] = ans[q]; S.t[q] = isTime(at[q]); }
        if (fix[q] && !h.fix.includes(q)) S.fix[q] = true;
      }
      const p = foreign(b.oldApp + ':pos:' + id), mine = posGet(x), q = isObj(p) && R.idx[p.ch] !== undefined && isInt(p.k, 1, 99999) ? [p.ch, p.k, isTime(p.t)] : null;
      if (q && JSON.stringify(q) !== JSON.stringify(h.pos) && posNewer(q, mine)) posSet(x, q);
      R.keep();
      now[id] = { rev, ans: Object.keys(ans), fix: Object.keys(fix), pos: q };
    }
    // сколько раз начинали заново с этим кодом: иначе прочитанное до сброса вернулось бы в облако
    if (!store.get(P + 'cz', null)) { const z = foreign(b.oldApp + ':cz'); if (isObj(z)) store.set(P + 'cz', z); }
    return Object.keys(now).length ? now : null;
  }
  if (b.oldApp) { const was = store.get(P + 'took', null), now = old(was); if (now && JSON.stringify(now) !== JSON.stringify(was)) store.set(P + 'took', now); }

  // ---------- облако ----------
  let cloud = null;
  // Счётчик «заново» помним для одного кода. null — код для устройства новый: тогда ничего не стираем, а складываем
  const sig = () => (store.get('c:' + b.cloud + ':cloud', null) || {}).was;
  const zOf = (id) => { const c = store.get(P + 'cz', null); return isObj(c) && c.sig && c.sig === sig() ? (isObj(c.z) && c.z[id]) || 0 : null; };
  const zAll = () => Object.fromEntries(ids.map((id) => [id, zOf(id) || 0]));
  const zSet = (z) => store.set(P + 'cz', { sig: sig(), z });

  function parse(text) {
    const d = JSON.parse(text);
    if (!isObj(d) || !(d.v >= 1)) return null;
    if (d.v > 1) return 'new';
    const pick = (o, f) => Object.fromEntries(Object.entries(isObj(o) ? o : {}).filter(([, v]) => f(v)));
    d.t = isObj(d.t) ? d.t : {};
    for (const id in d.t) {
      const x = d.t[id] = isObj(d.t[id]) ? d.t[id] : {};
      x.z = isInt(x.z, 0, 1e6) ? x.z : 0;
      x.r = pick(x.r, (n) => isInt(n, 0, 9999));
      x.a = pick(x.a, (s) => typeof s === 'string' && /^[0-3][0-9a-z]{1,8}$/.test(s));
      x.f = (Array.isArray(x.f) ? x.f : []).filter((q) => typeof q === 'string');
      if (!(Array.isArray(x.p) && typeof x.p[0] === 'string' && isInt(x.p[1], 0, 99999) && isInt(x.p[2], 0, 1e11))) delete x.p;
    }
    if (d.q !== undefined && !isObj(d.q)) delete d.q;
    if (d.s !== undefined && !isObj(d.s)) delete d.s;
    for (const id in d.s) if (!isObj(d.s[id])) delete d.s[id];
    return d;
  }
  const ansOf = (s) => [+s[0], parseInt(s.slice(1), 36) || 0];
  // запись + всё, что есть на устройстве
  function join(was) {
    const d = was ? JSON.parse(JSON.stringify(was)) : { v: 1, t: {} };
    for (const x of list) {
      const id = x.b.vid, run = x.quiz.join(d.q && x.quiz.norm(d.q[id]));
      if (run) (d.q = d.q || {})[id] = run;
      for (const p of x.parts) {
        const r = p.quiz.join(p.quiz.norm(d.s && d.s[id] && d.s[id][p.id]));
        if (r) ((d.s = d.s || {})[id] = d.s[id] || {})[p.id] = r;
      }
      const R = x.read, S = R.S(), z = zOf(id), pos = posGet(x), none = (n) => ({ z: n, r: {}, a: {}, f: [] });
      let y = d.t[id] || none(0);
      if (z !== null && z < y.z) continue;   // там начали заново, здесь ещё прежнее чтение
      if (z !== null && z > y.z) y = none(z); // начали заново здесь
      for (const c of R.CH) { const n = theses(c, S.rev[c.id] || 0); if (n > (y.r[c.id] || 0)) y.r[c.id] = n; }
      for (const q in S.ans) {
        const t = isTime(S.t[q]), o = y.a[q] && ansOf(y.a[q]);
        if (isInt(S.ans[q], 0, 3) && (!o || (t > o[1] && o[0] !== S.ans[q]))) y.a[q] = S.ans[q] + t.toString(36);
      }
      y.f = [...new Set(y.f.concat(Object.keys(S.fix)))].sort();
      if (pos && posNewer(pos, y.p)) y.p = pos;
      if (y.z || y.p || Object.keys(y.r).length || Object.keys(y.a).length) d.t[id] = y;
    }
    return d;
  }
  // добавить на устройство то, чего здесь нет
  function take(d) {
    const zs = zAll();
    let any = false;
    for (const x of list) {
      const id = x.b.vid, y = d && d.t[id], z = zOf(id), R = x.read;
      if (x.quiz.take(d && d.q && d.q[id])) any = true;
      for (const p of x.parts) if (p.quiz.take(d && d.s && d.s[id] && d.s[id][p.id])) any = true;
      if (!y || (z !== null && z > y.z)) continue;
      zs[id] = y.z;
      let ch = false;
      if (z !== null && z < y.z) { // на другом устройстве начали заново
        if (R.started() && UI.book === b.id && UI.view === 'read' && X.ver === id) toast(`«${x.b.name}» начали заново на другом устройстве`, 4000);
        R.wipe(); store.del(x.key + 'pos'); ch = true;
      }
      const S = R.S();
      for (const q in y.a) {
        const [o, t] = ansOf(y.a[q]);
        if (S.ans[q] === undefined || (S.ans[q] !== o && t >= isTime(S.t[q]))) { S.ans[q] = o; S.t[q] = t; ch = true; }
      }
      for (const c of R.CH) { const n = opened(c, y.r[c.id] || 0, S.ans); if (n > (S.rev[c.id] || 0)) { S.rev[c.id] = n; ch = true; } }
      for (const q of y.f) if (!S.fix[q]) { S.fix[q] = true; ch = true; }
      const pos = posGet(x);
      if (y.p && R.idx[y.p[0]] !== undefined && y.p[1] > 0 && posNewer(y.p, pos) && !(pos && pos[0] === y.p[0] && pos[1] === y.p[1])) { posSet(x, y.p); if (UI.book === b.id && UI.view === 'read' && X.ver === id) farther = y.p[1]; ch = true; }
      if (ch) { any = true; R.keep(); }
    }
    if (JSON.stringify(store.get(P + 'cz', null)) !== JSON.stringify({ sig: sig(), z: zs })) zSet(zs);
    return { any, full: saveFail };
  }
  if (b.cloud) {
    cloud = addCloud(b.cloud, {
      max: b.cloudMax || CL_MAX, parse, join, take, text: (d) => JSON.stringify(sorted(d)),
      empty: () => list.every((x) => logEmpty(x.read.S()) && testsOf(x).every((z) => z.empty()))
    });
    const state = Object.getOwnPropertyDescriptor(cloud, 'state').get, login = cloud.login, out = cloud.out;
    Object.defineProperty(cloud, 'state', { get() { return cloud.on() && list.some((x) => x.quiz.choice()) ? ['pick', 'wait'] : state.call(cloud); } });
    cloud.login = async (text, sure) => { for (const x of list) for (const z of testsOf(x)) z.enter(); return login(text, sure); };
    cloud.out = () => { for (const x of list) for (const z of testsOf(x)) z.exit(); out(); };
    for (const x of list) { x.read.bind(cloud); for (const z of testsOf(x)) z.bind(cloud); }
  }
  for (const x of list) {
    const reset = x.read.reset;
    x.read.reset = () => { if (cloud && cloud.on()) zSet(Object.assign(zAll(), { [x.b.vid]: (zOf(x.b.vid) || 0) + 1 })); store.del(x.key + 'pos'); reset(); }; // с кодом — на всех его устройствах
  }

  // какой пересказ открыт: выбранный; не выбирали — где читали последним; не читали — первый
  const X = {
    all: list, vers: all,
    get ver() {
      const v = store.get(P + 'ver', null);
      if (all[v]) return v;
      const on = list.filter((x) => x.read.started()).sort((p, q) => ((posGet(q) || [])[2] || 0) - ((posGet(p) || [])[2] || 0));
      return (on[0] || list[0]).b.vid;
    },
    set ver(v) { if (all[v]) store.set(P + 'ver', v); },
    get now() { return all[X.ver]; },
    get b() { return X.now.b; }, get key() { return X.now.key; }, get read() { return X.now.read; }, get quiz() { return X.now.quiz; }, get parts() { return X.now.parts; },
    // новое место на экране: в облако уйдёт, когда приложение свернут
    moved() { if (cloud) cloud.touch(); }
  };
  return X;
}
const testsOf = (x) => [x.quiz, ...x.parts.map((p) => p.quiz)]; // общий тест и тесты по частям
let farther = 0; // на другом устройстве дочитали дальше, чем открыто здесь: тезис

// ===================== Все книги =====================
// BOOK[книга] — { all: [пересказы; у обычной книги — она сама], b, key: начало ключей, read, quiz }; у книги с пересказами b, key, read, quiz — открытого
const BOOK = {};
for (const b of BOOKS) {
  if (b.vers) { BOOK[b.id] = makeRetell(b); continue; }
  const key = 'b:' + b.id + ':', x = BOOK[b.id] = { b, key, read: makeReader(b, key), quiz: makeQuiz(b, key), parts: [] };
  x.all = [x];
  // прогресс прежних приложений: они живут на том же адресе github.io, и в том же браузере их записи видны
  const took = store.get(key + 'took', {}), now = {};
  if (b.oldRead) now.read = x.read.old(took.read);
  if (b.oldTest) now.test = x.quiz.old(took.test);
  if ((now.read || now.test) && JSON.stringify(now) !== JSON.stringify(took)) store.set(key + 'took', now);
}
