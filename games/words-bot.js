'use strict';
// Бот «Словодела» — четыре уровня сложности. Слова берутся только из общего словаря (games/dictionary.txt),
// ходы ищет движок (words-engine.js), бот лишь выбирает среди найденных.
//
//   easy   — лёгкий: в основном частые слова и не всегда самый дорогой ход;
//   medium — средний: слова, у которых есть частотность, случайный из лучших по очкам;
//   hard   — сложный: все ходы, очки + ценность оставшихся букв;
//   master — магистр: как сложный, плюс не открывает сопернику клетки ×3/×2, думает об эндшпиле
//            и прикидывает лучший ответ соперника для самых сильных ходов.

const LEVELS = ['easy', 'medium', 'hard', 'master'];
const VOWELS = new Set('АЕИОУЫЭЮЯ');

// Насколько хорошо оставить букву в руке (по опыту игр в слова на русском).
const KEEP = {
  А: 1.5, Е: 1.5, О: 1.5, И: 1.2, Н: 1.2, Т: 1, С: 1, Р: 1, Л: 0.8, К: 0.8, В: 0.6, М: 0.5, Д: 0.3, П: 0.3, У: 0,
  Я: -0.5, Г: -0.5, Б: -0.5, З: -1, Й: -1.5, Ь: -1.5, Ы: -2, Ч: -2, Х: -2, Ж: -2.5, Ш: -3, Ю: -3,
  Ц: -3.5, Щ: -4, Э: -4, Ф: -4, Ъ: -5, '*': 8,
};

function leaveValue(rest) {
  let v = 0, vow = 0, cons = 0;
  const seen = {};
  for (const l of rest) {
    v += KEEP[l] ?? 0;
    seen[l] = (seen[l] || 0) + 1;
    if (seen[l] > 1 && l !== '*') v -= 1.5;        // одинаковые буквы мешают
    if (VOWELS.has(l)) vow++; else if (l !== '*') cons++;
  }
  if (rest.length >= 2) v -= Math.abs(vow - cons) * 0.8; // гласные и согласные лучше держать поровну
  return v;
}

function restOfRack(rack, tiles) {
  const used = new Set(tiles.map((t) => t.i));
  return rack.filter((_, i) => !used.has(i));
}

// Сколько пустых премиальных клеток в строке/столбце новых фишек окажутся рядом — их сможет занять соперник.
function danger(move, board, bonus) {
  let d = 0;
  const seen = new Set();
  for (const t of move.tiles) {
    for (const [dr, dc] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) {
      for (let k = 1; k <= 3; k++) {
        const r = t.r + dr * k, c = t.c + dc * k;
        if (r < 0 || c < 0 || r >= 15 || c >= 15) break;
        if (board[r][c] || move.tiles.some((x) => x.r === r && x.c === c)) continue;
        const key = r * 15 + c;
        if (seen.has(key)) continue;
        seen.add(key);
        if (bonus[r][c] === 'W3') d += 3;
        else if (bonus[r][c] === 'W2') d += 1;
      }
    }
  }
  return d;
}

function pick(arr) { return arr[Math.floor(Math.random() * arr.length)]; }

/**
 * Выбор хода. ctx: { engine, rank, values, bonus, board, rack, bagCount, unseen, level }
 * Возвращает { type: 'place', move } | { type: 'exchange', idx } | { type: 'pass' }.
 */
function chooseMove(ctx) {
  const { engine, rank, values, bonus, board, rack, bagCount, level = 'medium' } = ctx;
  const all = engine.generate(board, rack);

  const fallback = () => {
    if (bagCount >= 1) {
      // меняем самые неудобные буквы (с отрицательной ценностью), а если таких нет — всю руку
      let idx = rack.map((l, i) => [KEEP[l] ?? 0, i]).filter(([v]) => v < 0).map(([, i]) => i);
      if (!idx.length) idx = rack.map((_, i) => i);
      idx = idx.slice(0, Math.min(idx.length, bagCount));
      return { type: 'exchange', idx };
    }
    return { type: 'pass' };
  };
  if (!all.length) return fallback();

  if (level === 'easy') {
    // частые слова (первые 4000 по частоте), а среди них — не обязательно самые дорогие
    let pool = all.filter((m) => { const r = rank(m.word); return r > 0 && r <= 4000; });
    if (!pool.length) pool = all;
    pool.sort((a, b) => a.score - b.score);
    const upto = Math.max(1, Math.ceil(pool.length * 0.6));
    return { type: 'place', move: pick(pool.slice(Math.floor(upto * 0.3), upto)) };
  }

  if (level === 'medium') {
    let pool = all.filter((m) => rank(m.word) > 0);
    if (pool.length < 5) pool = all;
    pool.sort((a, b) => b.score - a.score);
    return { type: 'place', move: pick(pool.slice(0, 8)) };
  }

  // сложный и магистр: очки + ценность остатка (+ позиция и ответ соперника у магистра)
  const endgame = bagCount === 0;
  const scored = all.map((m) => {
    const rest = restOfRack(rack, engine.toRackTiles(m, rack));
    let eq = m.score;
    if (endgame) eq += rest.length ? -2 * rest.reduce((a, l) => a + (values[l] || 0), 0) : 12;
    else eq += leaveValue(rest) * (bagCount < 7 ? 0.5 : 1);
    if (level === 'master') eq -= danger(m, board, bonus) * 0.8;
    return { m, eq };
  }).sort((a, b) => b.eq - a.eq);

  if (level === 'master' && ctx.unseen && ctx.unseen.length) {
    // для нескольких лучших ходов прикидываем ответ соперника на случайной руке из невидимых фишек
    const top = scored.slice(0, 6);
    for (const s of top) {
      const b2 = board.map((row) => row.slice());
      for (const t of s.m.tiles) b2[t.r][t.c] = t.blank ? t.l.toLowerCase() : t.l;
      const pool = ctx.unseen.slice();
      const opp = [];
      for (let k = 0; k < 7 && pool.length; k++) opp.push(pool.splice(Math.floor(Math.random() * pool.length), 1)[0]);
      let best = 0;
      for (const om of engine.generate(b2, opp)) if (om.score > best) best = om.score;
      s.eq -= best * 0.6;
    }
    top.sort((a, b) => b.eq - a.eq);
    scored.splice(0, top.length, ...top);
  }

  const best = scored[0];
  // слабый лучший ход при плохой руке — выгоднее поменять буквы
  if (!endgame && bagCount >= 7 && best.m.score < 6 && leaveValue(rack) < -6) return fallback();
  return { type: 'place', move: best.m };
}

module.exports = { chooseMove, leaveValue, LEVELS };
