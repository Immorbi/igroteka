'use strict';
// Тесты «Словодела»: словарь, проверка слов и пересечений, очки, допустимость ходов, бот.
const test = require('node:test');
const assert = require('node:assert/strict');
const words = require('../games/words');
const dictionary = require('../games/dictionary');

const fresh = (rack0, level = 'hard') => {
  const s = words.init(0, { level });
  if (rack0) s.racks[0] = rack0;
  return s;
};
const empty = () => Array.from({ length: 15 }, () => Array(15).fill(null));

test('словарь: нарицательные существительные, без имён и аббревиатур', () => {
  for (const w of ['кот', 'ножницы', 'сани', 'кофе', 'еж']) assert.ok(dictionary.has(w), w);
  for (const w of ['москва', 'иван', 'ссср', 'маша', 'бежать', 'красивый']) assert.ok(!dictionary.has(w), w);
  for (const w of dictionary.RANK.keys()) assert.match(w, /^[А-Я]{2,15}$/);
  assert.ok(dictionary.RANK.size > 30000);
});

test('первое слово: через центр, только из словаря, очки', () => {
  const s = fresh(['К', 'О', 'Т', 'А', 'А', 'А', 'А']);
  assert.match(words.move(s, 0, { type: 'place', tiles: [{ i: 0, r: 0, c: 0 }, { i: 1, r: 0, c: 1 }] }), /звезду/);
  // КТО — не существительное, его нет в словаре
  assert.match(words.move(s, 0, { type: 'place', tiles: [{ i: 0, r: 7, c: 6 }, { i: 2, r: 7, c: 7 }, { i: 1, r: 7, c: 8 }] }), /Нет в словаре: КТО/);
  assert.equal(words.move(s, 0, { type: 'place', tiles: [{ i: 0, r: 7, c: 6 }, { i: 1, r: 7, c: 7 }, { i: 2, r: 7, c: 8 }] }), undefined);
  assert.equal(s.scores[0], 2 + 1 + 2); // на старте бонуса нет
  assert.equal(s.board[7][7], 'О');
  assert.equal(s.racks[0].length, 7);
  assert.equal(s.turn, 1);
  assert.equal(words.view(s, 1).racks, null); // чужие буквы не видны
});

test('выкладка: примыкание, без дыр, в одну линию', () => {
  const s = fresh();
  s.board[7][6] = 'К'; s.board[7][7] = 'О'; s.board[7][8] = 'Т';
  s.racks[0] = ['С', 'Н', 'А', 'А', 'А', 'А', 'А'];
  assert.match(words.move(s, 0, { type: 'place', tiles: [{ i: 0, r: 0, c: 0 }, { i: 1, r: 0, c: 1 }] }), /примыкать/);
  assert.match(words.move(s, 0, { type: 'place', tiles: [{ i: 0, r: 6, c: 7 }, { i: 1, r: 9, c: 7 }] }), /пустых/);
  assert.match(words.move(s, 0, { type: 'place', tiles: [{ i: 0, r: 6, c: 7 }, { i: 1, r: 8, c: 8 }] }), /линию/);
  assert.equal(words.move(s, 0, { type: 'place', tiles: [{ i: 0, r: 6, c: 7 }, { i: 1, r: 8, c: 7 }] }), undefined); // СОН
  assert.equal(s.scores[0], 2 + 1 + 1);
});

test('бонус занятой клетки не применяется повторно', () => {
  const s = fresh(['О', 'Т', 'А', 'А', 'А', 'А', 'А']);
  s.board[6][6] = 'К'; // К лежит на ×2 слово
  // КОТ по строке 6: Т встаёт на (6,8) — тоже ×2 слово; итого ×2, а не ×4
  const res = words._evaluate(s, 0, [{ i: 0, r: 6, c: 7 }, { i: 1, r: 6, c: 8 }]);
  assert.equal(res.error, undefined);
  assert.equal(res.score, (2 + 1 + 2) * 2);
  const gen = words._engine().generate(s.board, s.racks[0]).find((m) => m.word === 'КОТ' && m.tiles.length === 2 && m.tiles[0].r === 6);
  assert.equal(gen.score, res.score);
});

test('универсальная фишка: любая буква и 0 очков', () => {
  const s = fresh(['К', '*', 'Т', 'А', 'А', 'А', 'А']);
  assert.match(words.move(s, 0, { type: 'place', tiles: [{ i: 0, r: 7, c: 6 }, { i: 1, r: 7, c: 7 }, { i: 2, r: 7, c: 8 }] }), /букву/);
  assert.equal(words.move(s, 0, { type: 'place', tiles: [{ i: 0, r: 7, c: 6 }, { i: 1, r: 7, c: 7, l: 'О' }, { i: 2, r: 7, c: 8 }] }), undefined);
  assert.equal(s.board[7][7], 'о'); // на поле — строчная
  assert.equal(s.scores[0], 2 + 0 + 2);
  const moves = words._engine().generate(empty(), ['К', '*', 'Т']);
  assert.ok(moves.some((m) => m.word === 'КОТ' && m.tiles.some((t) => t.blank)));
});

// Партия ботов: на каждой позиции все найденные движком ходы проходят проверку правил,
// все слова (и перпендикулярные) есть в словаре, а очки движка совпадают с подсчётом правил.
test('все найденные ходы допустимы, очки и пересечения сходятся', () => {
  const engine = words._engine();
  let checked = 0, withCross = 0;
  // раздачи случайные: на неудачной руке ходов мало, поэтому играем несколько партий, пока не наберём проверок
  for (let game = 0; game < 8 && (checked < 200 || !withCross); game++) {
  const s = fresh(null, 'hard');
  for (let turn = 0; turn < 30 && s.winner == null; turn++) {
    const seat = s.turn;
    const moves = engine.generate(s.board, s.racks[seat]);
    for (const m of moves.slice(0, 400)) {
      const tiles = engine.toRackTiles(m, s.racks[seat]);
      const res = words._evaluate(s, seat, tiles);
      assert.equal(res.error, undefined, `${m.word}: ${res.error}`);
      assert.equal(res.score, m.score, `очки ${m.word}`);
      for (const w of res.words) assert.ok(dictionary.has(w.text), w.text);
      if (res.words.length > 1) withCross++;
      checked++;
    }
    assert.equal(words.move(s, seat, words.bot(s, seat)), undefined);
  }
  }
  assert.ok(checked > 50, `проверено ходов: ${checked}`);
  assert.ok(withCross > 0, 'были ходы с перпендикулярными словами');
});

test('бот: все уровни ходят по правилам до конца партии', () => {
  for (const level of words.levels) {
    const s = words.init(0, { level });
    for (let n = 0; n < 200 && s.winner == null; n++) {
      const m = words.bot(s, s.turn);
      assert.ok(m, `${level}: бот не ответил`);
      assert.equal(words.move(s, s.turn, m), undefined, `${level}: ${JSON.stringify(m)}`);
    }
    assert.notEqual(s.winner, null, `${level}: партия закончилась`);
  }
});

test('бот: без ходов меняет фишки, а без мешка пасует', () => {
  const s = fresh(['Ъ', 'Ъ', 'Ъ', 'Ъ', 'Ъ', 'Ъ', 'Ъ']);
  s.turn = 0;
  s.board[7][7] = 'О';
  assert.equal(words.bot(s, 0).type, 'exchange');
  s.bag = [];
  assert.equal(words.bot(s, 0).type, 'pass');
});

test('лёгкий бот выбирает частые слова', () => {
  const isFrequent = (w) => { const r = dictionary.rank(w); return r > 0 && r <= 4000; };
  let frequent = 0, total = 0;
  for (let k = 0; k < 40 && total < 12; k++) {
    const s = words.init(0, { level: 'easy' });
    // считаем только раздачи, где частое слово вообще можно составить
    if (!words._engine().generate(s.board, s.racks[0]).some((m) => isFrequent(m.word))) continue;
    const m = words.bot(s, 0);
    assert.equal(m.type, 'place');
    const text = m.tiles.slice().sort((a, b) => a.c - b.c).map((t) => s.racks[0][t.i]).join('');
    total++;
    if (isFrequent(text)) frequent++;
  }
  assert.ok(total > 0);
  assert.equal(frequent, total, `частых ${frequent} из ${total}`);
});
