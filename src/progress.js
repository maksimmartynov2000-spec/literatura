// ===================== Прогресс книги и облако =====================
// На устройстве у каждой книги (ключи b:<книга>:…):
//   read — чтение: { rev: {глава: сколько пунктов открыто}, ans: {вопрос: вариант}, t: {глава или вопрос: когда, секунды}, z: когда начали заново, zk: для какого кода z сверено }
//   chq  — вопросы после глав: то же, только ans: {номер вопроса теста с нуля: вариант}
//   quiz — общий тест: { id: время начала, list, i, ord, ans, at: секунды от начала, done }
//   (у книги в нескольких пересказах — свои у каждого: b:<книга>:<пересказ>:…, см. retell.js)
//   pos  — где читали; took — что уже взято из прежних приложений; ask — выбор «какой тест продолжить»
// В облаке две записи книги, те же, что у прежних приложений:
//   чтение (nkz): { v: 1, z, r: {глава: [открыто, t]}, a: {вопрос: [вариант, t]} }
//   тест (nkt):   { v: 1, q: общий тест, g: { z, a } } — g (вопросы после глав) прежний тест не знает, но хранит: он рядом с q, не внутри
// Прежних приложений больше нет, но вид записей не менять: в облаке и на устройствах лежит прогресс учеников.
const CL_MAX = 4000; // предел записи на сервере, знаков

// ---------- журнал: открытое и ответы со временем ----------
const isTime = (t) => (Number.isFinite(t) && t >= 0 ? Math.floor(t) : 0);
const sorted = (x) => (Array.isArray(x) ? x.map(sorted) : isObj(x) ? Object.fromEntries(Object.keys(x).sort().map((k) => [k, sorted(x[k])])) : x);
const logNew = () => ({ rev: {}, ans: {}, t: {} });
function logNorm(x) {
  const S = Object.assign(logNew(), isObj(x) ? x : {});
  for (const k of ['rev', 'ans', 't']) if (!isObj(S[k])) S[k] = {};
  return S;
}
// время правки — позже последнего сброса и прежней правки, даже если часы устройства отстают
const logStamp = (S, k) => Math.max(nowS(), (S.z || 0) + 1, isTime(S.t[k]) + 1);
const logEmpty = (S) => !Object.keys(S.rev).length && !Object.keys(S.ans).length;
// с кодом сброс помечается временем и стирает прежнее на всех устройствах; без кода — только здесь, и после входа прогресс вернётся
const logReset = (S, on) => (on ? Object.assign(logNew(), { z: Math.max(nowS(), (S.z || 0) + 1, ...Object.values(S.t).map(isTime)), zk: S.zk }) : logNew());
function logParse(d) {
  const pick = (o, lo) => Object.fromEntries(Object.entries(isObj(o) ? o : {}).filter(([, x]) => Array.isArray(x) && Number.isInteger(x[0]) && x[0] >= lo).map(([k, x]) => [k, [x[0], isTime(x[1])]]));
  return Object.assign({}, d, { r: pick(d.r, 1), a: pick(d.a, 0), z: isTime(d.z) });
}
// запись + всё, что есть на устройстве: открытое — большее, ответы — последние; старше сброса — не считается
function logJoin(was, S) {
  const d = was ? JSON.parse(JSON.stringify(was)) : { z: 0, r: {}, a: {} };
  const z = Math.max(d.z || 0, S.z || 0), live = (t) => z === 0 || t > z;
  d.z = z;
  for (const m of [d.r, d.a]) for (const k of Object.keys(m)) if (!live(m[k][1])) delete m[k];
  for (const k in S.rev) {
    const n = S.rev[k], t = isTime(S.t[k]), q = d.r[k];
    if (Number.isInteger(n) && n >= 1 && live(t)) d.r[k] = q ? [Math.max(q[0], n), Math.max(q[1], t)] : [n, t];
  }
  for (const k in S.ans) {
    const o = S.ans[k], t = isTime(S.t[k]), q = d.a[k];
    if (Number.isInteger(o) && live(t) && (!q || t > q[1] || (t === q[1] && o > q[0]))) d.a[k] = [o, t];
  }
  return d;
}
// добавить на устройство то, чего здесь нет. know: { ch: Set глав, q: {вопрос: сколько вариантов} }. Возвращает [видимое изменилось, что-то изменилось]
function logTake(d, S, know, sig) {
  if (!d) d = { z: 0, r: {}, a: {} };
  let any = false, ch = false;
  const z = d.z || 0;
  if (S.zk !== sig) {
    // первая встреча с этим кодом: прогресс устройства добавляется к коду, даже если код когда-то сбрасывали
    if (z > 0) { const t = Math.max(nowS(), z + 1); for (const k of Object.keys(S.rev).concat(Object.keys(S.ans))) if (isTime(S.t[k]) <= z) S.t[k] = t; }
    S.z = z; S.zk = sig; ch = true;
  } else if (z > (S.z || 0)) {
    for (const m of [S.rev, S.ans]) for (const k of Object.keys(m)) if (isTime(S.t[k]) <= z) { delete m[k]; delete S.t[k]; any = true; }
    S.z = z; ch = true;
  }
  const old = (t) => S.z > 0 && t <= S.z;
  for (const k in d.r) {
    const [n, t] = d.r[k];
    if (!know.ch.has(k) || old(t)) continue;
    if (!(S.rev[k] >= n)) { S.rev[k] = n; any = true; }
    if (isTime(S.t[k]) < t) { S.t[k] = t; ch = true; }
  }
  for (const k in d.a) {
    const [o, t] = d.a[k], lo = S.ans[k], lt = isTime(S.t[k]);
    if (!(k in know.q) || o >= know.q[k] || old(t)) continue;
    if (lo === undefined || (lo !== o && (t > lt || (t === lt && o > lo)))) { S.ans[k] = o; S.t[k] = t; any = true; }
  }
  return [any, any || ch];
}

// ---------- личный код: один на все записи ----------
// У каждой записи своё облако (cloudMake); CLOUD собирает их для окна «Личный код»: вход, состояние и отключение — разом.
const CLOUDS = []; // { c: облако, get, set }
function addCloud(name, own) {
  const get = (k, d) => store.get('c:' + name + ':' + k, d), set = (k, v) => store.set('c:' + name + ':' + k, v);
  const c = cloudMake(Object.assign({ app: name, max: CL_MAX, get, set, del: (k) => store.del('c:' + name + ':' + k), count: () => 0, less: (d) => d, busy: () => Date.now() < handTill || Date.now() < moveTill, fresh: () => refresh() }, own));
  c.changed = () => { x.fail = failing(c.state[0]); CLOUD.changed(); cloudWatch(); };
  c.sig = () => { const x = get('cloud', null); return x && x.code ? cloudSig(x.code) : ''; };
  const x = { c, get, set, fail: false }; // fail — не удалось сохранить уже в этот запуск, а не когда-то раньше
  CLOUDS.push(x);
  return c;
}
// Сколько уже не удаётся сохранить: ключ clw — когда не вышло впервые. Сохранилось или код отключили — ключа нет.
const failing = (k) => ['net', 'offline', 'busy'].includes(k), CLOUD_LATE = 864e5;
function cloudWatch() {
  const bad = CLOUDS.some(({ get }) => { const s = get('cloud', null) || {}; return s.code && s.d && ['net', 'busy'].includes(s.e); }), was = store.get('clw', 0);
  if (!bad) { if (was) store.del('clw'); } else if (!(was > 0 && was <= Date.now())) store.set('clw', Date.now());
  cloudNote();
}
// что сказать на полке: только то, где нужен сам ученик. «Нет интернета, сохранится позже» — не сюда
function cloudTrouble() {
  if (!CLOUD.on()) return '';
  const [k, tone] = CLOUD.state;
  if (tone === 'bad') return { code: 'Личный код не принят.', off: 'Личный код отключён.', size: 'Прогресс не помещается в облако.' }[k] || 'Прогресс не сохраняется в облаке.';
  return CLOUDS.some((x) => x.fail) && Date.now() - store.get('clw', Date.now()) > CLOUD_LATE ? 'Прогресс больше суток не сохраняется в облаке.' : '';
}
// палец на экране или страница ещё едет — экран не трогаем, из облака заберём чуть позже
let handTill = 0, moveTill = 0;
document.addEventListener('pointerdown', () => { handTill = Infinity; }, true);
for (const k of ['pointerup', 'pointercancel']) document.addEventListener(k, () => { handTill = Date.now() + 300; }, true);
window.addEventListener('scroll', () => { moveTill = Date.now() + 400; }, { passive: true });

const CLOUD = {
  changed() { /* окно закрыто */ },
  on: () => CLOUDS.some((x) => x.c.on()),
  empty: () => CLOUDS.every((x) => x.c.empty()),
  cut: 0,
  get code() { const x = CLOUDS.find((y) => y.c.on()); return x ? x.c.code : ''; },
  get state() {
    const all = CLOUDS.filter((x) => x.c.on()).map((x) => x.c.state);
    return all.find((s) => s[1] === 'bad') || all.find((s) => s[0] === 'pick') || all.find((s) => s[1] !== 'ok') || ['ok', 'ok'];
  },
  save() { for (const { c } of CLOUDS) if (c.on() && c.state[1] === 'wait') c.save(); },
  again() { for (const { c } of CLOUDS) if (c.on() && c.state[1] === 'bad') c.again(); },
  out() { for (const { c } of CLOUDS) c.out(); },
  // Код проверяет первая запись; остальные подключаются следом. Не прочиталась какая-то сразу (связь пропала) —
  // код уже верный, поэтому она подключена тоже и заберёт своё сама.
  async login(text, sure) {
    const code = cloudCode(text);
    if (!code) return 'form';
    if (!cloudCan()) return 'old';
    if (!CLOUDS.length) return 'app';
    if (!sure && CLOUDS.some((x) => { const s = x.get('cloud', null) || {}; return s.was && s.was !== cloudSig(code) && !x.c.empty(); })) return 'other';
    const [first, ...rest] = CLOUDS, r = await first.c.login(text, true);
    if (r !== '') return r;
    await Promise.all(rest.map(async (x) => { const e = await x.c.login(text, true); if (e) this.join(x, code); }));
    return '';
  },
  join(x, code) { x.set('cloud', { code, was: cloudSig(code), d: 1 }); x.c.sync({ read: 1 }); },
  start() {
    const code = this.code;
    if (code) for (const x of CLOUDS) if (!x.c.on()) x.set('cloud', { code, was: cloudSig(code), d: 1 }); // появилась новая книга — код для неё тот же
    for (const { c } of CLOUDS) c.start();
  }
};
Object.assign(CLOUD_TXT, {
  ok: 'Прогресс сохраняется',
  size: 'Прогресс не помещается в облако. Он остался на устройстве.',
  new: 'В облаке прогресс из новой версии приложения. Сверните приложение и откройте снова — оно обновится.',
  pick: 'Выберите, какой тест продолжить'
});
CLOUD_IN.new = 'В облаке прогресс из новой версии приложения. Сначала обновите приложение: сверните его и откройте снова.';
CLOUD_IN.old = 'Этот браузер слишком старый для облака. Прогресс остаётся на устройстве.';

// ---------- чтение ----------
// P — начало ключей; b.vid — это один из пересказов книги: облако у них общее (retell.js), время сброса не пишется, есть порядок вариантов и исправленные ошибки
function makeReader(b, P) {
  const K = P + 'read', fresh = () => (b.vid ? Object.assign(logNew(), { ord: {}, fix: {} }) : logNew());
  let S = logNorm(store.get(K, null)), cloud = null;
  if (b.vid) for (const k of ['ord', 'fix']) if (!isObj(S[k])) S[k] = {};
  const keep = () => store.set(K, S);
  const save = () => { keep(); if (cloud) { cloud.touch(); cloud.save(); } };
  const CH = b.chapters, idx = Object.fromEntries(CH.map((c, i) => [c.id, i]));
  const know = { ch: new Set(CH.map((c) => c.id)), q: {} };
  for (const c of CH) for (const x of c.items) if (x.k === 'q') know.q[x.id] = x.opts.length;

  const rev = (c) => Math.max(0, Math.min(S.rev[c.id] || 0, c.items.length));
  // прочитана: открыта до конца и на последний вопрос ответили; в пересказах — на все (без ответа дальше не пускает)
  const done = (c) => { const z = c.items[c.items.length - 1]; if (b.vid) return rev(c) >= c.items.length && c.items.every((x) => x.k !== 'q' || S.ans[x.id] !== undefined); return rev(c) >= c.items.length && (z.k !== 'q' || S.ans[z.id] !== undefined); };
  const R = {
    S: () => S, CH, idx, rev, done, qs: Object.keys(know.q),
    share: (c) => (done(c) ? 1 : Math.max(0, rev(c) - 1) / c.items.length),
    // вопрос, без ответа на который дальше не пускает
    pending: (c) => (done(c) ? null : c.items.slice(0, rev(c)).find((x) => x.k === 'q' && S.ans[x.id] === undefined) || null),
    count: () => CH.filter(done).length,
    started: () => !logEmpty(S),
    // открыть следующий тезис или вопрос. До версии 5 глава открывалась кусками до вопроса: такие сохранения читаются так же —
    // это по-прежнему «сколько пунктов главы открыто»
    more(c) {
      const n = rev(c) + 1;
      if (n > c.items.length) return;
      S.rev[c.id] = n; S.t[c.id] = logStamp(S, c.id); save();
    },
    answer(id, o) { if (S.ans[id] !== undefined) return; S.ans[id] = o; S.t[id] = logStamp(S, id); save(); },
    reset() { S = b.vid ? fresh() : logReset(S, !!cloud && cloud.on()); save(); },
    // порядок вариантов: в пересказах верный записан первым, поэтому перемешиваем и запоминаем
    order(x) {
      if (!b.vid) return x.opts.map((_, i) => i);
      if (!isPerm(S.ord[x.id])) { S.ord[x.id] = shuffle([0, 1, 2, 3]); keep(); }
      return S.ord[x.id];
    },
    fixed(id) { if (!S.fix[id]) { S.fix[id] = true; save(); } },
    keep, bind(c) { cloud = c; }, wipe() { S = fresh(); },
    // прочитанное в прежнем приложении на этом же устройстве. had — что уже взяли раньше: берём только новое, сброшенное не возвращаем
    old(had) {
      const o = foreign(b.oldRead);
      if (!isObj(o)) return had;
      const x = logNorm(o), first = !had;
      // самые старые записи не знали, открывали ли главу из одного пункта: такие считались прочитанными
      if (o.v === undefined) for (const c of CH) if (c.items.length === 1 && x.rev[c.id] === undefined) x.rev[c.id] = 1;
      had = had || logNew();
      if (first && logEmpty(S)) S = Object.assign({}, x.z ? { z: isTime(x.z), zk: x.zk } : {}, fresh());
      const time = (k) => Math.max(isTime(x.t[k]), S.z ? S.z + 1 : 0);
      for (const k in x.rev) if (know.ch.has(k) && isInt(x.rev[k], 1, 9999) && x.rev[k] > (had.rev[k] || 0) && x.rev[k] > (S.rev[k] || 0)) { S.rev[k] = x.rev[k]; S.t[k] = Math.max(isTime(S.t[k]), time(k)); }
      for (const k in x.ans) if (k in know.q && isInt(x.ans[k], 0, know.q[k] - 1) && had.ans[k] === undefined && S.ans[k] === undefined) { S.ans[k] = x.ans[k]; S.t[k] = time(k); }
      keep();
      return { rev: x.rev, ans: x.ans };
    }
  };
  if (b.cloudRead) R.cloud = cloud = addCloud(b.cloudRead, {
    parse(text) { const d = JSON.parse(text); return !isObj(d) || !(d.v >= 1) ? null : d.v > 1 ? 'new' : logParse(d); },
    text: (d) => JSON.stringify(sorted(d)),
    join: (d) => Object.assign({ v: 1 }, logJoin(d, S)),
    take(d) { const [any, ch] = logTake(d, S, know, cloud.sig()), ok = !ch || keep(); return { any: any && ok, full: !ok }; },
    empty: () => logEmpty(S)
  });
  return R;
}

// ---------- тест: общий и вопросы после глав ----------
// Правила объединения общего теста — как в прежнем приложении: одно прохождение (id совпал) складывается, на один вопрос остаётся ответ,
// данный раньше; разные прохождения — остаётся начатое позже, а при входе по коду спрашиваем, какое продолжить.
const isPerm = (o) => Array.isArray(o) && o.length === 4 && [0, 1, 2, 3].every((x) => o.includes(x));
// part — это тест по части книги: { id, list: номера вопросов }. Отличия от общего: помнит счёт последнего полного прохождения —
// full: [верно, всего, 1 — сейчас повторяют ошибки]; при входе по коду не спрашивает, а оставляет то прохождение, где сделано больше.
function makeQuiz(b, P, part) {
  const Q = b.test, N = Q.length;
  let st = store.get(P + 'quiz', null), G = logNorm(store.get(P + 'chq', null)), cloud = null, last = null; // last — тест из последней прочитанной записи
  const know = { ch: new Set(), q: Object.fromEntries(Q.map((q, k) => [k, 4])) };
  const byNum = (o) => Object.keys(isObj(o) ? o : {}).filter((k) => isInt(+k, 0, N - 1)).sort((x, y) => x - y);
  // тест из записи или с устройства — в одном виде; не читается — null
  function norm(q) {
    if (!isObj(q) || !Array.isArray(q.list) || !q.list.length || !q.list.every((k) => isInt(k, 0, N - 1))) return null;
    const ord = {}, ans = {}, at = {};
    for (const k of byNum(q.ord)) if (isPerm(q.ord[k])) ord[k] = q.ord[k].slice();
    for (const k of byNum(q.ans)) if (isInt(q.ans[k], 0, 3)) ans[k] = q.ans[k];
    for (const k of byNum(q.at)) if (ans[k] !== undefined && isInt(q.at[k], 0, 1e9)) at[k] = q.at[k];
    const r = { id: isInt(q.id, 1, 1e15) ? q.id : 0, list: q.list.slice(), i: isInt(q.i, 0, q.list.length - 1) ? q.i : 0, ord, ans, at, done: !!q.done }, f = q.full;
    // прошли всё заново до конца — прежний счёт больше не нужен
    if (part && Array.isArray(f) && isInt(f[1], 1, N) && isInt(f[0], 0, f[1]) && !(r.done && !f[2])) r.full = [f[0], f[1], f[2] ? 1 : 0];
    return r;
  }
  st = norm(st);
  const count = (q) => (q ? q.list.filter((k) => q.ans[k] !== undefined).length : 0);
  const same = (x, y) => JSON.stringify(x) === JSON.stringify(y);
  const ask = () => store.get(P + 'ask', null);
  const keep = () => store.set(P + 'quiz', st);
  const save = () => { keep(); if (cloud) { cloud.touch(); cloud.save(); } };
  function merge(c, m) { // c — из облака, m — здешний
    if (!c || !m) return c || m;
    if (c.id !== m.id) return m.id > c.id ? m : c;
    const r = { id: c.id, list: c.list, i: 0, ord: {}, ans: {}, at: {}, done: c.done || m.done };
    if (c.full || m.full) r.full = c.full || m.full;
    const t = (q, k) => (q.at[k] === undefined ? -1 : q.at[k]); // ответ без времени — самый ранний
    for (const k of byNum(Object.assign({}, c.ans, m.ans, c.ord, m.ord))) {
      const hc = c.ans[k] !== undefined, hm = m.ans[k] !== undefined;
      const w = hc && hm ? (t(m, k) < t(c, k) ? m : c) : hc ? c : hm ? m : c.ord[k] ? c : m;
      if (w.ans[k] !== undefined) r.ans[k] = w.ans[k];
      if (w.at[k] !== undefined) r.at[k] = w.at[k];
      if (w.ord[k]) r.ord[k] = w.ord[k].slice();
    }
    const free = r.list.findIndex((k) => r.ans[k] === undefined);
    if (free < 0) r.done = true;
    r.i = free < 0 ? r.list.length - 1 : free;
    return norm(r);
  }
  function mine() {
    const m = norm(st);
    if (m && !m.id) { st.id = m.id = Date.now(); keep(); } // прохождение из старых версий — без номера
    return m;
  }
  // вход по коду: что делать со здешним и облачным. true — ждём выбора человека
  function first(c) {
    const a = ask();
    if (!a) return false;
    if (a !== 'first') return true;
    store.del(P + 'ask');
    const m = mine(), nm = count(m), nc = count(c);
    if (!m || !c || m.id === c.id) return false;
    if (!nm) { st = c; keep(); return false; }
    if (!nc) { st.id = Math.max(m.id, c.id + 1); keep(); return false; }
    if (part) {
      const did = (q) => count(q) + (q.full ? q.full[1] : 0), d = did(m) - did(c);
      if (d > 0 || (d === 0 && m.id > c.id)) st.id = Math.max(m.id, c.id + 1); else st = c;
      keep(); return false;
    }
    store.set(P + 'ask', { q: c });
    setTimeout(refresh, 0);
    return true;
  }
  function takeRun(c) {
    const before = JSON.stringify(st);
    if (first(c) || !c) return JSON.stringify(st) !== before;
    last = c;
    const m = mine(), q = merge(c, m);
    if (same(q, m)) return JSON.stringify(st) !== before;
    // открытый вопрос под руками не меняем: возьмём по «Дальше» или когда с него уйдут. Но если он уже отвечен на другом устройстве — сразу к следующему
    if (UI.view === 'q' && UI.book === b.id && quizNow() === Z && m) {
      const k = st.list[st.i];
      if (st.ans[k] !== undefined || q.id !== m.id || q.ans[k] === undefined) return false;
    }
    st = q; keep();
    return true;
  }

  const Z = {
    Q, N, count,
    get st() { return st; },
    get cur() { return st.list[st.i]; },
    wrong: () => (st ? st.list.filter((k) => st.ans[k] !== undefined && st.ans[k] !== 0) : []),
    going: () => !!st && !st.done && count(st) > 0,
    fin: () => !!st && st.done,
    // номер нового прохождения больше прежнего, даже если часы устройства отстают
    // err — повторяют ошибки
    start(list, err) {
      const s = part && Z.score();
      st = Object.assign({ id: Math.max(Date.now(), ((st && st.id) || 0) + 1, ((last && last.id) || 0) + 1), list, i: 0, ord: {}, ans: {}, at: {}, done: false }, s ? { full: [s.good, s.all, err ? 1 : 0] } : {});
      save();
    },
    all: () => (part ? part.list.slice() : Q.map((q, k) => k)),
    // тест по части: счёт последнего полного прохождения и сколько ошибок потом исправили; ни разу не дошли до конца — null
    score() {
      if (!st) return null;
      const w = Z.wrong().length, n = st.list.length;
      if (!st.full) return st.done ? { good: n - w, all: n, bad: w, fixed: 0 } : null;
      const [good, all, err] = st.full, bad = all - good;
      return { good, all, bad, fixed: err ? Math.max(0, bad - n + count(st) - w) : 0 };
    },
    order(k) { if (!st.ord[k]) { st.ord[k] = shuffle([0, 1, 2, 3]); keep(); } return st.ord[k]; },
    answer(o) {
      const k = Z.cur;
      if (st.ans[k] !== undefined) return;
      st.ans[k] = o;
      if (st.id) (st.at = st.at || {})[k] = Math.max(0, Math.round((Date.now() - st.id) / 1000));
      save();
    },
    // «Дальше»: сначала то, что уже пришло из облака (без ожидания сети), — отвеченное на другом устройстве снова не решать
    next() {
      const m = cloud && cloud.on() && last && !ask() ? mine() : null;
      if (m && last.id > m.id) { st = last; keep(); return 'new'; } // там начали заново: продолжать прежнее незачем, ответы пропали бы
      if (m && last.id === m.id) {
        const q = merge(last, m), free = q.list.findIndex((k) => q.ans[k] === undefined);
        if (free !== m.i + 1 || q.done) { st = q; save(); return ''; }
      }
      const free = st.list.findIndex((k, i) => i > st.i && st.ans[k] === undefined), left = st.list.findIndex((k) => st.ans[k] === undefined);
      if (free >= 0) st.i = free; else if (left >= 0) st.i = left; else { st.done = true; if (part) st = norm(st); }
      save();
      return '';
    },
    // ---------- вопросы после глав ----------
    ofCh: part ? {} : Object.fromEntries(b.chapters.map((c) => [c.id, Q.map((q, k) => k).filter((k) => !b.vid && Q[k].ch === c.id)])), // в пересказах вопросы стоят в самом чтении
    chAns: (k) => G.ans[k],
    chAnswer(k, o) { G.ans[k] = o; G.t[k] = logStamp(G, k); store.set(P + 'chq', G); if (cloud) { cloud.touch(); cloud.save(); } },
    chReset() { G = logReset(G, !!cloud && cloud.on()); store.set(P + 'chq', G); if (cloud) { cloud.touch(); cloud.save(); } },
    // ---------- «какой тест продолжить» ----------
    choice() { const a = ask(); return isObj(a) && a.q && st ? { here: norm(st), there: a.q } : null; },
    pick(there) {
      const a = ask();
      if (!isObj(a) || !a.q) return;
      if (there) st = norm(a.q); else st.id = Math.max(Date.now(), (a.q.id || 0) + 1); // здешний — новее облачного
      keep(); store.del(P + 'ask');
      if (cloud) { cloud.touch(); cloud.sync({ read: 1 }); }
    },
    // для общей записи пересказов: добавить здешнее, взять чужое, вошли по коду, отключили код
    bind(c) { Z.cloud = cloud = c; },
    join: (q) => (ask() ? q : merge(q, mine())),
    take: (q) => takeRun(norm(q)),
    norm,
    enter() { if (!ask() && !(part && !count(norm(st)))) store.set(P + 'ask', 'first'); },
    exit() { store.del(P + 'ask'); },
    empty: () => !count(norm(st)),
    // тест из прежнего приложения на этом же устройстве
    old(had) {
      const x = norm(foreign(b.oldTest));
      if (!x) return had;
      if (!count(st)) { if (!had || (had.id || 0) < x.id || had.n < count(x)) st = x; } else if (x.id && x.id === st.id) st = merge(x, norm(st));
      keep();
      return { id: x.id, n: count(x) };
    }
  };
  if (b.cloudTest) {
    Z.cloud = cloud = addCloud(b.cloudTest, {
      parse(text) {
        const d = JSON.parse(text);
        if (!isObj(d) || !(d.v >= 1)) return null;
        if (d.v > 1) return 'new';
        return Object.assign({}, d, { v: 1, q: norm(d.q) }, isObj(d.g) ? { g: sorted(logParse(d.g)) } : {}); // незнакомое остаётся как есть
      },
      text: (d) => JSON.stringify(d),
      join(was) {
        const d = Object.assign({ v: 1, q: null }, was), g = logJoin(d.g, G);
        if (g.z || Object.keys(g.a).length) d.g = sorted(g);
        if (!ask()) d.q = merge(d.q, mine());
        return d;
      },
      take(d) {
        const [any, ch] = logTake(d && d.g, G, know, cloud.sig()), ok = !ch || store.set(P + 'chq', G);
        return { any: takeRun(d && d.q) || (any && ok), full: !ok || saveFail };
      },
      empty: () => !count(norm(st)) && logEmpty(G)
    });
    // пока ждём выбора — так и сказать в карточке кода
    const state = Object.getOwnPropertyDescriptor(cloud, 'state').get;
    Object.defineProperty(cloud, 'state', { get() { return Z.choice() && cloud.on() ? ['pick', 'wait'] : state.call(cloud); } });
    // каждый вход по коду: сначала сравнить здешнее и облачное
    const login = cloud.login, out = cloud.out;
    cloud.login = async (text, sure) => {
      if (!ask()) store.set(P + 'ask', 'first');
      return login(text, sure); // не прочиталось сразу — сравним, когда прочитается; не вошли совсем — уберёт CLOUD.login
    };
    cloud.out = () => { store.del(P + 'ask'); out(); };
  }
  return Z;
}
