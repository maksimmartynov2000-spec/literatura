#!/usr/bin/env python3
"""Собирает index.html: каркас src/page.html + src/style.css + книги из books/ + скрипты из src/.

Книга — папка books/<имя>/: book.txt (паспорт), read.txt (чтение), test.txt (тест), splash.txt (заставка, можно без неё).
Формат — docs/kak-dobavit-knigu.md. Перед сборкой каждая книга проверяется; есть ошибка — index.html не меняется.

Запуск:  python3 tools/build.py                 — проверить книги и собрать index.html (потом python3 tools/stamp.py)
         python3 tools/build.py --check         — только проверить: книги без ошибок и index.html собран из них
         python3 tools/build.py --books=папка --out=файл   — для проверок
"""
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / 'src'
META = re.compile(r'(<meta name="app-build" content=")([^"]*)(">)')
SCRIPTS = ('base.js', 'splash.js', 'cloud.js', 'progress.js', 'app.js', 'update.js')
LIMIT_KB = 2000

NB = '\u00a0'
SHORT = r'(?:[вксуоияаВКСУОИЯА]|не|на|но|по|за|из|от|до|об|во|ко|со|ни|Не|На|Но|По|За|Из|От|До|Об|Во|Ко|Со|Ни)'


def typo(t):
    """Неразрывные пробелы: перед тире, после коротких слов и инициалов, между числом и словом. Слова не меняются."""
    t = t.replace(' — ', NB + '— ')
    for _ in range(2):  # «и в доме»
        t = re.sub(r'(^|[\s«„(*])(' + SHORT + ') ', lambda m: m.group(1) + m.group(2) + NB, t)
    t = re.sub(r' (же|ли|бы|ль)(?=[\s,.!?;:…»])', NB + r'\1', t)
    t = re.sub(r'\b([А-ЯЁ]\.) (?=[А-ЯЁ])', r'\1' + NB, t)
    return re.sub(r'(\d) (?=[а-яёА-ЯЁ%])', r'\1' + NB, t)


class Book:
    def __init__(self, folder):
        self.dir, self.id, self.errs = folder, folder.name, []

    def err(self, name, n, text):
        self.errs.append(f'{self.dir.name}/{name}' + (f', строка {n}' if n else '') + f': {text}')

    def lines(self, name, need=True):
        p = self.dir / name
        if not p.is_file():
            if need:
                self.err(name, 0, 'нет файла')
            return []
        out = []
        for n, l in enumerate(p.read_text(encoding='utf-8').split('\n'), 1):
            l = l.strip()
            if l and not l.startswith('//'):
                out.append((n, l))
        return out

    # ---------- паспорт ----------
    KEYS = {'номер': 'n', 'автор': 'author', 'название': 'title', 'облако чтение': 'cloudRead', 'облако тест': 'cloudTest',
            'прежнее чтение': 'oldRead', 'прежний тест': 'oldTest', 'о книге': 'about'}

    def passport(self):
        d = {'id': self.id, 'about': []}
        for n, l in self.lines('book.txt'):
            k, sep, v = l.partition(':')
            k, v = self.KEYS.get(k.strip()), v.strip()
            if not sep or not k or not v:
                self.err('book.txt', n, 'не понял строку — нужно «ключ: значение», ключи: ' + ', '.join(self.KEYS))
            elif k == 'about':
                d['about'].append(typo(v))
            elif k in d:
                self.err('book.txt', n, 'такая строка уже есть')
            else:
                d[k] = v
        for k, name in (('n', 'номер'), ('author', 'автор'), ('title', 'название')):
            if k not in d:
                self.err('book.txt', 0, f'нет строки «{name}: …»')
        if not re.fullmatch(r'[a-z0-9-]+', self.id):
            self.err('book.txt', 0, 'имя папки — только латинские буквы, цифры и дефис')
        if not str(d.get('n', '1')).isdigit():
            self.err('book.txt', 0, 'номер — целое число')
        d['n'] = int(d['n']) if str(d.get('n', '')).isdigit() else 0
        for k in ('cloudRead', 'cloudTest'):
            if k in d and not re.fullmatch(r'[a-z0-9]{2,12}', d[k]):
                self.err('book.txt', 0, f'имя записи в облаке «{d[k]}» — только латинские буквы и цифры')
        d['author'] = typo(d.get('author', ''))
        return d

    # ---------- вопросы: «? [метка] текст», «+ верный», «- неверный», «= пояснение» ----------
    def options(self, name, rows, i, count):
        """Варианты и пояснение после строки вопроса rows[i]. Возвращает (варианты, номер верного, пояснение, следующая строка)."""
        start, opts, good, why = rows[i][0], [], [], None
        i += 1
        while i < len(rows) and rows[i][1][:2] in ('+ ', '- '):
            if rows[i][1][0] == '+':
                good.append(len(opts))
            opts.append(rows[i][1][2:].strip())
            i += 1
        if i < len(rows) and rows[i][1].startswith('= '):
            why = rows[i][1][2:].strip()
            i += 1
        if len(opts) not in count:
            self.err(name, start, f'вариантов {len(opts)}, а нужно ' + ' или '.join(map(str, count)))
        if len(good) != 1:
            self.err(name, start, f'верный вариант (+) должен быть ровно один, а их {len(good)}')
        if len(set(opts)) != len(opts):
            self.err(name, start, 'варианты повторяются')
        if not why:
            self.err(name, start, 'нет пояснения (= …)')
        return [typo(o) for o in opts], good[0] if good else 0, typo(why or ''), i

    # ---------- чтение ----------
    def read(self):
        name, rows = 'read.txt', self.lines('read.txt')
        parts, chapters, ids, i, num = [], [], set(), 0, 0
        while i < len(rows):
            n, l = rows[i]
            i += 1
            if l.startswith('## '):
                m = re.fullmatch(r'## \[([a-z0-9]+)\] (.+)', l)
                if not m:
                    self.err(name, n, 'глава пишется так: ## [c0] Название')
                    continue
                if not parts:
                    self.err(name, n, 'до первой главы нужна часть: # Название | подпись')
                    parts.append({'title': '', 'sub': ''})
                if m.group(1) in ids:
                    self.err(name, n, f'метка {m.group(1)} уже занята')
                ids.add(m.group(1))
                chapters.append({'id': m.group(1), 'part': len(parts) - 1, 'title': typo(m.group(2)), 'items': [], 'line': n})
            elif l.startswith('# '):
                t, _, sub = l[2:].partition('|')
                parts.append({'title': typo(t.strip()), 'sub': typo(sub.strip())})
            elif not chapters:
                self.err(name, n, 'текст до первой главы')
            elif l.startswith('> '):
                last = chapters[-1]['items'][-1] if chapters[-1]['items'] else None
                if not last or last['k'] != 't':
                    self.err(name, n, 'цитата (>) должна идти сразу после тезиса')
                else:
                    last['quote'] = (last['quote'] + '\n' if 'quote' in last else '') + l[2:]
            elif l.startswith('? '):
                m = re.fullmatch(r'\? \[([a-z0-9]+)\] (.+)', l)
                if not m:
                    self.err(name, n, 'вопрос пишется так: ? [q0] Текст?')
                    continue
                if m.group(1) in ids:
                    self.err(name, n, f'метка {m.group(1)} уже занята')
                ids.add(m.group(1))
                opts, good, why, i = self.options(name, rows, i - 1, (3, 4))
                if not chapters[-1]['items']:
                    self.err(name, n, 'глава не может начинаться с вопроса')
                chapters[-1]['items'].append({'k': 'q', 'id': m.group(1), 'text': typo(m.group(2)), 'opts': opts, 'good': good, 'why': why})
            elif re.match(r'[+=>?#-]', l):
                self.err(name, n, f'строка «{l[:40]}» не на своём месте')
            else:
                if l.count('**') % 2:
                    self.err(name, n, 'жирный шрифт (**) не закрыт')
                num += 1
                chapters[-1]['items'].append({'k': 't', 'n': num, 'text': typo(l)})
        for c in chapters:
            line = c.pop('line')
            if not any(x['k'] == 't' for x in c['items']):
                self.err(name, line, f'в главе {c["id"]} нет тезисов')
        if not chapters:
            self.err(name, 0, 'нет ни одной главы')
        return parts, chapters

    # ---------- тест ----------
    def test(self, chapters):
        name, rows, out, i = 'test.txt', self.lines('test.txt', need=False), [], 0
        where = {x['n']: c['id'] for c in chapters for x in c['items'] if x['k'] == 't'}
        ids = {c['id'] for c in chapters}
        while i < len(rows):
            n, l = rows[i]
            m = re.fullmatch(r'\? \[(\d+) ([a-z0-9]+)(?: т(\d+))?\] (.+)', l)
            if not m:
                self.err(name, n, 'вопрос пишется так: ? [1 c0 т2] Текст? — номер, глава, тезис с ответом (можно без него)')
                i += 1
                continue
            num, ch, th = int(m.group(1)), m.group(2), int(m.group(3) or 0)
            if num != len(out) + 1:
                self.err(name, n, f'номер {num}, а по порядку должен быть {len(out) + 1}')
            if ch not in ids:
                self.err(name, n, f'в read.txt нет главы {ch}')
            elif th and where.get(th) != ch:
                self.err(name, n, f'тезис {th} не из главы {ch}' + (f', а из {where[th]}' if th in where else ' — такого нет'))
            opts, good, why, i = self.options(name, rows, i, (4,))
            if good != 0:
                self.err(name, n, 'в тесте верный вариант пишется первым — приложение само их перемешает')
            q = {'ch': ch, 'text': typo(m.group(4)), 'opts': opts, 'why': why}
            if th:
                q['th'] = th
            out.append(q)
        return out

    # ---------- заставка ----------
    def splash(self):
        name, out = 'splash.txt', []
        for n, l in self.lines(name, need=False):
            if l.startswith('@ '):
                out.append({'src': typo(l[2:]), 'v': [], 'art': []})
            elif not out:
                self.err(name, n, 'сцена начинается со строки «@ источник»')
            elif l.startswith('> '):
                out[-1]['v'].append(l[2:])
            else:
                x = [p.strip() for p in l.split('|')]
                if len(x) != 3 or not re.fullmatch(r'(ln|fl|dot)( thin| red| thin red)?', x[0]) or not re.fullmatch(r'(rotate\([-\d. ]+\))?', x[1]) \
                        or not re.fullmatch(r'[-\d. ]+' if x[0] == 'dot' else r'[MmLlHhVvCcSsQqTtAaZz\d., -]+', x[2]):
                    self.err(name, n, 'линия рисунка пишется так: ln thin | | M10 112 L20 30')
                else:
                    out[-1]['art'].append(x)
        for k, s in enumerate(out, 1):
            if not s['v'] or not s['art']:
                self.err(name, 0, f'в сцене {k} нет стихов или рисунка')
        return out

    def load(self):
        d = self.passport()
        d['parts'], d['chapters'] = self.read()
        d['test'] = self.test(d['chapters'])
        d['splash'] = self.splash()
        if d['test'] and len({q['text'] for q in d['test']}) != len(d['test']):
            self.err('test.txt', 0, 'есть одинаковые вопросы')
        return d


def main():
    arg = lambda k: next((a.split('=', 1)[1] for a in sys.argv[1:] if a.startswith(f'--{k}=')), None)
    folder = Path(arg('books') or ROOT / 'books')
    books, errs = [], []
    for p in sorted(folder.iterdir()):
        if p.is_dir():
            b = Book(p)
            books.append(b.load())
            errs += b.errs
    books.sort(key=lambda d: (d['n'], d['id']))
    if not books:
        errs.append(f'в {folder} нет ни одной книги')
    for key, what in (('n', 'номер книги'), ('cloudRead', 'имя записи в облаке'), ('cloudTest', 'имя записи в облаке')):
        vals = [b[k] for b in books for k in ((key,) if key == 'n' else ('cloudRead', 'cloudTest')) if k in b]
        for v in sorted({str(v) for v in vals if vals.count(v) > 1}):
            errs.append(f'{what} «{v}» встречается дважды')
    if errs:
        print('Сборка остановлена — исправьте тексты:')
        for e in dict.fromkeys(errs):
            print('  ' + e)
        return 2

    data = 'const BOOKS = ' + json.dumps(books, ensure_ascii=False, separators=(',', ':')).replace('</', '<\\/') + ';'
    js = '\n\n'.join((SRC / f).read_text(encoding='utf-8').rstrip() for f in SCRIPTS)
    if '</script' in js.lower():
        print('В скрипте есть «</script» — так страницу собирать нельзя')
        return 2
    out = (SRC / 'page.html').read_text(encoding='utf-8')
    for mark, text in (('/*@CSS@*/', (SRC / 'style.css').read_text(encoding='utf-8').rstrip()), ('/*@DATA@*/', data), ('/*@JS@*/', js)):
        if out.count(mark) != 1:
            print(f'В src/page.html должна быть ровно одна метка {mark}')
            return 2
        out = out.replace(mark, text)

    target = Path(arg('out') or ROOT / 'index.html')
    was = target.read_text(encoding='utf-8') if target.exists() else ''
    old = META.search(was)
    if old:  # метка остаётся прежней: её меняет tools/stamp.py, и только если изменилось содержимое
        out = META.sub(lambda m: m.group(1) + old.group(2) + m.group(3), out, count=1)
    if '--check' in sys.argv:
        print('index.html собран из исходников' if out == was else 'index.html устарел — запустите python3 tools/build.py')
        return 0 if out == was else 1
    target.write_text(out, encoding='utf-8')
    kb = len(out.encode('utf-8')) / 1024
    for b in books:
        print(f'{b["title"]}: глав {len(b["chapters"])}, тезисов {sum(x["k"] == "t" for c in b["chapters"] for x in c["items"])}, вопросов в тесте {len(b["test"])}')
    print(f'{target.name}: {kb:.0f} КБ')
    if kb > LIMIT_KB:
        print(f'Больше {LIMIT_KB} КБ — проверьте, что попало в сборку')
        return 1
    return 0


if __name__ == '__main__':
    sys.exit(main())
