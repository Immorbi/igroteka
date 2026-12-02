'use strict';
// Движок «Словодела»: поиск всех допустимых ходов по префиксному дереву (Trie)
// алгоритмом «якорей» (Appel & Jacobson), с проверкой перпендикулярных слов и подсчётом очков.
//
// Поле — массив 15×15: заглавная буква — обычная фишка, строчная — универсальная фишка (стоит 0 очков),
// null — пусто. В руке универсальная фишка обозначается «*».

const BLANK = '*';
const isBlankCell = (ch) => ch !== ch.toUpperCase();
const up = (ch) => ch.toUpperCase();

function buildTrie(words) {
  const root = { k: Object.create(null), end: false };
  for (const w of words) {
    let n = root;
    for (const ch of w) n = n.k[ch] || (n.k[ch] = { k: Object.create(null), end: false });
    n.end = true;
  }
  return root;
}

/**
 * words  — итерируемый набор слов ЗАГЛАВНЫМИ буквами
 * values — { буква: очки }
 * bonus  — 15×15: 'W3' | 'W2' | 'L3' | 'L2' | null
 */
function createEngine({ words, values, bonus, size = 15, center = 7, rackSize = 7, allTilesBonus = 15 }) {
  const dict = new Set(words);
  const trie = buildTrie(dict);
  const letters = Object.keys(values);
  const cellValue = (ch) => (isBlankCell(ch) ? 0 : values[ch]);

  /** Все ходы для руки rack (массив букв, «*» — универсальная) на поле board. */
  function generate(board, rack) {
    const empty = board.every((row) => row.every((v) => !v));
    const have = Object.create(null);
    let blanks = 0;
    for (const l of rack) { if (l === BLANK) blanks++; else have[l] = (have[l] || 0) + 1; }
    const moves = [];

    for (const dir of ['h', 'v']) {
      // V(line, pos): в направлении 'h' линии — строки, в 'v' — столбцы
      const V = dir === 'h' ? (L, p) => board[L][p] : (L, p) => board[p][L];
      const real = dir === 'h' ? (L, p) => [L, p] : (L, p) => [p, L];
      const filled = (L, p) => L >= 0 && L < size && p >= 0 && p < size && !!V(L, p);

      // перекрёстные проверки: какие буквы можно поставить в пустую клетку, чтобы перпендикулярное слово было в словаре
      const cross = []; // cross[L][p] = null (нет соседей) | { ok: Set, sum: очки соседних букв }
      for (let L = 0; L < size; L++) {
        cross.push([]);
        for (let p = 0; p < size; p++) {
          if (V(L, p) || (!filled(L - 1, p) && !filled(L + 1, p))) { cross[L].push(null); continue; }
          let a = L - 1, pre = '', suf = '', sum = 0;
          while (filled(a, p)) a--;
          for (let k = a + 1; k < L; k++) { pre += up(V(k, p)); sum += cellValue(V(k, p)); }
          for (let k = L + 1; filled(k, p); k++) { suf += up(V(k, p)); sum += cellValue(V(k, p)); }
          const ok = new Set();
          for (const x of letters) if (dict.has(pre + x + suf)) ok.add(x);
          cross[L].push({ ok, sum });
        }
      }

      const isAnchor = (L, p) => !V(L, p) && (empty
        ? (dir === 'h' ? L === center && p === center : false)
        : filled(L - 1, p) || filled(L + 1, p) || filled(L, p - 1) || filled(L, p + 1));

      for (let L = 0; L < size; L++) {
        const stack = []; // { p, l, blank, isNew }

        const record = () => {
          const tiles = stack.filter((s) => s.isNew);
          if (stack.length < 2 || !tiles.length) return;
          let main = 0, mult = 1, crossScore = 0;
          for (const s of stack) {
            if (!s.isNew) { main += cellValue(V(L, s.p)); continue; }
            const [r, c] = real(L, s.p);
            const b = bonus[r][c];
            const v = s.blank ? 0 : values[s.l];
            const lm = b === 'L2' ? 2 : b === 'L3' ? 3 : 1;
            const wm = b === 'W2' ? 2 : b === 'W3' ? 3 : 1;
            main += v * lm; mult *= wm;
            const x = cross[L][s.p];
            if (x) crossScore += (x.sum + v * lm) * wm;
          }
          const bonusAll = tiles.length === rackSize ? allTilesBonus : 0;
          moves.push({
            dir,
            word: stack.map((s) => s.l).join(''),
            tiles: tiles.map((s) => { const [r, c] = real(L, s.p); return { r, c, l: s.l, blank: s.blank }; }),
            score: main * mult + crossScore + bonusAll,
          });
        };

        const extendRight = (node, p, anchor) => {
          if (p >= size || !V(L, p)) {
            if (node.end && p > anchor) record();
          }
          if (p >= size) return;
          const onBoard = V(L, p);
          if (onBoard) {
            const ch = up(onBoard), next = node.k[ch];
            if (next) { stack.push({ p, l: ch, blank: false, isNew: false }); extendRight(next, p + 1, anchor); stack.pop(); }
            return;
          }
          const x = cross[L][p];
          for (const ch in node.k) {
            if (x && !x.ok.has(ch)) continue;
            if (have[ch] > 0) {
              have[ch]--; stack.push({ p, l: ch, blank: false, isNew: true });
              extendRight(node.k[ch], p + 1, anchor);
              stack.pop(); have[ch]++;
            }
            if (blanks > 0) {
              blanks--; stack.push({ p, l: ch, blank: true, isNew: true });
              extendRight(node.k[ch], p + 1, anchor);
              stack.pop(); blanks++;
            }
          }
        };

        // левая часть слова выкладывается на пустые клетки левее якоря, где нет соседей
        const leftPart = (left, node, limit, anchor) => {
          stack.length = 0;
          left.forEach((s, i) => stack.push({ p: anchor - left.length + i, l: s.l, blank: s.blank, isNew: true }));
          extendRight(node, anchor, anchor);
          if (limit <= 0) return;
          for (const ch in node.k) {
            if (have[ch] > 0) {
              have[ch]--; left.push({ l: ch, blank: false });
              leftPart(left, node.k[ch], limit - 1, anchor);
              left.pop(); have[ch]++;
            }
            if (blanks > 0) {
              blanks--; left.push({ l: ch, blank: true });
              leftPart(left, node.k[ch], limit - 1, anchor);
              left.pop(); blanks++;
            }
          }
        };

        for (let p = 0; p < size; p++) {
          if (!isAnchor(L, p)) continue;
          if (p > 0 && V(L, p - 1)) {
            // слева уже есть буквы — слово обязано их продолжить
            let a = p - 1;
            while (a > 0 && V(L, a - 1)) a--;
            let node = trie;
            stack.length = 0;
            for (let k = a; k < p && node; k++) {
              const ch = up(V(L, k));
              node = node.k[ch];
              stack.push({ p: k, l: ch, blank: false, isNew: false });
            }
            if (node) extendRight(node, p, p);
          } else {
            let limit = 0;
            for (let k = p - 1; k >= 0 && !V(L, k) && !isAnchor(L, k); k--) limit++;
            leftPart([], trie, Math.min(limit, rackSize - 1), p);
          }
        }
      }
    }
    return moves;
  }

  /** Привязывает фишки хода к индексам в руке: [{ i, r, c, l }] (для универсальной — l выбранная буква). */
  function toRackTiles(move, rack) {
    const used = new Set();
    return move.tiles.map((t) => {
      const want = t.blank ? BLANK : t.l;
      const i = rack.findIndex((x, k) => x === want && !used.has(k));
      used.add(i);
      return t.blank ? { i, r: t.r, c: t.c, l: t.l } : { i, r: t.r, c: t.c };
    });
  }

  return { generate, toRackTiles, has: (w) => dict.has(up(w)), trie, dict };
}

module.exports = { createEngine, BLANK, isBlankCell };
