// ===================== Экраны =====================
// home — полка; book — книга (tab: read или test); read — глава; peek — глава целиком «перечитать» (прогресс не меняет);
// cq — вопросы после главы (или, с отметкой fix, повторение ошибок из чтения); q — вопрос общего теста; end — его итог.
// wait — текст книги ещё не взят: ждём или «Нет связи». Сам по себе не запоминается: человек остаётся там, где был (WAIT.snap).
const ICON = {
  back: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>',
  list: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6.5h16M4 12h16M4 17.5h11"/></svg>',
  cloud: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 18.5h10a4 4 0 0 0 .6-7.95A6 6 0 0 0 6.1 9.6 4.5 4.5 0 0 0 7 18.5z"/></svg>',
  go: '<svg class="go" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg>',
  x: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/></svg>',
  aa: '<span class="aa" aria-hidden="true">А<small>а</small></span>'
};
// cq: { ch, list, i, ord, ans } — проход по вопросам главы; peek: { ch, th, from: экран, куда вернуться }
// hold — глава, в которой только что открыли последний тезис: её конец («К уроку», вопросы) покажет ещё одно «Дальше»
// pt — какой тест на экранах q и end: метка части или null — общий
const UI = { hold: null, view: 'home', book: null, tab: 'read', ch: null, cq: null, peek: null, pt: null, sheet: null };
const VIEWS = { home: viewHome, book: viewBook, read: viewRead, peek: viewPeek, cq: viewCq, q: viewQ, end: viewEnd, wait: viewWait };
const WITH_TEXT = ['read', 'peek', 'cq', 'q', 'end']; // экраны, которым нужен текст книги
const cur = () => BOOK[UI.book];
const chOf = (x, id) => x.read.CH[x.read.idx[id]];
const partOf = (x, id) => x.parts.find((p) => p.id === id) || null;
const quizOf = (x, id) => { const p = id && partOf(x, id); return id ? p && p.quiz : x.quiz; };
const quizNow = () => quizOf(cur(), UI.pt);
// название главы и где она в книге: «Глава I. Поп» → «Поп» и «Глава I»; в пересказах это записано отдельно (kick)
const nameOf = (c) => { const m = !c.kick && c.title.match(/^(Глава\s[^\s.]+)\.\s(.+)$/); return m ? [m[2], m[1]] : [c.title, c.kick || '']; };
const titleOf = (c) => nameOf(c)[0];
// то, что уже стоит в заголовке части над списком, не повторяем: «Том 1, часть 1, главы I–IV» → «главы I–IV»
function placeOf(c) {
  const p = cur().b.parts[c.part], flat = (t) => t.replace(/\s/g, ' '), up = [p.title, ...p.sub.split(/,\s/)].map(flat), l = nameOf(c)[1].split(/,\s/);
  while (l.length && up.includes(flat(l[0]))) l.shift();
  return l.join(', ');
}
// для кнопок и шапки: если так называется не одна глава, — вместе с частью
const shortOf = (c) => (cur().read.CH.some((x) => x !== c && titleOf(x) === titleOf(c)) ? cur().b.parts[c.part].title + '. ' : '') + titleOf(c);
const words = (n, l) => `${n}&nbsp;${plural(n, ...l)}`, QS = ['вопрос', 'вопроса', 'вопросов'];
const dots = (l) => `<small class="dots">${l.filter(Boolean).map((t) => `<span>${t}</span>`).join(' ')}</small>`; // через точку; в начале и в конце строки точки не бывает
const btn = (a, text, cls, data) => `<button type="button" class="btn ${cls || 'wide'}" data-a="${a}"${data || ''}>${text}</button>`;
const of = (n, m) => `${n}&nbsp;из&nbsp;${m}`;

// экран, который можно показать: в сохранении прежней версии может быть то, чего уже нет
function fits(s) {
  const x = BOOK[s.book], has = (id) => x.read.idx[id] !== undefined;
  if (s.view === 'home') return true;
  if (!x || !VIEWS[s.view]) return false;
  if (s.view === 'wait') return !!WAIT;
  if (s.view === 'read') return has(s.ch);
  if (s.view === 'peek') return isObj(s.peek) && has(s.peek.ch) && isObj(s.peek.from) && s.peek.from.view !== 'peek' && fits(s.peek.from);
  if (s.view === 'cq') return isObj(s.cq) && (s.cq.fix ? !!x.b.vid : has(s.cq.ch)) && Array.isArray(s.cq.list) && s.cq.list.length > 0 && s.cq.list.every((k) => isInt(k, 0, x.quiz.N - 1)) && isInt(s.cq.i, 0, s.cq.list.length) && isObj(s.cq.ord) && isObj(s.cq.ans);
  const Z = quizOf(x, s.pt);
  if (s.view === 'q') return !!Z && !!Z.st && !Z.st.done;
  if (s.view === 'end') return !!Z && Z.fin();
  return true;
}
const snap = () => (UI.view === 'wait' ? WAIT.snap : { view: UI.view, book: UI.book, tab: UI.tab, ch: UI.ch, cq: UI.cq, peek: UI.peek, pt: UI.pt, ver: BOOK[UI.book] ? BOOK[UI.book].ver : undefined });

function draw() {
  VIEWS[UI.view]();
  if (UI.view === 'wait') return;
  if (UI.view === 'book') TEXT.need(UI.book); // пока выбирают главу, текст уже берётся
  store.set('ui', snap());
  if (UI.book) store.set('book', UI.book);
  if (UI.book && UI.view !== 'home' && UI.view !== 'book' && cur().vers) cur().ver = cur().ver; // читают этот пересказ — он и остаётся открытым
}
// ---------- текст книги ещё не взят ----------
// WAIT = { run: что сделать, когда он появится; from: экран, с которого уходили; snap: что вернуть, если приложение закроют; err: '' | 'net' | 'gone'; slow: ждём заметно долго }
let WAIT = null;
// сделать, когда текст открытой книги на месте. Он уже есть — сразу, без промежуточного экрана
function withText(run, s) {
  const id = UI.book;
  if (TEXT.ok[id]) { run(); return true; }
  leave();
  const w = WAIT = { run, from: UI.view === 'wait' ? 'book' : UI.view, snap: s || snap(), err: '', slow: false, id };
  UI.view = 'wait'; AT = null;
  draw();
  window.scrollTo({ top: 0, behavior: 'instant' });
  waitLoad(w);
  return false;
}
async function waitLoad(w) {
  const here = () => WAIT === w && UI.view === 'wait' && UI.book === w.id;
  w.err = ''; w.slow = false;
  setTimeout(() => { if (here() && !w.err) { w.slow = true; draw(); } }, 400); // с устройства текст берётся мгновенно — надписью не мигаем
  const e = await TEXT.need(w.id);
  if (!here()) return;
  if (e) { w.err = e; draw(); return; }
  WAIT = null; UI.view = w.from;
  w.run();
}
// «Попробовать ещё раз». Файла на сайте уже нет — нужна новая версия приложения: она откроется на этом же месте
async function waitAgain() {
  const w = WAIT, gone = w.err === 'gone';
  w.err = ''; w.slow = true; draw();
  if (gone) {
    await updCheck();
    if (WAIT !== w || updGo()) return;
  }
  await waitLoad(w);
  // страница сама взята из кэша браузера, а на сайте уже другая: открыть заново
  if (gone && WAIT === w && w.err === 'gone' && UPD_ON && !navigator.serviceWorker.controller) location.reload();
}
window.addEventListener('online', () => { if (WAIT && UI.view === 'wait' && WAIT.err) waitAgain(); });
function viewWait() {
  const w = WAIT, b = cur().b;
  app.innerHTML = `${bar(b.title, esc(b.author), 0)}<div class="wrap waiting">${w.err ? `<section class="card" role="alert"><h2 class="h">${w.err === 'net' ? 'Нет связи' : 'Не получилось открыть'}</h2>
    <p>${w.err === 'net' ? 'Текста этой книги на&nbsp;устройстве ещё нет, а&nbsp;скачать его сейчас не&nbsp;получилось.' : 'Похоже, приложение как раз обновляется. Попробуйте ещё раз через минуту.'} Ваш прогресс на&nbsp;месте.</p>
    <div class="stack">${btn('again', 'Попробовать ещё раз')}</div></section>` : w.slow ? '<p class="muted" role="status">Открываю книгу…</p>' : ''}</div>`;
}

// перейти на экран; o — что поменять в UI
function go(view, o) {
  leave();
  const was = UI.view, book = UI.book;
  Object.assign(UI, { hold: null }, o, { view });
  if (view === 'home') SHELF = null; // порядок книг меняется только здесь: при открытии полки
  if (!fits(UI)) UI.view = UI.book ? 'book' : 'home';
  AT = null;
  draw();
  window.scrollTo({ top: UI.view === 'home' && HOME && HOME.key === JSON.stringify(SHELF) ? HOME.y : 0, behavior: 'instant' });
  // ушли с вопроса — можно взять то, что пришло из облака
  if (was === 'q' && view !== 'q' && BOOK[book].quiz.cloud) BOOK[book].quiz.cloud.sync({});
}
// перерисовать тот же экран на том же месте
function redraw() {
  const y = window.scrollY, at = takePlace();
  if (!fits(UI)) { UI.view = 'book'; draw(); window.scrollTo({ top: 0, behavior: 'instant' }); return; }
  draw();
  if (!(at && goPlace(at))) window.scrollTo({ top: y, behavior: 'instant' });
  seeNow();
}
// из облака пришло новое
function refresh() {
  const a = document.activeElement;
  if ((a && a.matches('input')) || $('.cl-f button[disabled]')) return; // вводят код или входят — экран перерисуется после входа
  if (UI.view === 'cq') return;
  if (UI.view === 'q' && quizNow().st && quizNow().st.done) { go('end'); return; }
  redraw();
  if (UI.view === 'read' && farther > (posNow() || 0)) offerShow(farther);
  farther = 0;
}
// на другом устройстве дочитали дальше: текст под глазами не листаем, а предлагаем
function offerShow(k) {
  offerHide();
  $('.bar').insertAdjacentHTML('beforeend', `<div class="offer" role="status"><span>Вы дочитали до №&nbsp;${k}</span><button type="button" data-a="offer-go" data-k="${k}">Перейти</button><button type="button" data-a="offer-no" aria-label="Остаться здесь">${ICON.x}</button></div>`);
}
function offerHide() { const e = $('.offer'); if (e) e.remove(); }

// ---------- полка ----------
const thesesIn = (R) => R.CH.reduce((s, c) => s + c.items.filter((x) => x.k === 't').length, 0);
const shareOf = (R) => R.CH.reduce((s, c) => s + R.share(c), 0) / R.CH.length;
// Полка: начатые — карточками (первой та, что открывали последней), за ними прочитанные — строками; остальные — строками по номеру.
// Начатая — открыт хоть один тезис или есть ответ в тесте, в любом пересказе. Прочитанная — все начатые пересказы до конца, и тест не брошен.
// SHELF — кто где стоит; пока полка на экране, не меняется, даже если из облака пришло новое. HOME — место на полке, откуда ушли.
let SHELF = null, HOME = null;
const used = (x) => x.read.started() || testsOf(x).some((z) => z.going() || z.fin() || z.score());
const begun = (id) => BOOK[id].all.some(used);
const readUp = (id) => { const l = BOOK[id].all, on = l.filter((x) => x.read.started()); return on.length > 0 && on.every((x) => x.read.count() === x.read.CH.length) && !l.some((x) => testsOf(x).some((z) => z.going())); };
// когда книгу трогали последний раз, секунды: время тезисов и ответов, места чтения, ответов теста
const touched = (id) => BOOK[id].all.reduce((m, x) => {
  const p = store.get(x.key + 'pos', null);
  return Math.max(m, ...Object.values(x.read.S().t).map(isTime), isObj(p) ? isTime(p.t) : 0, ...testsOf(x).map(({ st: q }) => (q ? isTime(q.id / 1000) + Math.max(0, ...Object.values(q.at || {}).map(isTime)) : 0)));
}, 0);
function shelfNow() {
  const last = store.get('book', null), t = {}, on = BOOKS.map((b) => b.id).filter(begun);
  for (const id of on) t[id] = id === last ? Infinity : touched(id);
  on.sort((x, y) => (t[x] === t[y] ? 0 : t[y] > t[x] ? 1 : -1));
  return { on: on.filter((id) => !readUp(id)), done: on.filter(readUp), rest: BOOKS.map((b) => b.id).filter((id) => !on.includes(id)) };
}
const rowsHtml = (ids, done) => (ids.length ? `<div class="card list">${ids.map((id) => {
  const b = BOOK[id].b;
  return `<button type="button" class="row bk" data-a="book" data-book="${id}"><span><small>${esc(b.author)}</small><b>${esc(b.title)}</b>${done ? '<small class="ok">прочитано</small>' : ''}</span>${ICON.go}</button>`;
}).join('')}</div>` : '');
function versCard(b) { // книга в нескольких пересказах
  const X = BOOK[b.id], on = X.all.filter(used), num = X.all.map((x) => thesesIn(x.read));
  const line = (x) => {
    const n = x.read.count(), all = x.read.CH.length, Z = x.quiz, t = [];
    if (x.read.started()) t.push(n === all ? 'прочитано целиком' : `${plural(n, 'прочитана', 'прочитано', 'прочитано')} ${n}&nbsp;${plural(n, 'глава', 'главы', 'глав')} из&nbsp;${all}`);
    if (Z.going()) t.push(`тест&nbsp;${of(Z.count(Z.st), Z.st.list.length)}`);
    else if (Z.fin()) t.push(`тест: верно ${of(Z.st.list.length - Z.wrong().length, Z.st.list.length)}`);
    const pd = x.parts.filter((p) => p.quiz.score()).length;
    if (pd) t.push(`тесты по&nbsp;частям: ${of(pd, x.parts.length)}`); else if (x.parts.some((p) => p.quiz.going())) t.push('начат тест по&nbsp;части');
    return `${esc(x.b.name)}: ${t.join(' · ')}`;
  };
  return `<article class="card book" data-book="${b.id}"><div class="spine"></div><div class="book-in">
    <span class="kicker">${esc(b.author)}</span><h3>${esc(b.title)}</h3>
    <p class="muted sm">${num.length}&nbsp;${plural(num.length, 'пересказ', 'пересказа', 'пересказов')}: ${num.slice(0, -1).join(', ')} и&nbsp;${num[num.length - 1]}&nbsp;тезисов</p>
    ${on.length ? `<div class="prog"><i style="width:${(shareOf(X.read) * 100).toFixed(1)}%"></i></div><p class="ver-s">${on.map(line).join('<br>')}</p>` : ''}
    <div class="stack">${on.length ? btn('cont', `<span>${!X.read.started() ? 'Начать читать' : X.read.count() === X.read.CH.length ? 'Перечитать' : 'Продолжить чтение'}<span class="next-k">${esc(X.b.name)}</span></span>`, 'wide', ` data-book="${b.id}"`) : ''}
    ${btn('book', on.length ? 'Пересказы, главы и тест' : 'Выбрать пересказ', on.length ? 'wide sec' : 'wide', ` data-book="${b.id}"`)}</div></div></article>`;
}
function bookCard(b) {
  if (b.vers) return versCard(b);
  const { read: R, quiz: Z } = BOOK[b.id], n = R.count(), all = R.CH.length;
  const nt = thesesIn(R), share = shareOf(R);
  const line = [];
  if (R.started()) line.push(n === all ? 'Прочитано целиком' : `${plural(n, 'Прочитана', 'Прочитано', 'Прочитано')} ${n}&nbsp;${plural(n, 'глава', 'главы', 'глав')} из&nbsp;${all}`);
  if (Z.going()) line.push(`тест&nbsp;${of(Z.count(Z.st), Z.st.list.length)}`);
  else if (Z.fin()) line.push(`тест: верно ${of(Z.st.list.length - Z.wrong().length, Z.st.list.length)}`);
  return `<article class="card book" data-book="${b.id}"><div class="spine"></div><div class="book-in">
    <span class="kicker">${esc(b.author)}</span><h3>${esc(b.title)}</h3>
    <p class="muted sm">${nt}&nbsp;${plural(nt, 'тезис', 'тезиса', 'тезисов')}${Z.N ? ` · ${Z.N}&nbsp;${plural(Z.N, 'вопрос', 'вопроса', 'вопросов')}` : ''}</p>
    ${line.length ? `<div class="prog"><i style="width:${(share * 100).toFixed(1)}%"></i></div><p class="ver-s">${line.join(' · ')}</p>` : ''}
    <div class="stack">${btn('cont', !R.started() ? 'Начать читать' : n === all ? 'Перечитать' : 'Продолжить чтение', 'wide', ` data-book="${b.id}"`)}
    ${btn('book', Z.N ? 'Главы и тест' : 'Главы', 'wide sec', ` data-book="${b.id}"`)}</div></div></article>`;
}
function viewHome() {
  const { on, done, rest } = SHELF = SHELF || shelfNow();
  const part = (id, name, html) => (html ? `<section class="shelf" aria-labelledby="${id}"><h2 class="shelf-h" id="${id}">${name}</h2>${html}</section>` : '');
  app.innerHTML = `<div class="wrap"><header class="hero"><div class="hero-top"><h1>Литература</h1>
      <button type="button" class="ic" data-a="settings" aria-label="Настройки">${ICON.aa}</button></div><p class="sub">Выберите книгу</p></header>
    <div id="cl-note" role="status"></div>
    ${BOOKS.map((b) => choiceHtml(BOOK[b.id])).join('')}
    ${part('sh-on', on.length ? 'Читаете' : 'Прочитали', on.map((id) => bookCard(BOOKS.find((b) => b.id === id))).join('') + rowsHtml(done, true))}
    ${part('sh-all', on.length || done.length ? 'Другие книги' : 'Все книги', rowsHtml(rest))}
    ${CLOUDS.length && !CLOUD.on() ? '<section class="card cl" id="cl"></section>' : ''}
    <p class="foot">Версия ${esc(VERSION)} · <button type="button" class="btn ghost" data-a="checkupd">проверить обновление</button></p></div>`;
  cloudNote();
  if ($('#cl')) cloudBox($('#cl'), CLOUD, { ico: ICON.cloud, done: cloudIn });
}
// ---------- личный код: пока не вошли — карточка внизу полки, вошли — раздел в настройках ----------
function cloudNote() { // тихая строка на полке
  const e = $('#cl-note'), t = cloudTrouble();
  if (e && e.dataset.t !== t) { e.dataset.t = t; e.innerHTML = t ? `<p class="note">${t} <button type="button" class="btn ghost" data-a="settings-code">Открыть настройки</button></p>` : ''; }
}
function cloudIn() { // вошли с полки: сказать, где теперь код, и плавно убрать карточку
  toast('Готово, прогресс сохраняется. Личный код теперь в настройках', 5000);
  const e = $('#cl');
  SHELF = null; // книги с других устройств — сразу на свои места: человек сам только что вошёл
  if (!e || still()) { redraw(); return; }
  if (e.contains(document.activeElement)) document.activeElement.blur(); // убрать клавиатуру
  e.inert = true;
  e.style.height = e.offsetHeight + 'px';
  void e.offsetHeight;
  e.classList.add('bye');
  setTimeout(() => { if (e.isConnected) redraw(); }, 320);
}
function cloudSheet() { // раздел в настройках
  const e = $('#cl-set');
  if (e) cloudBox(e, CLOUD, { ico: ICON.cloud, done: (on) => {
    redraw();
    if (on) cloudSheet(); else { e.remove(); $('#sheet').focus({ preventScroll: true }); }
    toast(on ? 'Готово, прогресс сохраняется' : 'Код отключён. Войти снова можно внизу полки', 4000);
  } });
}
// после входа по коду: на устройстве и в облаке — разные прохождения теста
const choiceHtml = (X) => X.all.map(choice1).join('');
function choice1(x) {
  const c = x.quiz.choice();
  if (!c) return '';
  const say = (q) => `${q.done ? 'закончен' : 'отвечено'}: ${of(x.quiz.count(q), q.list.length)}`;
  return `<section class="card ask"><h2>Какой тест продолжить?</h2>
    <p class="muted">${BOOKS.length > 1 ? esc(x.b.title.replace(/([^?!.])$/, '$1.')) + ' ' : ''}${x.b.vid ? `Пересказ «${esc(x.b.name)}». ` : ''}На&nbsp;этом устройстве и&nbsp;в&nbsp;облаке&nbsp;— разные ответы. Тот, что не&nbsp;выберете, пропадёт.</p>
    <div class="stack">${btn('pick', 'На этом устройстве — ' + say(c.here), 'wide sec', ` data-book="${x.b.id}" data-ver="${x.b.vid || ''}" data-there=""`)}
    ${btn('pick', 'Из облака — ' + say(c.there), 'wide sec', ` data-book="${x.b.id}" data-ver="${x.b.vid || ''}" data-there="1"`)}</div></section>`;
}

function bar(title, sub, share, list) {
  return `<header class="bar"><div class="bar-in">
    <button type="button" class="ic" data-a="back" aria-label="Назад">${ICON.back}</button>
    <div class="bar-t"><b>${esc(title)}</b><span>${sub}</span></div>
    ${list ? `<button type="button" class="ic" data-a="book" aria-label="Главы">${ICON.list}</button>` : ''}
    <button type="button" class="ic" data-a="settings" aria-label="Настройки">${ICON.aa}</button>
  </div><div class="bar-p"><i style="width:${(share * 100).toFixed(1)}%"></i></div></header>`;
}

// ---------- книга: главы и тест ----------
function contCh(R) { // где продолжать: последняя открытая, если не дочитана, иначе первая непрочитанная
  const p = store.get(cur().key + 'pos', null), c = p && R.CH[R.idx[p.ch]];
  return c && !R.done(c) ? c : R.CH.find((x) => !R.done(x)) || R.CH[0];
}
function viewBook() {
  const x = cur(), { b, read: R, quiz: Z } = x, share = shareOf(R);
  if (!Z.N) UI.tab = 'read';
  const tabs = Z.N ? `<div class="seg tabs" role="group" aria-label="Раздел">${[['read', 'Читать'], ['test', 'Тест']].map(([k, t]) => `<button type="button" data-a="tab" data-tab="${k}" aria-pressed="${UI.tab === k}">${t}</button>`).join('')}</div>` : '';
  app.innerHTML = `${bar(b.title, esc(b.author), share)}<div class="wrap">${versHtml(x)}${tabs}${choiceHtml(x)}${UI.tab === 'test' ? testHtml(x) : chaptersHtml(x)}</div>`;
}
function versHtml(X) { // переключатель пересказов
  if (!X.vers) return '';
  const { b } = X, n = thesesIn(X.read);
  return `<div class="seg vers" role="group" aria-label="Пересказ">${X.all.map((x) => `<button type="button" data-a="ver" data-ver="${x.b.vid}" aria-pressed="${x.b.vid === X.ver}">${esc(x.b.name)}</button>`).join('')}</div>
    <p class="vers-d"><b>${n}&nbsp;${plural(n, 'тезис', 'тезиса', 'тезисов')}, ${esc(b.time)}.</b> ${esc(b.desc)}</p>`;
}
// ответы на вопросы по ходу чтения: сколько верных с первого раза, ошибки — повторить
function selfStats({ read: R, quiz: Z }) {
  const S = R.S(), o = { n: 0, good: 0, g: 0, gGood: 0, bad: [] };
  for (const c of R.CH) for (const q of c.items) if (q.guess && S.ans[q.id] !== undefined) { o.g++; if (S.ans[q.id] === q.good) o.gGood++; }
  Z.Q.forEach((q, k) => { const a = S.ans[q.id]; if (a === undefined) return; o.n++; if (a === 0) o.good++; else if (!S.fix[q.id]) o.bad.push(k); });
  return o;
}
function selfCard(x) {
  const s = selfStats(x);
  if (!s.n && !s.g) return '';
  return `<section class="card self"><h2 class="h">Вопросы по ходу чтения</h2>${s.n ? `<p>Верно с&nbsp;первого раза: ${of(s.good, s.n)}.</p>` : ''}${s.g ? `<p>Угадали, что будет дальше: ${of(s.gGood, s.g)}.</p>` : ''}
    ${s.bad.length ? btn('fix', `Повторить ошибки (${s.bad.length})`, 'wide sec') : s.n > s.good ? '<p class="muted">Все ошибки исправлены.</p>' : ''}</section>`;
}
function chaptersHtml(x) {
  const { b, read: R, quiz: Z } = x;
  const c0 = contCh(R), all = R.count() === R.CH.length;
  const rows = b.parts.map((p, i) => {
    const list = R.CH.filter((c) => c.part === i);
    return `${p.title ? `<h3 class="part">${esc(p.title)}</h3>` : ''}${p.sub ? `<p class="part-s">${esc(p.sub)}</p>` : ''}<section class="card list${p.title ? '' : ' solo'}">${list.map((c) => {
      const t = c.items.filter((y) => y.k === 't'), from = t[0].n, to = t[t.length - 1].n, qs = Z.ofCh[c.id], a = qs.filter((k) => Z.chAns(k) !== undefined);
      const inn = b.vid ? c.items.filter((y) => y.k === 'q').length : 0;
      const q = !qs.length ? (inn ? words(inn, QS) : '') : a.length ? `верно&nbsp;${of(a.filter((k) => Z.chAns(k) === 0).length, qs.length)}` : words(qs.length, QS);
      const d = R.done(c), pr = Math.round(R.share(c) * 100);
      return `<button type="button" class="row" data-a="ch" data-ch="${c.id}"><span><b>${esc(titleOf(c))}</b>${dots([esc(placeOf(c)), from === to ? `тезис&nbsp;${from}` : `тезисы&nbsp;${from}–${to}`, q])}</span><em class="${d ? 'ok' : ''}">${d ? '<span aria-label="прочитана">✓</span>' : pr ? pr + '%' : ''}</em></button>`;
    }).join('')}</section>`;
  }).join('');
  return `${btn('cont', !R.started() ? 'Начать читать' : all ? 'Перечитать с начала' : `<span>Продолжить<span class="next-k">${esc(shortOf(c0))}</span></span>`)}
    ${rows}${b.vid ? selfCard(x) : ''}
    ${b.about.length ? `<section class="card about"><h2>О книге</h2>${b.about.map((t) => `<p>${rich(t)}</p>`).join('')}</section>` : ''}
    ${R.started() ? `<p class="foot">${btn('reset', b.vid ? `Начать «${esc(b.name)}» заново` : 'Начать чтение заново', 'ghost')}</p>` : ''}`;
}
// тест по части: что с ним сейчас. go — начат и не закончен
function partState(p) {
  const Z = p.quiz, st = Z.st, s = Z.score(), n = p.list.length, go = !!st && !st.done && (Z.count(st) > 0 || !!st.full), l = [];
  if (go && !(st.full && st.full[2])) l.push(Z.count(st) ? `отвечено&nbsp;${of(Z.count(st), st.list.length)}` : 'начат заново', s ? `прежде верно&nbsp;${of(s.good, s.all)}` : '');
  else if (s) l.push(`верно&nbsp;${of(s.good, s.all)}`, !s.bad || !(s.fixed || (st.full && st.done)) ? '' : s.fixed === s.bad ? 'ошибки исправлены' : `исправлено&nbsp;${of(s.fixed, s.bad)}`);
  else l.push(words(n, QS));
  return { go, done: !!s && !go, line: l };
}
const partsHtml = (x) => (x.parts.length ? `<h2 class="part">Тест по&nbsp;частям</h2><p class="part-s">Можно начать с&nbsp;любой. Место в&nbsp;каждой сохраняется.</p>
    <section class="card list">${x.parts.map((p) => {
      const s = partState(p);
      return `<button type="button" class="row" data-a="part" data-pt="${p.id}"><span><b>${esc(p.title)}</b>${dots(s.line)}</span><em class="${s.done ? 'ok' : ''}">${s.done ? '<span aria-label="пройден">✓</span>' : s.go ? 'продолжить' : ''}</em></button>`;
    }).join('')}</section><h2 class="part">Вся книга</h2>` : '');
function testHtml(x) {
  const { b, quiz: Z } = x, going = Z.going(), fin = Z.fin(), st = Z.st;
  return `${partsHtml(x)}<section class="card"><h2 class="h">${x.parts.length ? 'Весь тест' : b.vid ? `Тест · ${esc(b.name)}` : 'Общий тест'}</h2>
    <p>${Z.N}&nbsp;${plural(Z.N, 'вопрос', 'вопроса', 'вопросов')} по&nbsp;всей книге, по&nbsp;порядку глав${b.vid ? '&nbsp;— те, что встречаются в&nbsp;этом пересказе' : ''}.</p>
    <p class="muted">Нажмите на&nbsp;ответ&nbsp;— сразу увидите, верно&nbsp;ли, и&nbsp;короткое пояснение. В&nbsp;конце&nbsp;— итог и&nbsp;ваши ошибки. ${b.vid ? 'Ответы по&nbsp;ходу чтения' : 'Вопросы после глав'} сюда не&nbsp;засчитываются.</p>
    ${going ? `<div class="prog"><i style="width:${(Z.count(st) / st.list.length) * 100}%"></i></div><p class="ver-s">Отвечено ${of(Z.count(st), st.list.length)}</p>` : ''}
    <div class="stack">
      ${going ? btn('test-go', `Продолжить · вопрос ${st.i + 1} из ${st.list.length}`, 'wide', ' data-pt=""') : ''}
      ${fin ? btn('test-res', `Итог: верно ${st.list.length - Z.wrong().length} из ${st.list.length}`, 'wide', ' data-pt=""') : ''}
      ${btn('test-all', going || fin ? 'Начать заново' : 'Начать', going || fin ? 'wide sec' : 'wide', ' data-pt=""')}
    </div></section>`;
}

// ---------- чтение ----------
const thHtml = (x, cls) => `<div class="th${cls || ''}" id="t${x.n}"><span class="n">${x.n}</span>${rich(x.text)}${x.quote ? `<blockquote>${esc(x.quote)}</blockquote>` : ''}</div>`;
// кнопки вариантов: order — в каком порядке показать, good — верный, a — выбранный
const optsHtml = (opts, order, good, a) => `<div class="opts">${order.map((o) => {
  const cls = a === undefined ? '' : o === good ? ' good' : o === a ? ' bad' : ' dim';
  return `<button type="button" class="opt${cls}" data-o="${o}"${a !== undefined ? ' disabled' : ''}>${esc(opts[o])}</button>`;
}).join('')}</div>`;
const whyHtml = (good, why) => `<p class="verdict ${good ? 'good' : 'bad'}">${good ? 'Верно' : 'Неверно'}</p><p class="why">${esc(why)}</p>`;

function selfHtml(R, x) { // «Проверь себя» — вопрос по ходу чтения
  const a = R.S().ans[x.id], g = x.guess, ok = a === x.good;
  const res = a === undefined ? '' : g ? `<p class="verdict${ok ? ' good' : ''}">${ok ? 'Угадали!' : 'Не угадали — бывает'}</p><p class="why">${esc(x.why)}</p>` : whyHtml(ok, x.why);
  return `<section class="q" id="q-${x.id}" data-self="${x.id}"><div class="q-k">${g ? 'Что будет дальше?' : 'Проверь себя'}</div><p class="q-t">${esc(x.text)}</p>
    ${g && a === undefined ? '<p class="q-note">Попробуйте угадать&nbsp;— этот вопрос не&nbsp;идёт в&nbsp;счёт.</p>' : ''}${optsHtml(x.opts, R.order(x), x.good, a)}${res}</section>`;
}
function viewRead() {
  const { read: R } = cur(), c = chOf(cur(), UI.ch);
  if (!R.rev(c)) R.more(c); // первый тезис главы открыт сразу
  const items = c.items.slice(0, R.rev(c)), step = stepOf(c);
  app.innerHTML = `${bar(shortOf(c), whereHtml(c), R.share(c), true)}<div class="wrap${step ? ' has-step' : ''}">
    <div class="ch-head"><span class="ch-k">${esc(c.kick || cur().b.parts[c.part].title)}</span><h1>${esc(c.title)}</h1></div>
    <div class="feed">${items.map((x) => itemHtml(R, x)).join('')}</div>${step ? '' : chEndHtml(c)}</div>${step ? stepHtml(c) : ''}`;
}
const itemHtml = (R, x, cls) => (x.k === 't' ? thHtml(x, cls) : selfHtml(R, x));
// под заголовком: сколько прочитано во всей книге
function whereHtml(c) {
  const { b, read: R } = cur(), last = c.items.slice(0, R.rev(c)).filter((x) => x.k === 't').pop(), total = R.CH[R.CH.length - 1].items.filter((x) => x.k === 't').pop().n;
  return `${b.vid ? esc(b.name) + ' · ' : R.done(c) ? 'прочитана · ' : ''}${b.vid ? '' : 'тезис '}${last.n} из ${total}`;
}
// ---------- «Дальше» внизу экрана: одно нажатие — один тезис или вопрос ----------
// 'more' — можно дальше, 'ask' — сначала ответить, '' — глава прочитана, кнопки нет
const stepOf = (c) => { const R = cur().read; return R.pending(c) ? 'ask' : R.rev(c) < c.items.length || UI.hold === c.id ? 'more' : ''; };
const stepNote = (c) => { const t = (l) => l.filter((x) => x.k === 't').length, R = cur().read; return R.pending(c) ? 'Выберите ответ' : of(t(c.items.slice(0, R.rev(c))), t(c.items)); };
const stepHtml = (c) => `<div class="step"><div class="step-in"><span class="step-n">${stepNote(c)}</span><button type="button" class="btn" data-a="more"${stepOf(c) === 'ask' ? ' disabled' : ''}>Дальше</button></div></div>`;
// нижний край видимого текста: верх кнопки или низ экрана
const lowEdge = () => ($('.step') ? $('.step').getBoundingClientRect().top : window.innerHeight - (parseFloat(getComputedStyle(app).getPropertyValue('--safe-b')) || 0));
// показать кусок целиком; выше экрана — с первой строки
function showWhole(el, quick) {
  const r = el.getBoundingClientRect(), top = barBottom() + 12, dy = Math.min(r.bottom + 16 - lowEdge(), r.top - top);
  if (dy > 0 || r.top < top) window.scrollBy({ top: r.top < top ? r.top - top : dy, behavior: quick || still() ? 'instant' : 'smooth' });
}
function stepOn() {
  const R = cur().read, c = chOf(cur(), UI.ch), n = R.rev(c);
  if (UI.view !== 'read' || R.pending(c)) return;
  AT = null;
  let el;
  if (n < c.items.length) {
    R.more(c);
    if (R.done(c)) UI.hold = c.id;
    $('.feed').insertAdjacentHTML('beforeend', itemHtml(R, c.items[n], ' new'));
    el = $('.feed').lastElementChild;
    $('.bar-t span').innerHTML = whereHtml(c);
    $('.bar-p i').style.width = (R.share(c) * 100).toFixed(1) + '%';
    // кнопка остаётся та же: на ней фокус и палец
    $('.step-n').innerHTML = stepNote(c);
    $('.step .btn').disabled = stepOf(c) === 'ask';
  } else {
    if (UI.hold !== c.id) return;
    UI.hold = null;
    $('.step').remove(); $('.wrap').classList.remove('has-step');
    $('.wrap').insertAdjacentHTML('beforeend', chEndHtml(c));
    el = $('#chend');
  }
  showWhole(el);
  posLater();
}
function nextChHtml(c, main) {
  const { b, read: R } = cur(), nx = R.CH[R.idx[c.id] + 1];
  if (!nx) return `<p class="fin">Конец книги</p>${cur().quiz.N ? btn('tab', b.vid ? 'К тесту' : 'К общему тесту', main ? 'wide' : 'wide sec', ' data-tab="test"') : btn('book', 'К списку глав', main ? 'wide' : 'wide sec')}`;
  return btn('ch', `<span><span class="next-k">Следующая глава${nx.part !== c.part && b.parts[nx.part].title !== nx.title ? ' · ' + esc(b.parts[nx.part].title) : ''}</span>${esc(titleOf(nx))}</span>`, main ? 'wide' : 'wide sec', ` data-ch="${nx.id}"`);
}
function chEndHtml(c) {
  const Z = cur().quiz, qs = Z.ofCh[c.id], left = qs.filter((k) => Z.chAns(k) === undefined), bad = qs.filter((k) => Z.chAns(k)), n = qs.length;
  let card = '';
  if (n && left.length === n) card = `<p class="muted">${n}&nbsp;${plural(n, 'вопрос', 'вопроса', 'вопросов')} из&nbsp;теста&nbsp;— только по&nbsp;этой главе.</p>${btn('cq', 'Ответить на вопросы', 'wide', ' data-list="left"')}`;
  else if (left.length) card = `<p class="muted">Отвечено ${of(n - left.length, n)}.</p>${btn('cq', 'Продолжить вопросы', 'wide', ' data-list="left"')}`;
  else if (n) card = `<p class="muted">Верно ${of(n - bad.length, n)}.</p><div class="stack">${bad.length ? btn('cq', `Повторить ошибки (${bad.length})`, 'wide', ' data-list="bad"') : ''}${btn('cq', 'Ответить ещё раз', 'wide sec', ' data-list="all"')}</div>`;
  const talk = (cur().b.discuss || {})[c.id] || [];
  const disc = talk.length ? `<section class="disc"><div class="q-k">К уроку</div><p>Подумайте, что вы скажете. Правильного ответа здесь нет&nbsp;— важны ваши доводы из&nbsp;текста.</p><ol>${talk.map((t) => `<li>${rich(t)}</li>`).join('')}</ol></section>` : '';
  return `<div class="chend" id="chend">${disc}${card ? `<section class="card"><div class="q-k">Вопросы по главе</div><h2 class="h">Глава прочитана</h2>${card}</section>` : ''}${partEndHtml(c)}${nextChHtml(c, !left.length)}</div>`;
}
// последняя глава части — здесь же и тест по части. Необязательный: главная кнопка — «Следующая глава»
function partEndHtml(c) {
  const x = cur(), p = x.parts.find((q) => q.ch[q.ch.length - 1] === c.id);
  if (!p) return '';
  const s = partState(p), all = p.ch.every((id) => x.read.done(chOf(x, id)));
  return `<section class="card"><div class="q-k">${all ? 'Часть прочитана' : 'Конец части'}</div><h2 class="h">${esc(p.title)}</h2>
    <p class="muted">${s.go || s.done ? `Тест по&nbsp;части: ${s.line.filter(Boolean).join(', ')}.` : `${words(p.list.length, QS)}&nbsp;— только по&nbsp;этой части. Можно и&nbsp;позже: они есть на&nbsp;вкладке «Тест».`}</p>
    ${btn('part', s.go ? 'Продолжить тест по части' : s.done ? 'Итог теста по части' : 'Тест по части', 'wide sec', ` data-pt="${p.id}"`)}</section>`;
}

// ---------- перечитать главу из ошибки ----------
function viewPeek() {
  const c = chOf(cur(), UI.peek.ch), th = UI.peek.th, to = UI.peek.to || th; // to — ответ не в одном тезисе, а в эпизоде
  app.innerHTML = `${bar(shortOf(c), 'перечитать', 1)}<div class="wrap">
    <div class="ch-head"><span class="ch-k">${esc(c.kick || cur().b.parts[c.part].title)}</span><h1>${esc(c.title)}</h1></div>
    <div class="feed">${c.items.filter((x) => x.k === 't').map((x) => thHtml(x, x.n < th || x.n > to ? '' : ' mark' + (x.n > th ? ' m-up' : '') + (x.n < to ? ' m-dn' : ''))).join('')}</div>${btn('back', UI.peek.from.view === 'q' ? 'Вернуться к вопросу' : 'Вернуться')}</div>`;
}
const peekBtn = (k, bare) => { const x = cur(), q = x.quiz.Q[k]; return `<button type="button" class="btn ghost link" data-a="peek" data-k="${k}">${bare ? '' : 'Перечитать: '}${esc(shortOf(chOf(x, q.ch)))}&nbsp;→</button>`; };

// ---------- вопросы после главы ----------
function viewCq() {
  const { quiz: Z } = cur(), C = UI.cq, c = C.fix ? null : chOf(cur(), C.ch), n = C.list.length;
  if (C.i >= n) { viewCqEnd(c); return; }
  const k = C.list[C.i], q = Z.Q[k], a = C.ans[k];
  if (!C.ord[k]) C.ord[k] = shuffle([0, 1, 2, 3]);
  app.innerHTML = `${bar(c ? shortOf(c) : 'Повторение ошибок', `вопрос ${C.i + 1} из ${n}`, (C.i + (a !== undefined ? 1 : 0)) / n)}<div class="wrap"><section class="q one">
    <div class="q-k">${c ? 'Вопросы по главе' : esc(shortOf(chOf(cur(), q.ch)))}</div><p class="q-t">${esc(q.text)}</p>${optsHtml(q.opts, C.ord[k], 0, a)}
    ${a !== undefined ? whyHtml(a === 0, q.why) + (a ? peekBtn(k) : '') : ''}</section>
    ${a !== undefined ? btn('cq-next', C.i === n - 1 ? 'Итог' : 'Дальше') : ''}</div>`;
}
function errsHtml(list) {
  const Z = cur().quiz;
  return list.map((k) => `<div class="err"><b>${esc(Z.Q[k].text)}</b><span class="ok">${esc(Z.Q[k].opts[0])}</span>${peekBtn(k, true)}</div>`).join('');
}
function viewCqEnd(c) {
  const list = UI.cq.list, bad = list.filter((k) => UI.cq.ans[k]);
  app.innerHTML = `${bar(c ? shortOf(c) : 'Повторение ошибок', c ? 'вопросы по главе' : 'итог', 1)}<div class="wrap"><section class="card res">
    <div class="score">${of(list.length - bad.length, list.length)}</div><p class="sub2">${bad.length ? 'Ошибки&nbsp;— ниже.' : 'Без ошибок!'}</p>
    ${bad.length ? `<div class="stack">${btn(c ? 'cq' : 'fix', `Повторить ошибки (${bad.length})`, 'wide', ' data-list="bad"')}</div>` : ''}${errsHtml(bad)}</section>
    ${c ? nextChHtml(c, !bad.length) : btn('back', 'К списку глав', bad.length ? 'wide sec' : 'wide')}</div>`;
}

// ---------- тест: общий или по части (UI.pt) ----------
const testName = () => (UI.pt ? partOf(cur(), UI.pt).title : cur().b.vid ? `Тест · ${cur().b.name}` : 'Тест');
function viewQ() {
  const Z = quizNow(), st = Z.st, k = Z.cur, q = Z.Q[k], a = st.ans[k], n = st.list.length;
  const last = st.list.every((x) => st.ans[x] !== undefined);
  app.innerHTML = `${bar(testName(), `${UI.pt ? 'тест · ' : ''}вопрос ${st.i + 1} из ${n}`, Z.count(st) / n)}<div class="wrap"><section class="q one">
    <div class="q-k">${esc(shortOf(chOf(cur(), q.ch)))}</div><p class="q-t">${esc(q.text)}</p>${optsHtml(q.opts, Z.order(k), 0, a)}
    ${a !== undefined ? whyHtml(a === 0, q.why) + (a ? peekBtn(k) : '') : ''}</section>
    ${a !== undefined ? btn('test-next', last ? 'Итог' : 'Дальше') : ''}</div>`;
}
function viewEnd() {
  const x = cur(), Z = quizNow(), p = UI.pt && partOf(x, UI.pt), s = p && Z.st.full && Z.score(), w = Z.wrong(), n = Z.st.list.length, by = {};
  for (const k of w) by[Z.Q[k].ch] = (by[Z.Q[k].ch] || 0) + 1;
  const top = Object.keys(by).filter((id) => by[id] > 1).sort((p, q) => by[q] - by[p]).slice(0, 2).map((id) => '«' + esc(shortOf(chOf(cur(), id))) + '»');
  app.innerHTML = `${bar(testName(), p ? 'тест · итог' : 'итог', 1)}<div class="wrap"><section class="card res">
    <div class="score">${of(n - w.length, n)}</div>
    <p class="sub2">${!w.length ? 'Без ошибок!' : top.length ? `Больше всего ошибок&nbsp;— ${top.join(' и&nbsp;')}.` : 'Ошибки&nbsp;— ниже.'}</p>
    ${s ? `<p class="muted">Повтор ошибок. За&nbsp;всю часть: ${partState(p).line.filter(Boolean).join(', ')}.</p>` : ''}
    <div class="stack">${w.length ? btn('test-err', `Повторить ошибки (${w.length})`) : ''}
      ${btn('test-all', `Пройти все ${Z.all().length} заново`, w.length || p ? 'wide sec' : 'wide')}</div>
    ${errsHtml(w)}</section>${p ? partNextHtml(x, p, !w.length) : ''}</div>`;
}

// куда после теста по части: дальше по книге, если часть дочитана, и к списку тестов
function partNextHtml(x, p, main) {
  const c = chOf(x, p.ch[p.ch.length - 1]), nx = x.read.done(c) && x.read.CH[x.read.idx[c.id] + 1];
  return `<div class="stack">${nx ? nextChHtml(c, main) : ''}${btn('tab', 'Все тесты', nx || !main ? 'wide sec' : 'wide', ' data-tab="test"')}</div>`;
}

// ===================== Окна =====================
function sheetHtml(kind) {
  const grip = '<div class="sh-grip"></div>';
  if (kind === 'settings') {
    const size = store.get('size', 1), theme = store.get('theme', 'auto');
    return `${grip}<h2>Настройки</h2><h3>Размер текста</h3>
      <div class="seg" role="group" aria-label="Размер текста">${[0, 1, 2].map((n) => `<button type="button" class="s${n}" data-fs="${n}" aria-pressed="${size === n}" aria-label="${['Мельче', 'Обычный', 'Крупнее'][n]}">А</button>`).join('')}</div>
      <p class="sample">${esc((BOOKS.find((b) => b.id === store.get('book', '')) || BOOKS[0]).title)}</p><h3>Тема</h3>
      <div class="seg" role="group" aria-label="Тема">${[['auto', 'Как в системе'], ['light', 'Светлая'], ['dark', 'Тёмная']].map(([k, t]) => `<button type="button" data-theme-set="${k}" aria-pressed="${theme === k}">${t}</button>`).join('')}</div>
      ${CLOUD.on() ? '<section class="cl" id="cl-set"></section>' : ''}<div class="stack">${btn('close', 'Готово')}</div>`;
  }
  const b = cur().b;
  const everywhere = CLOUD.on() ? ` <b>на&nbsp;всех устройствах с&nbsp;вашим личным кодом</b>` : '';
  if (kind === 'reset' && b.vid) return `${grip}<h2>Начать «${esc(b.name)}» заново?</h2><p>Прочитанное и&nbsp;ответы по&nbsp;ходу чтения в&nbsp;этом пересказе сотрутся${everywhere}. Тест и&nbsp;другие пересказы останутся как есть.</p>
    <div class="stack">${btn('reset-yes', 'Начать заново', 'wide danger')}${btn('close', 'Отмена', 'wide sec')}</div>`;
  if (kind === 'reset') return `${grip}<h2>Начать чтение заново?</h2><p>Прочитанное и&nbsp;ответы на&nbsp;вопросы после глав сотрутся${everywhere}. Общий тест останется как есть.</p>
    <div class="stack">${btn('reset-yes', 'Начать заново', 'wide danger')}${btn('close', 'Отмена', 'wide sec')}</div>`;
  const Z = quizNow(); // test-all, test-err
  return `${grip}<h2>${kind === 'test-err' ? 'Повторить ошибки?' : 'Начать тест заново?'}</h2>
    <p>${kind === 'test-err' ? 'Начнётся новый тест только из&nbsp;ошибок. ' : ''}Нынешние ответы (${of(Z.count(Z.st), Z.st.list.length)}) сотрутся${everywhere}.</p>
    <div class="stack">${btn(kind + '-yes', kind === 'test-err' ? 'Повторить ошибки' : 'Начать заново', kind === 'test-err' ? 'wide' : 'wide danger')}${btn('close', 'Отмена', 'wide sec')}</div>`;
}
let sheetBy = null; // какой кнопкой открыли окно: после закрытия фокус вернётся на неё
function openSheet(kind) {
  const sh = $('#sheet'), root = document.documentElement, a = document.activeElement;
  sheetBy = a && a.dataset ? a.dataset.a || null : null;
  const gap = window.innerWidth - root.clientWidth; // на компьютере исчезнет полоса прокрутки — чтобы страница не дёрнулась
  root.classList.add('lock');
  for (const k of ['touchmove', 'wheel']) document.addEventListener(k, holdPage, { passive: false });
  if (gap > 0) document.body.style.paddingRight = gap + 'px';
  UI.sheet = kind;
  sh.innerHTML = sheetHtml(kind);
  cloudSheet();
  sh.setAttribute('aria-label', $('h2', sh).textContent);
  $('#veil').hidden = false;
  sh.hidden = false;
  app.inert = true;
  sh.scrollTop = 0;
  sh.focus({ preventScroll: true });
}
function closeSheet() {
  UI.sheet = null;
  $('#veil').hidden = true;
  $('#sheet').hidden = true;
  $('#sheet').innerHTML = '';
  app.inert = false;
  document.documentElement.classList.remove('lock');
  for (const k of ['touchmove', 'wheel']) document.removeEventListener(k, holdPage);
  document.body.style.paddingRight = '';
  const b = sheetBy && $(`button[data-a="${sheetBy}"]`, app);
  if (b) b.focus({ preventScroll: true });
}
function sheetTab(e) { // Tab ходит по кругу внутри окна
  const all = [...document.querySelectorAll('#sheet button, #sheet input')], a = document.activeElement, first = all[0], last = all[all.length - 1];
  if (!$('#sheet').contains(a) || (e.shiftKey ? a === first || a === $('#sheet') : a === last)) { e.preventDefault(); (e.shiftKey ? last : first).focus(); }
}
function holdPage(e) { // iPhone тянет страницу под окном, даже когда ей запрещено прокручиваться
  const sh = $('#sheet');
  if (!sh.contains(e.target) || sh.scrollHeight <= sh.clientHeight) e.preventDefault();
}
function applyTheme(t) { if (t === 'light' || t === 'dark') document.documentElement.dataset.theme = t; else delete document.documentElement.dataset.theme; }
function applySize(n) { if (n === 0 || n === 2) document.documentElement.dataset.size = String(n); else delete document.documentElement.dataset.size; }

// ===================== Место чтения =====================
// Абзац (вопрос, конец главы) вверху экрана и какая его доля уже прочитана: поворот, размер текста и новая версия его не сбивают.
// AT = { id, d: отступ от верхней строки, f: доля выше экрана, h: высота, w: ширина окна, y: прокрутка }
let AT = null, posTm = 0, holdTill = 0;
const barBottom = () => ($('.bar') ? $('.bar').getBoundingClientRect().bottom : 0);
function takePlace() {
  if (UI.view !== 'read' && UI.view !== 'peek') return null;
  if (AT && (AT.w !== window.innerWidth || Math.abs(AT.y - window.scrollY) < 2)) return AT;
  const top = barBottom(), el = [...document.querySelectorAll('.th, .feed .q, .chend')].find((x) => x.getBoundingClientRect().bottom > top);
  if (!el) return null;
  const r = el.getBoundingClientRect(), d = r.top - top;
  AT = { id: el.id, d, f: d < 0 ? -d / r.height : 0, h: r.height, w: window.innerWidth, y: window.scrollY };
  return AT;
}
function goPlace(a) {
  const el = a && document.getElementById(a.id);
  if (!el) return false;
  const top = barBottom(), r = el.getBoundingClientRect(), same = !a.f || Math.abs(r.height - a.h) < 1;
  const d = same ? a.d : -Math.min(a.f * r.height, r.height - 30);
  window.scrollTo({ top: window.scrollY + r.top - top - d, behavior: 'instant' });
  AT = Object.assign({}, a, { w: window.innerWidth, y: window.scrollY });
  return true;
}
// тезис вверху экрана: место в пересказах общее для всех устройств, поэтому запоминается номером и временем
let seen = '';
function posNow() {
  const all = [...document.querySelectorAll('.feed .th')], top = barBottom() + 8, el = all.find((e) => e.getBoundingClientRect().bottom > top) || all[all.length - 1];
  return el ? +el.id.slice(1) : null;
}
const seeNow = () => { if (UI.view === 'read' && cur().vers) seen = cur().key + posNow(); }; // место выбрал не читатель — новым его не считаем
function savePos() {
  if (UI.view !== 'read') return;
  const x = cur(), K = x.key + 'pos';
  if (!x.vers) { store.set(K, { ch: UI.ch, at: takePlace() }); return; }
  const k = posNow(), was = store.get(K, null), here = x.key + k, off = $('.offer [data-k]');
  if (off && k >= +off.dataset.k) offerHide();
  if (was && was.ch === UI.ch && was.k === k) { seen = here; store.set(K, Object.assign(was, { at: takePlace() })); return; }
  if (here === seen || k === null) return;
  seen = here;
  store.set(K, { ch: UI.ch, at: takePlace(), k, t: Math.max(nowS(), ((was && was.t) || 0) + 1) });
  x.moved();
}
function leave() {
  clearTimeout(posTm); savePos();
  if (UI.view === 'home') HOME = { y: Math.round(window.scrollY), key: JSON.stringify(SHELF) };
}
function posLater() {
  clearTimeout(posTm);
  posTm = setTimeout(() => {
    if (Date.now() < holdTill) { posLater(); return; }
    if (AT && AT.w !== window.innerWidth) return; // повернули — место вернёт обработчик resize
    savePos();
  }, 250);
}
// вёрстка изменилась: вернуться к абзацу; ещё раз через 0,3 с — iPhone после поворота сам двигает страницу
function keepPlace() {
  const a = AT;
  if (!a || (UI.view !== 'read' && UI.view !== 'peek')) return;
  goPlace(a);
  holdTill = Date.now() + 400;
  setTimeout(() => { if (holdTill && AT && AT.id === a.id) goPlace(a); }, 300);
}
window.addEventListener('scroll', posLater, { passive: true });
window.addEventListener('resize', () => { if (AT && AT.w !== window.innerWidth) keepPlace(); });
for (const k of ['touchstart', 'wheel', 'keydown']) window.addEventListener(k, () => { holdTill = 0; }, { passive: true });

// ===================== Действия =====================
// После ответа на экране — вердикт с пояснением и, если помещается, кнопка перехода
function showAnswer(q) {
  const v = $('.verdict', q), next = $('[data-a="cq-next"], [data-a="test-next"]');
  if (!v) return;
  const low = (next || q).getBoundingClientRect().bottom + 24;
  const dy = Math.min(Math.max(0, low - lowEdge()), v.getBoundingClientRect().top - barBottom() - 12);
  if (dy > 0) window.scrollBy({ top: dy, behavior: still() ? 'auto' : 'smooth' });
}
function answer(o, box, byKey) {
  const { read: R, quiz: Z } = cur(), self = box.dataset.self;
  if (UI.view === 'read') { R.answer(self, o); const c = chOf(cur(), UI.ch); if (R.done(c)) UI.hold = c.id; }
  else if (UI.view === 'cq') {
    const k = UI.cq.list[UI.cq.i];
    if (UI.cq.ans[k] !== undefined) return;
    UI.cq.ans[k] = o;
    if (!UI.cq.fix) Z.chAnswer(k, o); else if (o === 0) R.fixed(Z.Q[k].id);
  } else if (UI.view === 'q') quizNow().answer(o);
  const y = window.scrollY;
  AT = null;
  draw();
  window.scrollTo({ top: y, behavior: 'instant' });
  const q = self ? document.getElementById('q-' + self) : $('.q');
  if (byKey) { const n = $('[data-a="more"], [data-a="cq-next"], [data-a="test-next"], .chend button'); if (n) n.focus({ preventScroll: true }); }
  showAnswer(q);
  posLater();
}
function openCh(id, back) { // back — вернуться туда, где читали эту главу
  const p = store.get(cur().key + 'pos', null);
  go('read', { ch: id });
  if (back && p && p.ch === id && p.at) goPlace(p.at);
  else if (back && $('.step') && $('.feed').children.length > 1) showWhole($('.feed').lastElementChild, true); // места не помним — к последнему открытому
  savePos();
}
function startCq(list) { // вопросы главы: без ответа, с ошибкой или все
  const Z = cur().quiz, id = UI.view === 'cq' ? UI.cq.ch : UI.ch, all = Z.ofCh[id];
  const bad = UI.view === 'cq' ? UI.cq.list.filter((k) => UI.cq.ans[k]) : all.filter((k) => Z.chAns(k));
  const l = list === 'left' ? all.filter((k) => Z.chAns(k) === undefined) : list === 'bad' ? bad : all;
  if (l.length) go('cq', { ch: id, cq: { ch: id, list: l, i: 0, ord: {}, ans: {} } });
}
function back() {
  const v = UI.view;
  if (v === 'wait') { const f = WAIT.from; WAIT = null; go(f === 'home' ? 'home' : 'book'); return; }
  if (v === 'peek') { const f = UI.peek.from; go(f.view, Object.assign({}, f, { peek: null })); window.scrollTo({ top: f.y || 0, behavior: 'instant' }); }
  else if (v === 'cq' && UI.cq.fix) go('book', { tab: 'read', cq: null });
  else if (v === 'cq') { go('read', { ch: UI.cq.ch, cq: null }); const e = $('#chend'); if (e) e.scrollIntoView({ block: 'center', behavior: 'instant' }); savePos(); }
  else if (v === 'read') go('book', { tab: 'read' });
  else if (v === 'q' || v === 'end') go('book', { tab: 'test' });
  else go('home');
}

const pickTest = (d) => { if (d.pt !== undefined) UI.pt = d.pt || null; }; // кнопка вкладки «Тест» знает, какой тест; на экранах теста он уже выбран
const ACT = {
  back,
  home: () => go('home'),
  book: (d) => go('book', { book: d.book || UI.book, tab: 'read' }),
  tab: (d) => go('book', { tab: d.tab }),
  ver(d) { cur().ver = d.ver; draw(); window.scrollTo({ top: 0, behavior: 'instant' }); },
  // повторить ошибки из чтения: ответили верно — исправлена, счёт «с первого раза» не меняется
  fix: () => withText(() => { const l = UI.view === 'cq' ? UI.cq.list.filter((k) => UI.cq.ans[k]) : selfStats(cur()).bad; if (l.length) go('cq', { cq: { fix: 1, ch: null, list: l, i: 0, ord: {}, ans: {} } }); }),
  'offer-go'(d) { const c = cur().read.CH.find((y) => y.items.some((i) => i.n === +d.k)); offerHide(); if (!c) return; go('read', { ch: c.id }); goPlace({ id: 't' + d.k, d: 12 }); savePos(); },
  'offer-no': offerHide,
  again: waitAgain,
  cont(d) { if (d.book) UI.book = d.book; withText(() => { const R = cur().read; openCh(contCh(R).id, R.count() < R.CH.length); }); },
  ch: (d) => withText(() => openCh(d.ch, UI.view === 'book')),
  more: stepOn,
  cq: (d) => startCq(d.list),
  'cq-next'() { go('cq', { cq: Object.assign({}, UI.cq, { i: UI.cq.i + 1 }) }); },
  peek(d) {
    const q = cur().quiz.Q[+d.k], from = Object.assign(snap(), { peek: null, y: Math.round(window.scrollY) });
    go('peek', { peek: { ch: q.ch, th: q.th || 0, to: q.to || 0, from } });
    const el = $('.mark');
    if (el) goPlace({ id: el.id, d: 70 });
  },
  pick(d) { const X = BOOK[d.book]; (d.ver ? X.vers[d.ver] : X).quiz.pick(!!d.there); redraw(); },
  // тест по части: не закончен — продолжить, закончен — итог, иначе начать
  part(d) {
    const s = partState(partOf(cur(), d.pt));
    withText(() => { UI.pt = d.pt; if (!s.go && !s.done) quizNow().start(quizNow().all()); go(s.done ? 'end' : 'q'); });
  },
  'test-go': (d) => withText(() => { pickTest(d); go('q'); }),
  'test-res': (d) => withText(() => { pickTest(d); go('end'); }),
  'test-next'() { const Z = quizNow(), r = Z.next(); go(Z.st.done ? 'end' : 'q'); if (r === 'new') toast('Тест начали заново на другом устройстве', 4000); },
  'test-all'(d) { pickTest(d); const Z = quizNow(); if (Z.st && Z.count(Z.st)) openSheet('test-all'); else ACT['test-all-yes'](); },
  // «Повторить ошибки» — тоже новое прохождение; с кодом прежние ответы сотрутся и на других устройствах, поэтому спрашиваем. В тесте по части счёт остаётся — там сразу
  'test-err'() { if (CLOUD.on() && !UI.pt) openSheet('test-err'); else ACT['test-err-yes'](); },
  'test-all-yes'() { if (UI.sheet) closeSheet(); withText(() => { quizNow().start(quizNow().all()); go('q'); }); },
  'test-err-yes'() { if (UI.sheet) closeSheet(); const w = quizNow().wrong(); if (w.length) { quizNow().start(w, true); go('q'); } },
  reset: () => openSheet('reset'),
  'reset-yes'() { closeSheet(); cur().read.reset(); cur().quiz.chReset(); store.del(cur().key + 'pos'); seen = ''; go('book', { tab: 'read' }); toast(cur().b.vid ? `«${cur().b.name}» — с самого начала` : 'Чтение — с самого начала'); },
  settings: () => openSheet('settings'),
  'settings-code'() { openSheet('settings'); const e = $('#cl-set'); if (e) e.scrollIntoView({ block: 'end', behavior: 'instant' }); },
  close: closeSheet,
  checkupd() {
    if (!UPD_ON) { toast('Проверка работает только на сайте'); return; }
    toast('Проверяю…', 9000);
    updCheck().then((r) => toast(r === null ? 'Не получилось проверить. Есть ли интернет?' : r ? 'Есть новая версия — включится, когда свернёте приложение' : 'Это последняя версия', 3500));
  }
};

// Второе касание того же места сразу после смены экрана: под пальцем уже другая кнопка («Дальше» → вариант ответа). Такое пропускаем.
const TAP = { t: -1e9, x: 0, y: 0 };
const tapEcho = (e) => !window.__NOECHO && e.timeStamp - TAP.t < 300 && (e.detail === 0 || Math.hypot(e.clientX - TAP.x, e.clientY - TAP.y) < 48);
const tapDone = (e) => { TAP.t = performance.now(); TAP.x = e.clientX; TAP.y = e.clientY; };
document.addEventListener('click', (e) => {
  if (tapEcho(e)) return;
  const press = (sel, f) => document.querySelectorAll(sel).forEach((b) => b.setAttribute('aria-pressed', String(f(b))));
  const o = e.target.closest('button[data-o]'), z = e.target.closest('button[data-fs]'), t = e.target.closest('button[data-theme-set]'), b = e.target.closest('button[data-a]');
  if (o) { if (!o.disabled) { answer(+o.dataset.o, o.closest('.q'), e.detail === 0); tapDone(e); } } else if (z) {
    const n = +z.dataset.fs;
    store.set('size', n);
    takePlace();
    applySize(n);
    keepPlace();
    press('button[data-fs]', (x) => +x.dataset.fs === n);
  } else if (t) {
    store.set('theme', t.dataset.themeSet);
    applyTheme(t.dataset.themeSet);
    press('button[data-theme-set]', (x) => x === t);
  } else if (b) { ACT[b.dataset.a](b.dataset); tapDone(e); }
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && UI.sheet) closeSheet();
  else if (e.key === 'Tab' && UI.sheet) sheetTab(e);
  else if (e.repeat && e.key === 'Enter' && e.target.closest('button')) e.preventDefault();
  else stepKey(e);
});
// пробел, Enter, стрелки вправо и вниз — «Дальше». Низ последнего пункта ещё не виден (перечитывают выше или тезис длинный) — пробел и «вниз» прокручивают, как обычно
function stepKey(e) {
  const b = $('.step .btn');
  if (UI.view !== 'read' || UI.sheet || splash.on() || !b || b.disabled || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey || ![' ', 'Enter', 'ArrowRight', 'ArrowDown'].includes(e.key)) return;
  const on = e.target.closest('button, input'), low = $('.feed').lastElementChild.getBoundingClientRect().bottom > lowEdge() + 1;
  if (e.key === ' ' && on === b && low) { // «Дальше» нажимали мышью, и она осталась выбранной: пробел нажал бы её, а не прокрутил
    e.preventDefault();
    window.scrollBy({ top: (lowEdge() - barBottom()) * 0.85, behavior: still() ? 'instant' : 'smooth' });
    return;
  }
  if (on && (e.key === ' ' || e.key === 'Enter')) return; // кнопка нажмётся сама
  if ((e.key === ' ' || e.key === 'ArrowDown') && low) return;
  e.preventDefault();
  if (!e.repeat) stepOn();
}
$('#veil').addEventListener('click', (e) => { if (!tapEcho(e)) { closeSheet(); tapDone(e); } });

// ===================== Запуск =====================
// вернуть экран: из сохранения (запуск) или из прежней версии (обновление)
function restore(s, after) { // after — вернуть место; нужен, если текст книги ещё берётся
  if (!isObj(s)) return false;
  const X = BOOK[s.book];
  if (X && X.vers && s.view !== 'home') { if (!X.vers[s.ver]) return false; X.ver = s.ver; }
  if (s.view === 'wait' || !fits(s)) return false;
  const set = () => {
    for (const k of ['view', 'book', 'tab', 'ch', 'cq', 'peek']) if (s[k] !== undefined) UI[k] = s[k];
    UI.pt = s.pt || null; // до версии 10 тест был один
    if (UI.tab !== 'test') UI.tab = 'read';
    AT = null;
  };
  if (WITH_TEXT.includes(s.view) && !TEXT.ok[s.book]) { // текст ещё берётся: экран и место вернём, когда он появится
    UI.book = s.book; UI.tab = s.tab === 'test' ? 'test' : 'read'; UI.view = 'book';
    withText(() => {
      if (!fits(s)) { go('book'); return; } // пока ждали, из облака пришло другое
      set(); draw();
      if (after) after();
      seeNow();
    }, s);
    return true;
  }
  set(); draw();
  return true;
}
// место, где читали эту главу
function settle() {
  const p = UI.view === 'read' && store.get(cur().key + 'pos', null);
  if (p && p.ch === UI.ch && p.at) goPlace(p.at);
}
(() => {
  if ('scrollRestoration' in history) history.scrollRestoration = 'manual'; // место возвращает приложение
  applyTheme(store.get('theme', 'auto'));
  applySize(store.get('size', 1));
  if (!restore(store.get('ui', null), settle)) { UI.view = 'home'; draw(); }
  if (UI.view !== 'wait') { settle(); seeNow(); }
  if (saveFail) toast('Не получается сохранять прогресс: возможно, включён частный режим браузера', 6000);
})();

// Обновляться нельзя: идёт заставка, открыто окно или прогресс не сохраняется (он только в памяти и пропал бы)
window.appBusy = () => splash.on() || !!UI.sheet || saveFail;
window.appScreen = {
  save() { savePos(); return UI.view === 'wait' ? snap() : Object.assign(snap(), { at: takePlace() }); },
  // true — место уже на экране; иначе прокрутку вернёт блок обновления
  restore(s, y) {
    const place = () => !!s.at && goPlace(s.at);
    if (!restore(s, () => { if (!place() && y) window.scrollTo({ top: y, behavior: 'instant' }); })) { seeNow(); return false; }
    if (UI.view === 'wait') return true;
    const ok = place(); seeNow(); return ok;
  }
};
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible') savePos();
  else if (UI.view === 'home' && !UI.sheet && !$('#cl input:focus')) { SHELF = null; redraw(); } // вернулись в приложение — полку открыли заново
});
CLOUD.start();
