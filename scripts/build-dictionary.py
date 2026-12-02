#!/usr/bin/env python3
"""Собирает словарь «Словодела» в games/dictionary.txt.

Источники:
  • словарь OpenCorpora (через pymorphy3 и pymorphy3-dicts-ru) — CC BY-SA 3.0, https://opencorpora.org
  • частотность FrequencyWords (Hermit Dave), ru_50k.txt — CC BY-SA 4.0,
    https://github.com/hermitdave/FrequencyWords
Готовый словарь — производная работа, поэтому тоже распространяется по CC BY-SA (см. games/DICTIONARY-LICENSE.md).

Что попадает в словарь:
  • только слова, которые есть в словаре OpenCorpora (догадки анализатора о незнакомых словах не берём);
  • нарицательные существительные в именительном падеже единственного числа (сама начальная форма);
  • существительные, у которых есть только множественное число (ножницы, сани) — в именительном падеже;
  • без имён, фамилий, отчеств, топонимов, организаций, торговых марок, аббревиатур, инициалов,
    опечаток и искажённых форм (граммемы Name, Surn, Patr, Geox, Orgn, Trad, Abbr, Init, Erro, Dist);
  • только буквы А–Я (Ё пишется как Е — в наборе фишек её нет), длина от 2 до 15 букв.

Формат: по строке на слово, «слово ранг». Ранг — место по частоте в FrequencyWords (1 — самое частое),
0 — слова нет в списке частотности (редкое). Строки отсортированы: сначала частые, потом редкие по алфавиту.

Запуск:  python3 scripts/build-dictionary.py путь/к/ru_50k.txt
"""
import re
import sys
from pathlib import Path

import pymorphy3
import pymorphy3_dicts_ru

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / 'games' / 'dictionary.txt'
BANNED = {'Name', 'Surn', 'Patr', 'Geox', 'Orgn', 'Trad', 'Abbr', 'Init', 'Erro', 'Dist'}
LETTERS = re.compile(r'^[а-я]{2,15}$')


def norm(w):
    return w.lower().replace('ё', 'е')


def main():
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    rank = {}
    with open(sys.argv[1], encoding='utf-8') as f:
        for i, line in enumerate(f, 1):
            w = norm(line.split()[0])
            rank.setdefault(w, i)

    morph = pymorphy3.MorphAnalyzer(lang='ru')
    good, bad = set(), set()
    # iter_known_words перебирает только формы из словаря OpenCorpora, без предсказаний для незнакомых слов
    for word, tag, normal_form, _para, _idx in morph.dictionary.iter_known_words():
        if tag.POS != 'NOUN' or 'nomn' not in tag or word != normal_form:
            continue
        if not ('sing' in tag or ('plur' in tag and 'Pltm' in tag)):
            continue
        w = norm(word)
        if not LETTERS.match(w):
            continue
        if tag.grammemes & BANNED:
            bad.add(w)          # имя, топоним и т. п. — но если есть нарицательное значение, слово останется
        else:
            good.add(w)

    words = sorted(good, key=lambda w: (rank.get(w, 10**9), w))
    OUT.write_text(''.join(f'{w} {rank.get(w, 0)}\n' for w in words), encoding='utf-8')
    ranked = sum(1 for w in words if w in rank)
    print(f'Готово: {len(words)} слов ({ranked} с частотой), отброшено только-имён: {len(bad - good)} → {OUT}')
    print(f'Словарь pymorphy3-dicts-ru {pymorphy3_dicts_ru.__version__}')


if __name__ == '__main__':
    main()
