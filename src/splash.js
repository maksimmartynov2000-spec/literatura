// ---------- заставка ----------
// Сцены — books/<книга>/splash.txt; показываем сцены книги, которую открывали последней. Сцена случайная, но не та же, что в прошлый раз.
// Касание работает с 5-й секунды, через 10 секунд заставка закрывается сама. После фонового обновления (appUpdated) её нет.
// Проверки: ?scene=1… — нужная сцена, window.__NOSPLASH — без заставки.
const splash = (() => {
  const api = { shown: false, closed: true, scene: 0, ready: false, on: () => !api.closed, close() { /* не показана */ } };
  const forced = +new URLSearchParams(location.search).get('scene') || 0;
  let seen = false;
  try { seen = sessionStorage.getItem(APP_KEY + ':splash') === '1'; } catch (e) { /* нет хранилища */ }
  const last = BOOKS.find((b) => b.id === store.get('book', '')), book = last && last.splash.length ? last : BOOKS.find((b) => b.splash.length);
  if (!book || window.__NOSPLASH || ((seen || window.appUpdated) && !forced)) return api;
  try { sessionStorage.setItem(APP_KEY + ':splash', '1'); } catch (e) { /* нет хранилища */ }

  const all = book.splash.length, was = store.get('splash', 0);
  let n = forced >= 1 && forced <= all ? forced : 1 + Math.floor(Math.random() * all);
  if (!forced && n === was && all > 1) n = (n % all) + 1;
  store.set('splash', n);
  const sc = book.splash[n - 1];

  // стихи — по словам
  const words = sc.v.join(' ').split(' ').length, step = Math.min(0.32, 3.2 / words);
  let wi = 0;
  // {цитата} внутри рассказа — курсивом в «ёлочках»; без скобок — стихи, всё курсивом
  const prose = sc.v.some((l) => l.includes('{'));
  let inQ = false;
  const word = (w) => w.split(/([{}])/).map((s) => { if (s === '{') { inQ = true; return '<i>«</i>'; } if (s === '}') { inQ = false; return '<i>»</i>'; } return s && (inQ ? `<i>${esc(s)}</i>` : esc(s)); }).join('');
  const verse = sc.v.map((line) => '<span class="l">' + line.split(' ').map((w) => `<span class="w" style="--d:${(0.5 + step * wi++).toFixed(2)}s">${word(w)}</span>`).join(' ') + '</span>').join('');
  // рисунок — по линиям
  const per = 3.6 / sc.art.length;
  const art = sc.art.map(([kind, turn, d], i) => {
    const css = `--d:${(0.3 + per * i).toFixed(2)}s;--t:${Math.max(0.5, Math.min(1.1, per * 2.2)).toFixed(2)}s`;
    if (kind === 'dot') { const [x, y, r] = d.split(' '); return `<circle class="dot" cx="${x}" cy="${y}" r="${r}" style="${css}"/>`; }
    return `<path class="${kind}"${kind === 'fl' ? '' : ' pathLength="1"'}${turn ? ` transform="${turn}"` : ''} d="${d}" style="${css}"/>`;
  }).join('');
  const el = document.createElement('div');
  el.id = 'splash';
  el.dataset.scene = n;
  el.setAttribute('aria-label', 'Заставка');
  el.innerHTML = `<div class="sp-page"><h1 class="sp-title">${esc(book.title)}</h1><p class="sp-sub">${esc(book.author)}</p>
    <div class="sp-body"><div class="sp-text"><p class="sp-verse${prose ? ' prose' : ''}">${verse}</p><p class="sp-src" style="--d:${(0.9 + step * wi).toFixed(2)}s">— ${esc(sc.src)}</p></div>
    <div class="sp-pic"><svg class="sp-art" viewBox="0 0 240 200" aria-hidden="true">${art}</svg></div></div></div><div class="sp-hint">Коснитесь, чтобы начать</div>`;
  document.body.append(el);
  app.inert = true;
  // кадр — по рисунку, без пустого неба: рисунок крупнее
  const svg = $('.sp-art', el);
  try {
    const b = svg.getBBox();
    if (b.width > 0) svg.setAttribute('viewBox', [b.x - 8, b.y - 8, b.width + 16, b.height + 16].map((v) => v.toFixed(1)).join(' '));
  } catch (e) { /* кадр по умолчанию */ }
  // название — в одну строку, если помещается
  const ttl = $('.sp-title', el);
  const fit = () => {
    ttl.classList.remove('wrap'); ttl.style.fontSize = '';
    let fs = parseFloat(getComputedStyle(ttl).fontSize);
    while (ttl.scrollWidth > ttl.clientWidth + 1 && fs > 20) { fs -= 1; ttl.style.fontSize = fs + 'px'; }
    if (ttl.scrollWidth > ttl.clientWidth + 1) ttl.classList.add('wrap');
  };
  fit();
  addEventListener('resize', fit);

  Object.assign(api, { shown: true, closed: false, scene: n });
  api.close = () => {
    if (api.closed) return;
    api.closed = true;
    removeEventListener('resize', fit);
    app.inert = false;
    el.classList.add('out');
    if (still()) el.remove(); else setTimeout(() => el.remove(), 420);
  };
  setTimeout(() => { api.ready = true; el.classList.add('ready'); el.setAttribute('role', 'button'); el.tabIndex = 0; }, 5000);
  setTimeout(api.close, 10000);
  el.addEventListener('click', (e) => { e.stopPropagation(); if (api.ready) api.close(); });
  el.addEventListener('keydown', (e) => { if (api.ready && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); api.close(); } });
  return api;
})();
