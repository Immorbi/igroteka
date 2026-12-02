'use strict';
const R = 6, C = 7;

const dropRow = (board, c) => {
  let r = R - 1;
  while (r >= 0 && board[r][c] !== null) r--;
  return r;
};

function lineAt(board, r, c, p) {
  for (const [dr, dc] of [[0, 1], [1, 0], [1, 1], [1, -1]]) {
    const line = [[r, c]];
    for (const k of [1, -1]) {
      let y = r + dr * k, x = c + dc * k;
      while (y >= 0 && y < R && x >= 0 && x < C && board[y][x] === p) {
        line.push([y, x]); y += dr * k; x += dc * k;
      }
    }
    if (line.length >= 4) return line;
  }
  return null;
}

// Выиграет ли игрок p, бросив фишку в колонку c.
function winsWith(board, c, p) {
  const r = dropRow(board, c);
  if (r < 0) return false;
  board[r][c] = p;
  const ok = !!lineAt(board, r, c, p);
  board[r][c] = null;
  return ok;
}

module.exports = {
  title: 'Четыре в ряд',
  players: 2,
  init(start = 0) {
    return { board: Array.from({ length: R }, () => Array(C).fill(null)), turn: start, winner: null, line: null, last: null };
  },
  move(s, seat, m) {
    if (s.winner != null) return 'Игра окончена';
    if (seat !== s.turn) return 'Сейчас не ваш ход';
    const c = m.col;
    if (!Number.isInteger(c) || c < 0 || c >= C) return 'Нет такой колонки';
    const r = dropRow(s.board, c);
    if (r < 0) return 'Колонка заполнена';
    s.board[r][c] = seat;
    s.last = [r, c];
    const line = lineAt(s.board, r, c, seat);
    if (line) { s.winner = seat; s.line = line; return; }
    if (s.board[0].every((v) => v !== null)) { s.winner = 'draw'; return; }
    s.turn = 1 - seat;
  },
  view(s) { return s; },
  // Бот: выигрывает, если может; блокирует; не подставляется; любит центр.
  bot(s, seat) {
    if (s.winner != null || s.turn !== seat) return null;
    const b = s.board.map((row) => [...row]);
    const opp = 1 - seat;
    const cols = [...Array(C).keys()].filter((c) => dropRow(b, c) >= 0);
    const win = cols.find((c) => winsWith(b, c, seat));
    if (win !== undefined) return { col: win };
    const block = cols.find((c) => winsWith(b, c, opp));
    if (block !== undefined) return { col: block };
    const rate = (c) => {
      const r = dropRow(b, c);
      b[r][c] = seat;
      const givesWin = cols.some((x) => winsWith(b, x, opp));
      // сколько соседей своего цвета
      let near = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const y = r + dy, x = c + dx;
        if ((dy || dx) && y >= 0 && y < R && x >= 0 && x < C && b[y][x] === seat) near++;
      }
      b[r][c] = null;
      return (givesWin ? -100 : 0) + (3 - Math.abs(c - 3)) * 2 + near + Math.random() * 2;
    };
    let best = cols[0], bestScore = -Infinity;
    for (const c of cols) { const v = rate(c); if (v > bestScore) { bestScore = v; best = c; } }
    return { col: best };
  },
};
