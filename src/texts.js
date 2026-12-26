// ===================== Тексты книг =====================
// В странице — скелет: главы, метки, номера, верные ответы. Прогресс, счёт и облако работают по нему, текст им не нужен.
// Сам текст — файл book.file, его берём, когда книгу открывают (с устройства — sw.js, иначе из сети). Не взялся — прогресс не меняется:
// без текста не открывается ни чтение, ни тест, а то, что уже записано, остаётся как было.

// "3 q0:0/4 2 q1:0/4?" — три тезиса, вопрос q0 (верный 0, вариантов 4), два тезиса, угадайка q1
(() => {
  const grow = (list) => {
    let n = 0;
    for (const c of list) {
      c.items = c.items.split(' ').flatMap((s) => {
        const m = /^(\w+):(\d)\/(\d)(\??)$/.exec(s);
        if (m) return [Object.assign({ k: 'q', id: m[1], good: +m[2], opts: Array(+m[3]).fill('') }, m[4] ? { guess: 1 } : {})];
        return Array.from({ length: +s }, () => ({ k: 't', n: ++n }));
      });
    }
  };
  for (const b of BOOKS) {
    for (const v of b.vers || []) { grow(v.chapters); v.test = v.test.map(([ch, id, th, to]) => ({ ch, id, th, to })); }
    if (!b.vers) { grow(b.chapters); b.test = b.test.map(([ch, th]) => (th ? { ch, th } : { ch })); }
  }
})();

const TEXT = {
  ok: {},   // книга: тексты на месте
  wait: {}, // книга: загрузка идёт
  // Обещание: '' — готово; 'net' — нет связи; 'gone' — такого файла на сайте уже нет: вышла новая версия, а эта страница — прежняя
  need(id) {
    if (TEXT.ok[id]) return Promise.resolve('');
    return TEXT.wait[id] || (TEXT.wait[id] = TEXT.load(BOOKS.find((b) => b.id === id)).then((r) => { delete TEXT.wait[id]; return r; }));
  },
  async load(b) {
    const stop = window.AbortController ? new AbortController() : null, tm = setTimeout(() => stop && stop.abort(), 60000);
    try {
      const r = await fetch(b.file, stop ? { signal: stop.signal } : {});
      if (r.status === 404) return 'gone';
      if (r.status !== 200) return 'net';
      const d = await r.json();
      if (!TEXT.fits(b, d)) return 'gone';
      TEXT.put(b, d);
      TEXT.ok[b.id] = true;
      return '';
    } catch (e) { return 'net'; } finally { clearTimeout(tm); }
  },
  // тексты — от этого скелета: столько же глав, тезисов, вопросов и вариантов
  fits(b, d) {
    const same = (cs, ts) => Array.isArray(ts) && ts.length === cs.length && cs.every((c, i) => Array.isArray(ts[i]) && ts[i].length === c.items.length
      && c.items.every((x, k) => { const t = ts[i][k]; return x.k === 't' ? typeof t === 'string' || (Array.isArray(t) && t.length === 2) : Array.isArray(t) && t.length === 3 && Array.isArray(t[1]) && t[1].length === x.opts.length; }));
    if (!isObj(d) || d.id !== b.id) return false;
    return b.vers ? isObj(d.vers) && b.vers.every((v) => same(v.chapters, d.vers[v.id])) : same(b.chapters, d.chapters) && Array.isArray(d.test) && d.test.length === b.test.length;
  },
  put(b, d) {
    const ask = (x, t) => { [x.text, x.opts, x.why] = t; };
    const fill = (cs, ts) => cs.forEach((c, i) => c.items.forEach((x, k) => {
      const t = ts[i][k];
      if (x.k === 'q') ask(x, t); else if (typeof t === 'string') x.text = t; else [x.text, x.quote] = t;
    }));
    if (b.vers) {
      for (const v of b.vers) {
        fill(v.chapters, d.vers[v.id]);
        const q = {};
        for (const c of v.chapters) for (const x of c.items) if (x.k === 'q') q[x.id] = x;
        for (const t of v.test) { const x = q[t.id]; ask(t, [x.text, x.opts, x.why]); }
      }
    } else {
      fill(b.chapters, d.chapters);
      b.test.forEach((t, k) => ask(t, d.test[k]));
    }
    b.discuss = d.discuss;
    for (const x of BOOK[b.id].all) x.b.discuss = d.discuss; // у пересказа — своя копия паспорта
  }
};
// книгу, на которой остановились, берём сразу: пока идёт заставка, она успеет
setTimeout(() => { const id = store.get('book', ''); if (BOOKS.some((b) => b.id === id)) TEXT.need(id); }, 0);
