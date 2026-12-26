'use strict';
// ===================== «Литература»: общее =====================
// BOOKS — скелет книг: вставляется при сборке (tools/build.py) из папок books/. Тексты — в отдельных файлах, их добавляет src/texts.js.
// После загрузки текста книга выглядит так (до неё нет text, quote, why и discuss, а opts — пустые места нужной длины):
//   { id, file: где тексты, author, title, about: [], parts: [{title, sub}], cloudRead, cloudTest, oldRead, oldTest,
//     chapters: [{id, part, title, items: [{k: 't', n, text, quote} | {k: 'q', id, text, opts, good, why}]}],
//     test: [{ch, th, text, opts, why}] — opts[0] верный, номер вопроса — место в списке,
//     splash: [{src, v: [строки], art: [[вид, поворот, путь]]}], discuss: {глава: [вопросы к уроку]} }
// Книга в нескольких пересказах: вместо parts, chapters и test — vers: [{id, name, time, desc, parts, chapters, test}], одна запись cloud (предел cloudMax),
//   прежнее приложение oldApp. У главы бывает kick («Глава первая»), у вопроса в чтении — guess («Что будет дальше?», не в счёт);
//   test собран из вопросов чтения: у них есть id, а th…to — эпизод перед вопросом.

// на github.io у всех приложений владельца один адрес: ключи берутся из адреса приложения, чужих не трогаем
const APP_KEY = 'app-' + location.pathname.replace(/[^a-z0-9]+/gi, '-');
let saveFail = false;
const store = {
  get(k, d) { try { const v = localStorage.getItem(APP_KEY + ':' + k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem(APP_KEY + ':' + k, JSON.stringify(v)); return true; } catch (e) { saveFail = true; return false; } },
  del(k) { try { localStorage.removeItem(APP_KEY + ':' + k); } catch (e) { /* нет хранилища */ } }
};
// ключи прежних приложений — только читаем
const foreign = (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } };

const VERSION = (document.querySelector('meta[name="app-version"]') || {}).content || '—';
const $ = (s, r) => (r || document).querySelector(s);
const app = $('#app');
const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const rich = (t) => esc(t).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/\{([^{}]*)\}/g, '<q>$1</q>')
  .replace(/\d+–\d+/g, '<span class="nb">$&</span>'); // {дословная цитата}; «1862–1863» не разрывать
const shuffle = (a) => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const plural = (n, one, few, many) => { const a = n % 10, b = n % 100; return a === 1 && b !== 11 ? one : a >= 2 && a <= 4 && (b < 12 || b > 14) ? few : many; };
const still = () => !!window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const isObj = (x) => !!x && typeof x === 'object' && !Array.isArray(x);
const isInt = (x, lo, hi) => Number.isInteger(x) && x >= lo && x <= hi;
const nowS = () => Math.floor(Date.now() / 1000);

let toastTm = 0;
function toast(text, ms) {
  const el = $('#toast');
  el.textContent = text;
  el.classList.toggle('up', !!$('.step')); // не закрывать «Дальше»
  el.classList.add('on');
  clearTimeout(toastTm);
  toastTm = setTimeout(() => el.classList.remove('on'), ms || 2400);
}
