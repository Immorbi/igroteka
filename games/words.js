'use strict';
// «Словодел» — составляйте слова на поле 15×15. Каждое слово (и основное, и перпендикулярные)
// проверяется по общему словарю games/dictionary.txt — одному для игрока и бота.
const { createEngine, BLANK } = require('./words-engine');
const { chooseMove, LEVELS } = require('./words-bot');
const dictionary = require('./dictionary');

const SIZE = 15, CENTER = 7, RACK = 7, ALL_TILES_BONUS = 15, MAX_IDLE = 4;
const BLANKS = 0; // универсальных фишек в мешке (движок и правила их поддерживают; в наборе картинок фишек их нет)

// буква: [сколько в мешке, очки]
const LETTERS = {
  А: [8, 1], Б: [2, 3], В: [4, 2], Г: [2, 3], Д: [4, 2], Е: [8, 1], Ж: [1, 5], З: [2, 5],
  И: [5, 1], Й: [1, 2], К: [4, 2], Л: [4, 2], М: [3, 2], Н: [5, 1], О: [10, 1], П: [4, 2],
  Р: [5, 2], С: [5, 2], Т: [5, 2], У: [4, 3], Ф: [1, 10], Х: [1, 5], Ц: [1, 10], Ч: [1, 5],
  Ш: [1, 10], Щ: [1, 10], Ъ: [1, 10], Ы: [2, 5], Ь: [2, 5], Э: [1, 10], Ю: [1, 10], Я: [2, 3],
};
const VALUES = Object.fromEntries(Object.entries(LETTERS).map(([l, [, v]]) => [l, v]));
const TILE_VALUE = (l) => (l === BLANK ? 0 : VALUES[l]);

// Раскладка поля по картинке: T — ×3 слово, D — ×2 слово, l — ×2 буква, L — ×3 буква, * — старт.
const LAYOUT = [
  'T..D...T...D..T',
  '.l...l...l...l.',
  '..L...L.L...L..',
  'D..D...l...D..D',
  '....D.....D....',
  '.l...l...l...l.',
  '..L...D.D...L..',
  'T..l...*...l..T',
  '..L...D.D...L..',
  '.l...l...l...l.',
  '....D.....D....',
  'D..D...l...D..D',
  '..L...L.L...L..',
  '.l...l...l...l.',
  'T..D...T...D..T',
];
const CODES = { T: 'W3', D: 'W2', l: 'L2', L: 'L3' };
const BONUS = LAYOUT.map((row) => [...row].map((ch) => CODES[ch] || null));

function shuffle(a) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
const makeBag = () => shuffle(Object.entries(LETTERS).flatMap(([l, [n]]) => Array(n).fill(l)).concat(Array(BLANKS).fill(BLANK)));
const draw = (bag, n) => bag.splice(0, Math.min(n, bag.length));
const rackValue = (rack) => rack.reduce((sum, l) => sum + TILE_VALUE(l), 0);
const inside = (r, c) => r >= 0 && r < SIZE && c >= 0 && c < SIZE;
// на поле строчная буква — универсальная фишка (0 очков)
const cellValue = (ch) => (ch !== ch.toUpperCase() ? 0 : VALUES[ch]);

let engine = null;
const getEngine = () => engine || (engine = createEngine({ words: dictionary.RANK.keys(), values: VALUES, bonus: BONUS }));

function finish(s, outSeat) {
  const left = s.racks.map(rackValue);
  s.racks.forEach((_, i) => { s.scores[i] -= left[i]; });
  if (outSeat != null) s.scores[outSeat] += left.reduce((a, b) => a + b, 0);
  s.winner = s.scores[0] === s.scores[1] ? 'draw' : s.scores[0] > s.scores[1] ? 0 : 1;
  s.pending = null;
}

function idle(s, seat, text) {
  s.idle++;
  s.log.push(text);
  s.turn = 1 - seat;
  s.moveNo++;
  if (s.idle >= MAX_IDLE) {
    s.log.push('Четыре хода подряд без слов, игра окончена');
    finish(s, null);
  }
}

// Проверяет выкладку и возвращает { error } или { tiles, words, score }.
function evaluate(s, seat, raw) {
  if (!Array.isArray(raw) || raw.length < 1 || raw.length > RACK) return { error: 'Выложите от 1 до 7 фишек' };
  const rack = s.racks[seat];
  const usedIdx = new Set(), usedCell = new Set();
  const tiles = [];
  for (const t of raw) {
    const { i, r, c } = t || {};
    if (!Number.isInteger(i) || i < 0 || i >= rack.length || usedIdx.has(i)) return { error: 'Неверная фишка' };
    if (!Number.isInteger(r) || !Number.isInteger(c) || !inside(r, c)) return { error: 'Фишка вне поля' };
    if (s.board[r][c] || usedCell.has(r * SIZE + c)) return { error: 'Клетка уже занята' };
    usedIdx.add(i); usedCell.add(r * SIZE + c);
    if (rack[i] === BLANK) {
      // универсальная фишка: буква задаётся ходом, на поле хранится строчной
      const l = String(t.l || '').toUpperCase();
      if (!Object.hasOwn(VALUES, l)) return { error: 'Выберите букву для универсальной фишки' };
      tiles.push({ i, r, c, l: l.toLowerCase() });
    } else tiles.push({ i, r, c, l: rack[i] });
  }
  const sameRow = tiles.every((t) => t.r === tiles[0].r);
  const sameCol = tiles.every((t) => t.c === tiles[0].c);
  if (!sameRow && !sameCol) return { error: 'Фишки должны стоять в одну линию' };

  const at = (r, c) => s.board[r][c] || tiles.find((t) => t.r === r && t.c === c)?.l || null;
  const isNew = (r, c) => tiles.some((t) => t.r === r && t.c === c);

  // Без пропусков между фишками.
  if (tiles.length > 1) {
    const [dr, dc] = sameRow ? [0, 1] : [1, 0];
    const key = (t) => (sameRow ? t.c : t.r);
    const sorted = [...tiles].sort((a, b) => key(a) - key(b));
    for (let k = key(sorted[0]); k <= key(sorted.at(-1)); k++) {
      const r = sameRow ? tiles[0].r : k, c = sameRow ? k : tiles[0].c;
      if (!at(r, c)) return { error: 'Между фишками не должно быть пустых клеток' };
    }
    void dr; void dc;
  }

  const boardEmpty = s.board.every((row) => row.every((v) => !v));
  if (boardEmpty) {
    if (!isNew(CENTER, CENTER)) return { error: 'Первое слово должно проходить через центральную звезду' };
    if (tiles.length < 2) return { error: 'Первое слово: минимум из двух букв' };
  } else {
    const touches = tiles.some(({ r, c }) => [[1, 0], [-1, 0], [0, 1], [0, -1]]
      .some(([dy, dx]) => inside(r + dy, c + dx) && s.board[r + dy][c + dx]));
    if (!touches) return { error: 'Новое слово должно примыкать к буквам на поле' };
  }

  // Все слова длиной ≥2, в которые входят новые фишки.
  const words = [];
  const seen = new Set();
  for (const [dr, dc] of [[0, 1], [1, 0]]) {
    for (const t of tiles) {
      let r = t.r, c = t.c;
      while (inside(r - dr, c - dc) && at(r - dr, c - dc)) { r -= dr; c -= dc; }
      const id = `${r},${c},${dr}`;
      if (seen.has(id)) continue;
      seen.add(id);
      let text = '', sum = 0, mult = 1;
      const cells = [];
      while (inside(r, c) && at(r, c)) {
        const l = at(r, c);
        let v = cellValue(l);
        if (isNew(r, c)) {
          const b = BONUS[r][c];
          if (b === 'L2') v *= 2;
          if (b === 'L3') v *= 3;
          if (b === 'W2') mult *= 2;
          if (b === 'W3') mult *= 3;
        }
        text += l.toUpperCase(); sum += v; cells.push([r, c]);
        r += dr; c += dc;
      }
      if (text.length >= 2) words.push({ text, score: sum * mult, cells });
    }
  }
  if (!words.length) return { error: 'Нужно составить слово хотя бы из двух букв' };
  const unknown = words.filter((w) => !dictionary.has(w.text)).map((w) => w.text);
  if (unknown.length) return { error: `Нет в словаре: ${unknown.join(', ')}` };
  const bonus = tiles.length === RACK ? ALL_TILES_BONUS : 0;
  const score = words.reduce((a, w) => a + w.score, 0) + bonus;
  return { tiles, words, score, bonus };
}

function place(s, seat, p) {
  for (const t of p.tiles) s.board[t.r][t.c] = t.l;
  const used = new Set(p.tiles.map((t) => t.i));
  s.racks[seat] = s.racks[seat].filter((_, i) => !used.has(i)).concat(draw(s.bag, used.size));
  s.scores[seat] += p.score;
  s.log.push(`${p.words.map((w) => w.text).join(', ')}: +${p.score}${p.bonus ? ' (все 7 фишек!)' : ''}`);
  s.last = p.tiles.map((t) => [t.r, t.c]);
  s.idle = 0;
  s.turn = 1 - seat;
  s.moveNo++;
  if (!s.bag.length && !s.racks[seat].length) {
    s.log.push('Фишки закончились, игра окончена');
    finish(s, seat);
  }
}

function exchange(s, seat, idxRaw) {
  const idx = Array.isArray(idxRaw) ? [...new Set(idxRaw)] : [];
  const rack = s.racks[seat];
  if (!idx.length || idx.some((i) => !Number.isInteger(i) || i < 0 || i >= rack.length)) return 'Выберите фишки для обмена';
  if (s.bag.length < idx.length) return 'В мешке не хватает фишек для обмена';
  const out = idx.map((i) => rack[i]);
  const keep = rack.filter((_, i) => !idx.includes(i));
  s.racks[seat] = keep.concat(draw(s.bag, out.length));
  s.bag.push(...out);
  shuffle(s.bag);
  return idle(s, seat, `Обмен ${out.length} фиш.`);
}

module.exports = {
  title: 'Словодел',
  players: 2,
  levels: LEVELS,
  init(start = 0, opts = {}) {
    const bag = makeBag();
    return {
      board: Array.from({ length: SIZE }, () => Array(SIZE).fill(null)),
      racks: [draw(bag, RACK), draw(bag, RACK)],
      bag, scores: [0, 0], turn: start, winner: null,
      pending: null, idle: 0, moveNo: 0, log: [], last: [],
      level: LEVELS.includes(opts.level) ? opts.level : 'medium',
    };
  },
  move(s, seat, m) {
    if (s.winner != null) return 'Игра окончена';
    if (seat !== s.turn) return 'Сейчас не ваш ход';
    if (m.type === 'pass') return idle(s, seat, 'Пас');
    if (m.type === 'exchange') return exchange(s, seat, m.tiles);
    if (m.type === 'place') {
      const res = evaluate(s, seat, m.tiles);
      if (res.error) return res.error;
      return place(s, seat, res);
    }
    return 'Неизвестный ход';
  },
  view(s, seat) {
    const over = s.winner != null;
    return {
      board: s.board, bonus: BONUS, values: { ...VALUES, [BLANK]: 0 }, center: CENTER,
      rack: seat >= 0 ? s.racks[seat] : null,
      racks: over ? s.racks : null,
      rackCounts: s.racks.map((r) => r.length),
      bag: s.bag.length, scores: s.scores, turn: s.turn, winner: s.winner,
      pending: null, idle: s.idle, moveNo: s.moveNo, log: s.log.slice(-6), last: s.last, level: s.level,
    };
  },
  // Бот: ищет все допустимые ходы движком и выбирает по своему уровню.
  bot(s, seat) {
    if (s.winner != null || s.turn !== seat) return null;
    const rack = s.racks[seat];
    // невидимые боту фишки: всё, кроме поля и его руки (руку соперника он не подсматривает)
    const unseen = makeFullSet();
    const take = (l) => { const k = unseen.indexOf(l); if (k >= 0) unseen.splice(k, 1); };
    for (const row of s.board) for (const v of row) if (v) take(v === v.toUpperCase() ? v : BLANK);
    rack.forEach(take);
    const choice = chooseMove({
      engine: getEngine(), rank: dictionary.rank, values: VALUES, bonus: BONUS,
      board: s.board, rack, bagCount: s.bag.length, unseen, level: s.level,
    });
    if (choice.type === 'place') return { type: 'place', tiles: getEngine().toRackTiles(choice.move, rack) };
    if (choice.type === 'exchange') return { type: 'exchange', tiles: choice.idx };
    return { type: 'pass' };
  },
  _evaluate: evaluate,
  _engine: getEngine,
  _BONUS: BONUS,
  _VALUES: VALUES,
};

function makeFullSet() {
  return Object.entries(LETTERS).flatMap(([l, [n]]) => Array(n).fill(l)).concat(Array(BLANKS).fill(BLANK));
}
