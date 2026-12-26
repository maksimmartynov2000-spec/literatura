#!/usr/bin/env python3
"""Сверка текстов книги с оригиналом: каждая цитата {…} должна быть в нём дословно.

  python3 tools/quotes.py <папка в books> <оригинал.txt>   — сверить цитаты и показать числа
  python3 tools/quotes.py <папка в books>                  — только числа: объём, время чтения, длина вариантов

Оригинал в репозиторий не класть. е и ё, пробелы, тире, многоточие и вид кавычек приводятся к одному виду; слова и порядок — нет.
Первая буква цитаты может быть заглавной, знак препинания в самом конце цитаты не сверяется.
Время чтения: тысяча знаков в минуту и треть минуты на вопрос."""
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


def norm(t):
    t = t.replace('ё', 'е').replace('Ё', 'Е').replace('…', '...')
    t = re.sub(r'[—–\u2212]', '-', t)
    t = re.sub(r'[«»„“”"]', '', t)
    t = re.sub(r'[\s\u00a0]+', ' ', t)
    return re.sub(r' ?- ?', '-', t).strip()


def main():
    if len(sys.argv) < 2:
        print(__doc__)
        return 2
    d = ROOT / 'books' / sys.argv[1]
    if not d.is_dir():
        print(f'нет папки {d}')
        return 2
    orig = norm(Path(sys.argv[2]).read_text(encoding='utf-8')) if len(sys.argv) > 2 else None
    bad = total = 0
    for f in sorted(d.glob('*.txt')):
        if f.name == 'book.txt':
            continue
        text, n, qs, longest, opts = 0, 0, 0, 0, []
        for i, line in enumerate(f.read_text(encoding='utf-8').split('\n'), 1):
            line = line.strip()
            if not line or line.startswith('//'):
                continue
            for q in re.findall(r'\{([^{}]+)\}', line):
                total += 1
                if orig is None:
                    continue
                s = re.sub(r'[.,;:!?]+$', '', norm(q))
                # цитата начинается и кончается на границе слова
                pat = r'(?<!\w)' + ('' if not s else f'[{re.escape(s[0].lower() + s[0].upper())}]' + re.escape(s[1:])) + r'(?!\w)'
                if not re.search(pat, orig):
                    bad += 1
                    print(f'{f.name}, строка {i}: нет в оригинале: {q}')
            if f.name.startswith('read-'):
                if line[0] == '?':
                    qs += 1
                    opts = []
                elif line[:2] in ('+ ', '- '):
                    opts.append(len(line) - 2)
                    if len(opts) == 4 and opts[0] == max(opts) and opts[0] > 1.25 * max(opts[1:]):
                        longest += 1
                        print(f'{f.name}, строка {i - 3}: верный вариант заметно длиннее остальных')
                elif line[0] not in '#=>':
                    n += 1
                    text += len(re.sub(r'[{}*]', '', line))
        if n:
            print(f'{f.name}: тезисов {n}, знаков {text}, в среднем {text // n}, вопросов {qs}, чтение ≈ {text / 1000 + qs * 0.3:.0f} мин')
    print(f'цитат {total}' + ('' if orig is None else f', не найдено {bad}'))
    return 1 if bad else 0


if __name__ == '__main__':
    sys.exit(main())
