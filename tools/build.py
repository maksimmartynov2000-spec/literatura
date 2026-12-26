#!/usr/bin/env python3
"""Собирает сайт: index.html — каркас src/page.html + src/style.css + скрипты из src/ + «скелет» книг из books/;
тексты книг — отдельно, файл на книгу: books-data/<книга>.<хэш>.json. Список этих файлов ставит в sw.js (строка TEXTS).

Скелет — паспорт, заставка, названия глав, метки и номера, верные ответы, сколько вариантов: по нему считается прогресс,
поэтому полка, список глав и облако работают и тогда, когда текста ещё нет. Хэш в имени — от содержимого файла:
книга не менялась — имя прежнее, и приложения её заново не скачивают.

Книга — папка books/<имя>/: book.txt (паспорт), read.txt (чтение), test.txt (тест), splash.txt (заставка, можно без неё).
Книга в нескольких пересказах: вместо read.txt и test.txt — read-<пересказ>.txt и, если нужны вопросы к уроку, discuss.txt.
Формат — docs/kak-dobavit-knigu.md. Перед сборкой каждая книга проверяется; есть ошибка — ничего не меняется.

Запуск:  python3 tools/build.py                 — проверить книги и собрать сайт (потом python3 tools/stamp.py)
         python3 tools/build.py --check         — только проверить: книги без ошибок и сайт собран из них
         python3 tools/build.py --books=папка --out=файл   — для проверок (books-data — рядом с файлом)
"""
import hashlib
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / 'src'
META = re.compile(r'(<meta name="app-build" content=")([^"]*)(">)')
SCRIPTS = ('base.js', 'texts.js', 'splash.js', 'cloud.js', 'progress.js', 'retell.js', 'app.js', 'update.js')
TEXTS = re.compile(r'^const TEXTS = \[.*?\];$', re.M | re.S)
LIMIT_KB, LIMIT_TEXT_KB = 450, 1200


def split(d):
    """Книга → (скелет для index.html, тексты для отдельного файла). Обратно их складывает src/texts.js."""
    def chapters(cs):
        bone, text = [], []
        for c in cs:
            marks, run = [], 0
            for x in c['items'] + [None]:
                if x and x['k'] == 't':
                    run += 1
                    continue
                if run:
                    marks.append(str(run))
                    run = 0
                if x:
                    marks.append(f"{x['id']}:{x['good']}/{len(x['opts'])}{'?' if x.get('guess') else ''}")
            bone.append(dict({k: v for k, v in c.items() if k != 'items'}, items=' '.join(marks)))
            text.append([([x['text'], x['quote']] if 'quote' in x else x['text']) if x['k'] == 't' else [x['text'], x['opts'], x['why']] for x in c['items']])
        return bone, text

    bone, text = {k: v for k, v in d.items() if k not in ('chapters', 'test', 'discuss', 'vers')}, {'id': d['id']}
    if 'vers' in d:
        bone['vers'], text['vers'] = [], {}
        for v in d['vers']:
            cs, text['vers'][v['id']] = chapters(v['chapters'])
            # тексты вопросов теста — те же, что в чтении: второй раз не кладём
            bone['vers'].append(dict(v, chapters=cs, test=[[q['ch'], q['id'], q['th'], q['to']] for q in v['test']]))
    else:
        bone['chapters'], text['chapters'] = chapters(d['chapters'])
        bone['test'] = [[q['ch'], q.get('th', 0)] for q in d['test']]
        text['test'] = [[q['text'], q['opts'], q['why']] for q in d['test']]
    if 'discuss' in d:
        text['discuss'] = d['discuss']
    return bone, text


def pack(x):
    return json.dumps(x, ensure_ascii=False, separators=(',', ':'))

NB = '\u00a0'
SHORT = r'(?:[вксуоияаВКСУОИЯА]|не|на|но|по|за|из|от|до|об|во|ко|со|ни|Не|На|Но|По|За|Из|От|До|Об|Во|Ко|Со|Ни)'


def typo(t):
    """Неразрывные пробелы: перед тире, после коротких слов и инициалов, между числом и словом. Слова не меняются."""
    t = t.replace(' — ', NB + '— ')
    for _ in range(2):  # «и в доме»
        t = re.sub(r'(^|[\s«„({*])(' + SHORT + ') ', lambda m: m.group(1) + m.group(2) + NB, t)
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
                if re.sub(r'\{[^{}]+\}', '', l).count('{') + re.sub(r'\{[^{}]+\}', '', l).count('}'):
                    self.err(name, n, 'цитата { } не закрыта')
        return out

    # ---------- паспорт ----------
    KEYS = {'номер': 'n', 'автор': 'author', 'название': 'title', 'облако чтение': 'cloudRead', 'облако тест': 'cloudTest',
            'облако': 'cloud', 'предел облака': 'cloudMax', 'прежнее приложение': 'oldApp', 'пересказ': 'vers', 'прежнее чтение': 'oldRead', 'прежний тест': 'oldTest', 'о книге': 'about'}

    def passport(self):
        d = {'id': self.id, 'about': []}
        for n, l in self.lines('book.txt'):
            k, sep, v = l.partition(':')
            k, v = self.KEYS.get(k.strip()), v.strip()
            if not sep or not k or not v:
                self.err('book.txt', n, 'не понял строку — нужно «ключ: значение», ключи: ' + ', '.join(self.KEYS))
            elif k == 'about':
                d['about'].append(typo(v))
            elif k == 'vers':
                x = [t.strip() for t in v.split('|')]
                if len(x) != 4 or not re.fullmatch(r'[a-z0-9]+', x[0]) or not all(x):
                    self.err('book.txt', n, 'пересказ пишется так: пересказ: mid | Средне | ≈ 1 ч | Описание одной строкой')
                else:
                    d.setdefault('vers', []).append({'id': x[0], 'name': typo(x[1]), 'time': typo(x[2]).replace('≈ ', '≈' + NB), 'desc': typo(x[3])})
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
        for k in ('cloudRead', 'cloudTest', 'cloud'):
            if k in d and not re.fullmatch(r'[a-z0-9]{2,12}', d[k]):
                self.err('book.txt', 0, f'имя записи в облаке «{d[k]}» — только латинские буквы и цифры')
        if 'cloudMax' in d and not (d['cloudMax'].isdigit() and int(d['cloudMax']) >= 1000):
            self.err('book.txt', 0, 'предел облака — число знаков')
        elif 'cloudMax' in d:
            d['cloudMax'] = int(d['cloudMax'])
        one, many = ('cloudRead', 'cloudTest', 'oldRead', 'oldTest'), ('cloud', 'cloudMax', 'oldApp')
        for k, name in ((k, name) for name, k in self.KEYS.items() if k in (many if 'vers' not in d else one)):
            if k in d:
                self.err('book.txt', 0, f'«{name}» — только для книги ' + ('в одном пересказе' if 'vers' in d else 'в нескольких пересказах'))
        ids = [x['id'] for x in d.get('vers', [])]
        if len(set(ids)) != len(ids):
            self.err('book.txt', 0, 'метки пересказов повторяются')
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
    def read(self, name='read.txt', vers=False):
        """vers — книга в нескольких пересказах: вариантов 4, верный первым (приложение перемешает), есть вопросы «Что будет дальше?» (?>)."""
        rows = self.lines(name)
        parts, chapters, ids, i, num = [], [], set(), 0, 0
        while i < len(rows):
            n, l = rows[i]
            i += 1
            if l.startswith('## '):
                m = re.fullmatch(r'## \[([A-Za-z0-9]+)\] (.+)', l)
                if not m:
                    self.err(name, n, 'глава пишется так: ## [c0] Название или ## [c0] Глава первая | Название')
                    continue
                if not parts:
                    parts.append({'title': '', 'sub': ''})
                if m.group(1) in ids:
                    self.err(name, n, f'метка {m.group(1)} уже занята')
                ids.add(m.group(1))
                kick, sep, t = m.group(2).partition(' | ')
                chapters.append({'id': m.group(1), 'part': len(parts) - 1, 'title': typo(t if sep else kick), 'items': [], 'line': n})
                if sep:
                    chapters[-1]['kick'] = typo(kick)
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
            elif l.startswith('? ') or l.startswith('?> '):
                m = re.fullmatch(r'\?>? \[([a-z0-9]+)\] (.+)', l)
                if not m:
                    self.err(name, n, 'вопрос пишется так: ? [q0] Текст?')
                    continue
                if m.group(1) in ids:
                    self.err(name, n, f'метка {m.group(1)} уже занята')
                ids.add(m.group(1))
                opts, good, why, i = self.options(name, rows, i - 1, (4,) if vers else (3, 4))
                if vers and good:
                    self.err(name, n, 'верный вариант пишется первым — приложение само их перемешает')
                if not chapters[-1]['items']:
                    self.err(name, n, 'глава не может начинаться с вопроса')
                chapters[-1]['items'].append({'k': 'q', 'id': m.group(1), 'text': typo(m.group(2)), 'opts': opts, 'good': good, 'why': why})
                if l[1] == '>':
                    chapters[-1]['items'][-1]['guess'] = 1
                    if not vers:
                        self.err(name, n, '«Что будет дальше?» (?>) бывает только в книге с пересказами')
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

    # ---------- тест книги с пересказами: вопросы из чтения ----------
    @staticmethod
    def test_of(chapters):
        """Вопросы «на понимание» по порядку. Эпизод — тезисы от прошлого вопроса до этого (th…to): туда ведёт ссылка из ошибки."""
        out = []
        for c in chapters:
            chunk, fresh = [], True
            for x in c['items']:
                if x['k'] == 't':
                    if fresh:
                        chunk, fresh = [], False
                    chunk.append(x['n'])
                    continue
                fresh = True
                if not x.get('guess') and chunk:
                    out.append({'ch': c['id'], 'id': x['id'], 'text': x['text'], 'opts': x['opts'], 'why': x['why'], 'th': chunk[0], 'to': chunk[-1]})
        return out

    # ---------- вопросы к уроку ----------
    def discuss(self, ids):
        name, out, ch = 'discuss.txt', {}, None
        for n, l in self.lines(name, need=False):
            m = re.fullmatch(r'## \[([A-Za-z0-9]+)\]', l)
            if m:
                ch = m.group(1)
                if ch not in ids:
                    self.err(name, n, f'нет главы {ch}')
                out[ch] = []
            elif l.startswith('* ') and ch:
                out[ch].append(typo(l[2:]))
            else:
                self.err(name, n, 'нужна глава «## [c0]», под ней вопросы «* текст»')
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
        if 'vers' in d:
            for v in d['vers']:
                v['parts'], v['chapters'] = self.read(f'read-{v["id"]}.txt', True)
                v['test'] = self.test_of(v['chapters'])
            order = [c['id'] for c in d['vers'][0]['chapters']]
            for v in d['vers'][1:]:
                if [c['id'] for c in v['chapters']] != order:
                    self.err(f'read-{v["id"]}.txt', 0, 'главы должны быть те же и в том же порядке, что в первом пересказе')
        else:
            d['parts'], d['chapters'] = self.read()
            order = [c['id'] for c in d['chapters']]
            d['test'] = self.test(d['chapters'])
        q = self.discuss(order)
        if q:
            d['discuss'] = q
        d['splash'] = self.splash()
        if d.get('test') and len({q['text'] for q in d['test']}) != len(d['test']):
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
        vals = [b[k] for b in books for k in ((key,) if key == 'n' else ('cloudRead', 'cloudTest', 'cloud')) if k in b]
        for v in sorted({str(v) for v in vals if vals.count(v) > 1}):
            errs.append(f'{what} «{v}» встречается дважды')
    if errs:
        print('Сборка остановлена — исправьте тексты:')
        for e in dict.fromkeys(errs):
            print('  ' + e)
        return 2

    bones, files = [], {}
    for d in books:
        bone, text = split(d)
        body = pack(text).encode('utf-8')
        bone['file'] = f"books-data/{d['id']}.{hashlib.sha256(body).hexdigest()[:12]}.json"
        files[bone['file']] = body
        bones.append(bone)
    data = 'const BOOKS = ' + pack(bones).replace('</', '<\\/') + ';'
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
    folder, sw = target.parent / 'books-data', target.parent / 'sw.js'
    have = {f'books-data/{p.name}': p for p in folder.iterdir()} if folder.is_dir() else {}
    js = sw.read_text(encoding='utf-8') if sw.exists() else None  # в проверках сборка бывает и без sw.js
    if js is not None and len(TEXTS.findall(js)) != 1:
        print('В sw.js должна быть ровно одна строка const TEXTS = […];')
        return 2
    new = js and TEXTS.sub(lambda m: 'const TEXTS = [\n' + ''.join(f"  '{f}',\n" for f in files) + '];', js)
    if '--check' in sys.argv:
        fine = out == was and new == js and set(have) == set(files) and all(have[f].read_bytes() == files[f] for f in files)
        print('сайт собран из исходников' if fine else 'сайт устарел — запустите python3 tools/build.py')
        return 0 if fine else 1
    folder.mkdir(exist_ok=True)
    for f, body in files.items():
        if f not in have or have[f].read_bytes() != body:
            (target.parent / f).write_bytes(body)
    for f in set(have) - set(files):  # тексты прежних сборок
        have[f].unlink()
    if new != js:
        sw.write_text(new, encoding='utf-8')
    target.write_text(out, encoding='utf-8')
    kb = len(out.encode('utf-8')) / 1024
    for b in (dict(v, title=f'{b["title"]} {v["name"]}'.strip()) for b in books for v in b.get('vers', [dict(b, name='')])):
        print(f'{b["title"]}: глав {len(b["chapters"])}, тезисов {sum(x["k"] == "t" for c in b["chapters"] for x in c["items"])}, вопросов в тесте {len(b["test"])}')
    print(f'{target.name}: {kb:.0f} КБ')
    for f, body in files.items():
        print(f'{f}: {len(body) / 1024:.0f} КБ')
    if kb > LIMIT_KB or any(len(x) / 1024 > LIMIT_TEXT_KB for x in files.values()):
        print(f'Больше предела ({LIMIT_KB} КБ для index.html, {LIMIT_TEXT_KB} КБ для текста книги) — проверьте, что попало в сборку')
        return 1
    return 0


if __name__ == '__main__':
    sys.exit(main())
