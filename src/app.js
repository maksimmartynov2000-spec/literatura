// ===================== Экраны =====================
// home — полка; book — книга (tab: read или test); read — глава; peek — глава целиком «перечитать» (прогресс не меняет);
// cq — вопросы после главы; q — вопрос общего теста; end — его итог.
const ICON = {
  back: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>',
  list: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6.5h16M4 12h16M4 17.5h11"/></svg>',
  cloud: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 18.5h10a4 4 0 0 0 .6-7.95A6 6 0 0 0 6.1 9.6 4.5 4.5 0 0 0 7 18.5z"/></svg>',
  aa: '<span class="aa" aria-hidden="true">А<small>а</small></span>'
};
// cq: { ch, list, i, ord, ans } — проход по вопросам главы; peek: { ch, th, from: экран, куда вернуться }
const UI = { view: 'home', book: null, tab: 'read', ch: null, cq: null, peek: null, sheet: null, fresh: 0 };
const VIEWS = { home: viewHome, book: viewBook, read: viewRead, peek: viewPeek, cq: viewCq, q: viewQ, end: viewEnd };
const cur = () => BOOK[UI.book];
const chOf = (x, id) => x.read.CH[x.read.idx[id]];
const btn = (a, text, cls, data) => `<button type="button" class="btn ${cls || 'wide'}" data-a="${a}"${data || ''}>${text}</button>`;
const of = (n, m) => `${n}&nbsp;из&nbsp;${m}`;

// экран, который можно показать: в сохранении прежней версии может быть то, чего уже нет
function fits(s) {
  const x = BOOK[s.book], has = (id) => x.read.idx[id] !== undefined;
  if (s.view === 'home') return true;
  if (!x || !VIEWS[s.view]) return false;
  if (s.view === 'read') return has(s.ch);
  if (s.view === 'peek') return isObj(s.peek) && has(s.peek.ch) && isObj(s.peek.from) && s.peek.from.view !== 'peek' && fits(s.peek.from);
  if (s.view === 'cq') return isObj(s.cq) && has(s.cq.ch) && Array.isArray(s.cq.list) && s.cq.list.length > 0 && s.cq.list.every((k) => isInt(k, 0, x.quiz.N - 1)) && isInt(s.cq.i, 0, s.cq.list.length) && isObj(s.cq.ord) && isObj(s.cq.ans);
  if (s.view === 'q') return !!x.quiz.st && !x.quiz.st.done;
  if (s.view === 'end') return x.quiz.fin();
  return true;
}
const snap = () => ({ view: UI.view, book: UI.book, tab: UI.tab, ch: UI.ch, cq: UI.cq, peek: UI.peek });

function draw() {
  VIEWS[UI.view]();
  UI.fresh = 0;
  store.set('ui', snap());
  if (UI.book) store.set('book', UI.book);
}
// перейти на экран; o — что поменять в UI
function go(view, o) {
  leave();
  const was = UI.view, book = UI.book;
  Object.assign(UI, o, { view });
  if (!fits(UI)) UI.view = UI.book ? 'book' : 'home';
  AT = null;
  draw();
  window.scrollTo({ top: 0, behavior: 'instant' });
  // ушли с вопроса — можно взять то, что пришло из облака
  if (was === 'q' && view !== 'q' && BOOK[book].quiz.cloud) BOOK[book].quiz.cloud.sync({});
}
// перерисовать тот же экран на том же месте
function redraw() {
  const y = window.scrollY, at = takePlace();
  if (!fits(UI)) { UI.view = 'book'; draw(); window.scrollTo({ top: 0, behavior: 'instant' }); return; }
  draw();
  if (!(at && goPlace(at))) window.scrollTo({ top: y, behavior: 'instant' });
}
// из облака пришло новое
function refresh() {
  const a = document.activeElement;
  if (a && a.matches('input')) return; // вводят код — экран перерисуется после входа
  if (UI.view === 'cq') return;
  if (UI.view === 'q' && cur().quiz.st && cur().quiz.st.done) { go('end'); return; }
  redraw();
}

// ---------- полка ----------
function viewHome() {
  const cards = BOOKS.map((b) => {
    const { read: R, quiz: Z } = BOOK[b.id], n = R.count(), all = R.CH.length;
    const nt = R.CH.reduce((s, c) => s + c.items.filter((x) => x.k === 't').length, 0);
    const share = R.CH.reduce((s, c) => s + R.share(c), 0) / all;
    const line = [];
    if (R.started()) line.push(n === all ? 'Прочитано целиком' : `Прочитано ${n}&nbsp;${plural(n, 'глава', 'главы', 'глав')} из&nbsp;${all}`);
    if (Z.going()) line.push(`тест ${of(Z.count(Z.st), Z.st.list.length)}`);
    else if (Z.fin()) line.push(`тест: верно ${of(Z.st.list.length - Z.wrong().length, Z.st.list.length)}`);
    return `<article class="card book" data-book="${b.id}"><div class="spine"></div><div class="book-in">
      <span class="kicker">${esc(b.author)}</span><h2>${esc(b.title)}</h2>
      <p class="muted sm">${nt}&nbsp;${plural(nt, 'тезис', 'тезиса', 'тезисов')}${Z.N ? ` · ${Z.N}&nbsp;${plural(Z.N, 'вопрос', 'вопроса', 'вопросов')}` : ''}</p>
      ${line.length ? `<div class="prog"><i style="width:${(share * 100).toFixed(1)}%"></i></div><p class="ver-s">${line.join(' · ')}</p>` : ''}
      <div class="stack">${btn('cont', !R.started() ? 'Начать читать' : n === all ? 'Перечитать' : 'Продолжить чтение', 'wide', ` data-book="${b.id}"`)}
      ${btn('book', Z.N ? 'Главы и тест' : 'Главы', 'wide sec', ` data-book="${b.id}"`)}</div></div></article>`;
  }).join('');
  app.innerHTML = `<div class="wrap"><header class="hero"><div class="hero-top"><span class="kicker">Полка</span>
      <button type="button" class="ic" data-a="settings" aria-label="Настройки">${ICON.aa}</button></div>
      <h1>Литература</h1><p class="sub">Книги в&nbsp;тезисах и&nbsp;тесты к&nbsp;ним.</p></header>
    ${BOOKS.map((b) => choiceHtml(BOOK[b.id])).join('')}
    <section class="shelf">${cards}</section>
    ${CLOUDS.length ? '<section class="card cl" id="cl"></section>' : ''}
    <p class="foot">Версия ${esc(VERSION)} · <button type="button" class="btn ghost" data-a="checkupd">проверить обновление</button></p></div>`;
  if (CLOUDS.length) cloudBox($('#cl'), CLOUD, { ico: ICON.cloud, done: () => redraw() });
}
// после входа по коду: на устройстве и в облаке — разные прохождения теста
function choiceHtml(x) {
  const c = x.quiz.choice();
  if (!c) return '';
  const say = (q) => `${q.done ? 'закончен' : 'отвечено'}: ${of(x.quiz.count(q), q.list.length)}`;
  return `<section class="card ask"><h2>Какой тест продолжить?</h2>
    <p class="muted">${BOOKS.length > 1 ? esc(x.b.title) + '. ' : ''}На&nbsp;этом устройстве и&nbsp;в&nbsp;облаке&nbsp;— разные ответы. Тот, что не&nbsp;выберете, пропадёт.</p>
    <div class="stack">${btn('pick', 'На этом устройстве — ' + say(c.here), 'wide sec', ` data-book="${x.b.id}" data-there=""`)}
    ${btn('pick', 'Из облака — ' + say(c.there), 'wide sec', ` data-book="${x.b.id}" data-there="1"`)}</div></section>`;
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
  const p = store.get('b:' + UI.book + ':pos', null), c = p && R.CH[R.idx[p.ch]];
  return c && !R.done(c) ? c : R.CH.find((x) => !R.done(x)) || R.CH[0];
}
function viewBook() {
  const x = cur(), { b, read: R, quiz: Z } = x, share = R.CH.reduce((s, c) => s + R.share(c), 0) / R.CH.length;
  if (!Z.N) UI.tab = 'read';
  const tabs = Z.N ? `<div class="seg tabs" role="group" aria-label="Раздел">${[['read', 'Читать'], ['test', 'Тест']].map(([k, t]) => `<button type="button" data-a="tab" data-tab="${k}" aria-pressed="${UI.tab === k}">${t}</button>`).join('')}</div>` : '';
  app.innerHTML = `${bar(b.title, esc(b.author), share)}<div class="wrap">${tabs}${choiceHtml(x)}${UI.tab === 'test' ? testHtml(x) : chaptersHtml(x)}</div>`;
}
function chaptersHtml({ b, read: R, quiz: Z }) {
  const c0 = contCh(R), all = R.count() === R.CH.length;
  const rows = b.parts.map((p, i) => {
    const list = R.CH.filter((c) => c.part === i);
    return `<h3 class="part">${esc(p.title)}</h3>${p.sub ? `<p class="part-s">${esc(p.sub)}</p>` : ''}<section class="card list">${list.map((c) => {
      const t = c.items.filter((y) => y.k === 't'), from = t[0].n, to = t[t.length - 1].n, qs = Z.ofCh[c.id], a = qs.filter((k) => Z.chAns(k) !== undefined);
      const q = !qs.length ? '' : a.length ? ` · верно ${of(a.filter((k) => Z.chAns(k) === 0).length, qs.length)}` : ` · ${qs.length}&nbsp;${plural(qs.length, 'вопрос', 'вопроса', 'вопросов')}`;
      const d = R.done(c), pr = Math.round(R.share(c) * 100);
      return `<button type="button" class="row" data-a="ch" data-ch="${c.id}"><span><b>${esc(c.title)}</b><small>${from === to ? `тезис ${from}` : `тезисы ${from}–${to}`}${q}</small></span><em class="${d ? 'ok' : ''}">${d ? '<span aria-label="прочитана">✓</span>' : pr ? pr + '%' : ''}</em></button>`;
    }).join('')}</section>`;
  }).join('');
  return `${btn('cont', !R.started() ? 'Начать читать' : all ? 'Перечитать с начала' : `<span>Продолжить<span class="next-k">${esc(c0.title)}</span></span>`)}
    ${rows}
    ${b.about.length ? `<section class="card about"><h2>О книге</h2>${b.about.map((t) => `<p>${esc(t)}</p>`).join('')}</section>` : ''}
    ${R.started() ? `<p class="foot">${btn('reset', 'Начать чтение заново', 'ghost')}</p>` : ''}`;
}
function testHtml({ quiz: Z }) {
  const going = Z.going(), fin = Z.fin(), st = Z.st;
  return `<section class="card"><h2 class="h">Общий тест</h2>
    <p>${Z.N}&nbsp;${plural(Z.N, 'вопрос', 'вопроса', 'вопросов')} по&nbsp;всей книге, по&nbsp;порядку глав.</p>
    <p class="muted">Нажмите на&nbsp;ответ&nbsp;— сразу увидите, верно&nbsp;ли, и&nbsp;короткое пояснение. В&nbsp;конце&nbsp;— итог и&nbsp;ваши ошибки. Вопросы после глав сюда не&nbsp;засчитываются.</p>
    ${going ? `<div class="prog"><i style="width:${(Z.count(st) / st.list.length) * 100}%"></i></div><p class="ver-s">Отвечено ${of(Z.count(st), st.list.length)}</p>` : ''}
    <div class="stack">
      ${going ? btn('test-go', `Продолжить · вопрос ${st.i + 1} из ${st.list.length}`) : ''}
      ${fin ? btn('test-res', `Итог: верно ${st.list.length - Z.wrong().length} из ${st.list.length}`) : ''}
      ${btn('test-all', going || fin ? 'Начать заново' : 'Начать', going || fin ? 'wide sec' : 'wide')}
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
  const a = R.S().ans[x.id];
  return `<section class="q" id="q-${x.id}" data-self="${x.id}"><div class="q-k">Проверь себя</div><p class="q-t">${esc(x.text)}</p>
    ${optsHtml(x.opts, x.opts.map((_, i) => i), x.good, a)}${a !== undefined ? whyHtml(a === x.good, x.why) : ''}</section>`;
}
function viewRead() {
  const { read: R } = cur(), c = chOf(cur(), UI.ch);
  if (!R.rev(c)) R.more(c); // первый кусок главы открыт сразу
  const n = R.rev(c), items = c.items.slice(0, n), lastT = items.filter((x) => x.k === 't').pop();
  const total = R.CH[R.CH.length - 1].items.filter((x) => x.k === 't').pop().n;
  const tail = R.pending(c) ? '' : n < c.items.length ? `<div class="more">${btn('more', 'Дальше')}</div>` : chEndHtml(c);
  app.innerHTML = `${bar(c.title, `${R.done(c) ? 'прочитана · ' : ''}тезис ${lastT.n} из ${total}`, R.share(c), true)}<div class="wrap">
    <div class="ch-head"><span class="ch-k">${esc(cur().b.parts[c.part].title)}</span><h1>${esc(c.title)}</h1></div>
    <div class="feed">${items.map((x, i) => (x.k === 't' ? thHtml(x, UI.fresh && i >= UI.fresh ? ' new' : '') : selfHtml(R, x))).join('')}</div>${tail}</div>`;
}
function nextChHtml(c, main) {
  const { b, read: R } = cur(), nx = R.CH[R.idx[c.id] + 1];
  if (!nx) return `<p class="fin">Конец книги</p>${cur().quiz.N ? btn('tab', 'К общему тесту', main ? 'wide' : 'wide sec', ' data-tab="test"') : btn('book', 'К списку глав', main ? 'wide' : 'wide sec')}`;
  return btn('ch', `<span><span class="next-k">Следующая глава</span>${nx.part !== c.part && b.parts[nx.part].title !== nx.title ? esc(b.parts[nx.part].title) + '. ' : ''}${esc(nx.title)}</span>`, main ? 'wide' : 'wide sec', ` data-ch="${nx.id}"`);
}
function chEndHtml(c) {
  const Z = cur().quiz, qs = Z.ofCh[c.id], left = qs.filter((k) => Z.chAns(k) === undefined), bad = qs.filter((k) => Z.chAns(k)), n = qs.length;
  let card = '';
  if (n && left.length === n) card = `<p class="muted">${n}&nbsp;${plural(n, 'вопрос', 'вопроса', 'вопросов')} из&nbsp;теста&nbsp;— только по&nbsp;этой главе.</p>${btn('cq', 'Ответить на вопросы', 'wide', ' data-list="left"')}`;
  else if (left.length) card = `<p class="muted">Отвечено ${of(n - left.length, n)}.</p>${btn('cq', 'Продолжить вопросы', 'wide', ' data-list="left"')}`;
  else if (n) card = `<p class="muted">Верно ${of(n - bad.length, n)}.</p><div class="stack">${bad.length ? btn('cq', `Повторить ошибки (${bad.length})`, 'wide', ' data-list="bad"') : ''}${btn('cq', 'Ответить ещё раз', 'wide sec', ' data-list="all"')}</div>`;
  return `<div class="chend" id="chend">${card ? `<section class="card"><div class="q-k">Вопросы по главе</div><h2 class="h">Глава прочитана</h2>${card}</section>` : ''}${nextChHtml(c, !left.length)}</div>`;
}

// ---------- перечитать главу из ошибки ----------
function viewPeek() {
  const c = chOf(cur(), UI.peek.ch), th = UI.peek.th;
  app.innerHTML = `${bar(c.title, 'перечитать', 1)}<div class="wrap">
    <div class="ch-head"><span class="ch-k">${esc(cur().b.parts[c.part].title)}</span><h1>${esc(c.title)}</h1></div>
    <div class="feed">${c.items.filter((x) => x.k === 't').map((x) => thHtml(x, x.n === th ? ' mark' : '')).join('')}</div>${btn('back', UI.peek.from.view === 'q' ? 'Вернуться к вопросу' : 'Вернуться')}</div>`;
}
const peekBtn = (k, bare) => { const x = cur(), q = x.quiz.Q[k]; return `<button type="button" class="btn ghost link" data-a="peek" data-k="${k}">${bare ? '' : 'Перечитать: '}${esc(chOf(x, q.ch).title)}&nbsp;→</button>`; };

// ---------- вопросы после главы ----------
function viewCq() {
  const { quiz: Z } = cur(), C = UI.cq, c = chOf(cur(), C.ch), n = C.list.length;
  if (C.i >= n) { viewCqEnd(c); return; }
  const k = C.list[C.i], q = Z.Q[k], a = C.ans[k];
  if (!C.ord[k]) C.ord[k] = shuffle([0, 1, 2, 3]);
  app.innerHTML = `${bar(c.title, `вопрос ${C.i + 1} из ${n}`, (C.i + (a !== undefined ? 1 : 0)) / n)}<div class="wrap"><section class="q one">
    <div class="q-k">Вопросы по главе</div><p class="q-t">${esc(q.text)}</p>${optsHtml(q.opts, C.ord[k], 0, a)}
    ${a !== undefined ? whyHtml(a === 0, q.why) + (a ? peekBtn(k) : '') : ''}</section>
    ${a !== undefined ? btn('cq-next', C.i === n - 1 ? 'Итог' : 'Дальше') : ''}</div>`;
}
function errsHtml(list) {
  const Z = cur().quiz;
  return list.map((k) => `<div class="err"><b>${esc(Z.Q[k].text)}</b><span class="ok">${esc(Z.Q[k].opts[0])}</span>${peekBtn(k, true)}</div>`).join('');
}
function viewCqEnd(c) {
  const list = UI.cq.list, bad = list.filter((k) => UI.cq.ans[k]);
  app.innerHTML = `${bar(c.title, 'вопросы по главе', 1)}<div class="wrap"><section class="card res">
    <div class="score">${of(list.length - bad.length, list.length)}</div><p class="sub2">${bad.length ? 'Ошибки&nbsp;— ниже.' : 'Без ошибок!'}</p>
    ${bad.length ? `<div class="stack">${btn('cq', `Повторить ошибки (${bad.length})`, 'wide', ' data-list="bad"')}</div>` : ''}${errsHtml(bad)}</section>
    ${nextChHtml(c, !bad.length)}</div>`;
}

// ---------- общий тест ----------
function viewQ() {
  const { quiz: Z } = cur(), st = Z.st, k = Z.cur, q = Z.Q[k], a = st.ans[k], n = st.list.length;
  const last = st.list.every((x) => st.ans[x] !== undefined);
  app.innerHTML = `${bar('Тест', `вопрос ${st.i + 1} из ${n}`, Z.count(st) / n)}<div class="wrap"><section class="q one">
    <div class="q-k">${esc(chOf(cur(), q.ch).title)}</div><p class="q-t">${esc(q.text)}</p>${optsHtml(q.opts, Z.order(k), 0, a)}
    ${a !== undefined ? whyHtml(a === 0, q.why) + (a ? peekBtn(k) : '') : ''}</section>
    ${a !== undefined ? btn('test-next', last ? 'Итог' : 'Дальше') : ''}</div>`;
}
function viewEnd() {
  const { quiz: Z } = cur(), w = Z.wrong(), n = Z.st.list.length, by = {};
  for (const k of w) by[Z.Q[k].ch] = (by[Z.Q[k].ch] || 0) + 1;
  const top = Object.keys(by).filter((id) => by[id] > 1).sort((p, q) => by[q] - by[p]).slice(0, 2).map((id) => '«' + esc(chOf(cur(), id).title.replace(/^Глава\s[^.]+\.\s*/, '')) + '»');
  app.innerHTML = `${bar('Тест', 'итог', 1)}<div class="wrap"><section class="card res">
    <div class="score">${of(n - w.length, n)}</div>
    <p class="sub2">${!w.length ? 'Без ошибок!' : top.length ? `Больше всего ошибок&nbsp;— ${top.join(' и&nbsp;')}.` : 'Ошибки&nbsp;— ниже.'}</p>
    <div class="stack">${w.length ? btn('test-err', `Повторить ошибки (${w.length})`) : ''}
      ${btn('test-all', `Пройти все ${Z.N} заново`, w.length ? 'wide sec' : 'wide')}</div>
    ${errsHtml(w)}</section></div>`;
}

// ===================== Окна =====================
function sheetHtml(kind) {
  const grip = '<div class="sh-grip"></div>';
  if (kind === 'settings') {
    const size = store.get('size', 1), theme = store.get('theme', 'auto');
    return `${grip}<h2>Настройки</h2><h3>Размер текста</h3>
      <div class="seg" role="group" aria-label="Размер текста">${[0, 1, 2].map((n) => `<button type="button" class="s${n}" data-fs="${n}" aria-pressed="${size === n}" aria-label="${['Мельче', 'Обычный', 'Крупнее'][n]}">А</button>`).join('')}</div>
      <p class="sample">На столбовой дороженьке сошлись семь мужиков.</p><h3>Тема</h3>
      <div class="seg" role="group" aria-label="Тема">${[['auto', 'Как в системе'], ['light', 'Светлая'], ['dark', 'Тёмная']].map(([k, t]) => `<button type="button" data-theme-set="${k}" aria-pressed="${theme === k}">${t}</button>`).join('')}</div>
      <div class="stack">${btn('close', 'Готово')}</div>`;
  }
  const everywhere = CLOUD.on() ? ' <b>на&nbsp;всех устройствах с&nbsp;вашим личным кодом, в&nbsp;том числе в&nbsp;прежних приложениях</b>' : '';
  if (kind === 'reset') return `${grip}<h2>Начать чтение заново?</h2><p>Прочитанное и&nbsp;ответы на&nbsp;вопросы после глав сотрутся${everywhere}. Общий тест останется как есть.</p>
    <div class="stack">${btn('reset-yes', 'Начать заново', 'wide danger')}${btn('close', 'Отмена', 'wide sec')}</div>`;
  const Z = cur().quiz; // test-all, test-err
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
  const all = [...document.querySelectorAll('#sheet button')], a = document.activeElement, first = all[0], last = all[all.length - 1];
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
function savePos() { if (UI.view === 'read') store.set('b:' + UI.book + ':pos', { ch: UI.ch, at: takePlace() }); }
function leave() { clearTimeout(posTm); savePos(); }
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
  const v = $('.verdict', q), next = $('[data-a="more"], [data-a="cq-next"], [data-a="test-next"]');
  if (!v) return;
  const safe = parseFloat(getComputedStyle(app).getPropertyValue('--safe-b')) || 0;
  const low = (next || q).getBoundingClientRect().bottom + 24 + safe;
  const dy = Math.min(Math.max(0, low - window.innerHeight), v.getBoundingClientRect().top - barBottom() - 12);
  if (dy > 0) window.scrollBy({ top: dy, behavior: still() ? 'auto' : 'smooth' });
}
function answer(o, box, byKey) {
  const { read: R, quiz: Z } = cur(), self = box.dataset.self;
  if (UI.view === 'read') R.answer(self, o);
  else if (UI.view === 'cq') {
    const k = UI.cq.list[UI.cq.i];
    if (UI.cq.ans[k] !== undefined) return;
    UI.cq.ans[k] = o;
    Z.chAnswer(k, o);
  } else if (UI.view === 'q') Z.answer(o);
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
  const p = store.get('b:' + UI.book + ':pos', null);
  go('read', { ch: id });
  if (back && p && p.ch === id && p.at) goPlace(p.at);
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
  if (v === 'peek') { const f = UI.peek.from; go(f.view, Object.assign({}, f, { peek: null })); window.scrollTo({ top: f.y || 0, behavior: 'instant' }); }
  else if (v === 'cq') { go('read', { ch: UI.cq.ch, cq: null }); const e = $('#chend'); if (e) e.scrollIntoView({ block: 'center', behavior: 'instant' }); savePos(); }
  else if (v === 'read') go('book', { tab: 'read' });
  else if (v === 'q' || v === 'end') go('book', { tab: 'test' });
  else go('home');
}

const ACT = {
  back,
  home: () => go('home'),
  book: (d) => go('book', { book: d.book || UI.book, tab: 'read' }),
  tab: (d) => go('book', { tab: d.tab }),
  cont(d) { if (d.book) UI.book = d.book; const R = cur().read; openCh(contCh(R).id, R.count() < R.CH.length); },
  ch: (d) => openCh(d.ch, UI.view === 'book'),
  more() {
    const R = cur().read, c = chOf(cur(), UI.ch), n = R.rev(c);
    if (R.pending(c)) return;
    R.more(c);
    UI.fresh = n;
    AT = null;
    draw();
    const el = document.getElementById('t' + c.items[n].n);
    if (el) el.scrollIntoView({ block: 'start', behavior: still() ? 'auto' : 'smooth' });
    posLater();
  },
  cq: (d) => startCq(d.list),
  'cq-next'() { go('cq', { cq: Object.assign({}, UI.cq, { i: UI.cq.i + 1 }) }); },
  peek(d) {
    const q = cur().quiz.Q[+d.k], from = Object.assign(snap(), { peek: null, y: Math.round(window.scrollY) });
    go('peek', { peek: { ch: q.ch, th: q.th || 0, from } });
    const el = $('.mark');
    if (el) goPlace({ id: el.id, d: 70 });
  },
  pick(d) { BOOK[d.book].quiz.pick(!!d.there); redraw(); },
  'test-go': () => go('q'),
  'test-res': () => go('end'),
  'test-next'() { const r = cur().quiz.next(); go(cur().quiz.st.done ? 'end' : 'q'); if (r === 'new') toast('Тест начали заново на другом устройстве', 4000); },
  'test-all'() { const Z = cur().quiz; if (Z.st && Z.count(Z.st)) openSheet('test-all'); else ACT['test-all-yes'](); },
  // «Повторить ошибки» — тоже новое прохождение; с кодом прежние ответы сотрутся и на других устройствах, поэтому спрашиваем
  'test-err'() { if (CLOUD.on()) openSheet('test-err'); else ACT['test-err-yes'](); },
  'test-all-yes'() { if (UI.sheet) closeSheet(); cur().quiz.start(cur().quiz.Q.map((_, k) => k)); go('q'); },
  'test-err-yes'() { if (UI.sheet) closeSheet(); const w = cur().quiz.wrong(); if (w.length) { cur().quiz.start(w); go('q'); } },
  reset: () => openSheet('reset'),
  'reset-yes'() { closeSheet(); cur().read.reset(); cur().quiz.chReset(); store.del('b:' + UI.book + ':pos'); go('book', { tab: 'read' }); toast('Чтение — с самого начала'); },
  settings: () => openSheet('settings'),
  close: closeSheet,
  checkupd() {
    if (!UPD_ON) { toast('Проверка работает только на сайте'); return; }
    toast('Проверяю…', 9000);
    updCheck().then((r) => toast(r === null ? 'Не получилось проверить. Есть ли интернет?' : r ? 'Есть новая версия — включится, когда свернёте приложение' : 'Это последняя версия', 3500));
  }
};

// Второе касание того же места сразу после смены экрана: под пальцем уже другая кнопка («Дальше» → вариант ответа). Такое пропускаем.
const TAP = { t: -1e9, x: 0, y: 0 };
const tapEcho = (e) => !window.__NOECHO && e.timeStamp - TAP.t < 350 && (e.detail === 0 || Math.hypot(e.clientX - TAP.x, e.clientY - TAP.y) < 48);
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
});
$('#veil').addEventListener('click', (e) => { if (!tapEcho(e)) { closeSheet(); tapDone(e); } });

// ===================== Запуск =====================
// вернуть экран: из сохранения (запуск) или из прежней версии (обновление)
function restore(s) {
  if (!isObj(s) || !fits(s)) return false;
  for (const k of ['view', 'book', 'tab', 'ch', 'cq', 'peek']) if (s[k] !== undefined) UI[k] = s[k];
  if (UI.tab !== 'test') UI.tab = 'read';
  AT = null;
  draw();
  return true;
}
(() => {
  if ('scrollRestoration' in history) history.scrollRestoration = 'manual'; // место возвращает приложение
  applyTheme(store.get('theme', 'auto'));
  applySize(store.get('size', 1));
  if (!restore(store.get('ui', null))) { UI.view = 'home'; draw(); }
  const p = UI.view === 'read' && store.get('b:' + UI.book + ':pos', null);
  if (p && p.ch === UI.ch && p.at) goPlace(p.at);
  if (saveFail) toast('Не получается сохранять прогресс: возможно, включён частный режим браузера', 6000);
})();

// Обновляться нельзя: идёт заставка, открыто окно или прогресс не сохраняется (он только в памяти и пропал бы)
window.appBusy = () => splash.on() || !!UI.sheet || saveFail;
window.appScreen = {
  save() { savePos(); return Object.assign(snap(), { at: takePlace() }); },
  // true — место уже на экране; иначе прокрутку вернёт блок обновления
  restore: (s) => restore(s) && !!s.at && goPlace(s.at)
};
document.addEventListener('visibilitychange', () => { if (document.visibilityState !== 'visible') savePos(); });
CLOUD.start();
