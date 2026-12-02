'use strict';
const LINES = [[0, 1, 2], [3, 4, 5], [6, 7, 8], [0, 3, 6], [1, 4, 7], [2, 5, 8], [0, 4, 8], [2, 4, 6]];

module.exports = {
  title: 'Крестики-нолики',
  players: 2,
  init(start = 0) {
    return { board: Array(9).fill(null), turn: start, winner: null, line: null };
  },
  move(s, seat, m) {
    if (s.winner != null) return 'Игра окончена';
    if (seat !== s.turn) return 'Сейчас не ваш ход';
    const i = m.cell;
    if (!Number.isInteger(i) || i < 0 || i > 8 || s.board[i] !== null) return 'Сюда нельзя';
    s.board[i] = seat;
    for (const l of LINES) {
      if (l.every((k) => s.board[k] === seat)) { s.winner = seat; s.line = l; return; }
    }
    if (s.board.every((c) => c !== null)) { s.winner = 'draw'; return; }
    s.turn = 1 - seat;
  },
  view(s) { return s; },
  // Почти идеальный бот: в 20% ходов ходит случайно, чтобы его можно было обыграть.
  bot(s, seat) {
    if (s.winner != null || s.turn !== seat) return null;
    const free = s.board.map((v, i) => (v === null ? i : -1)).filter((i) => i >= 0);
    if (Math.random() < 0.2) return { cell: free[Math.floor(Math.random() * free.length)] };
    const won = (b, p) => LINES.some((l) => l.every((k) => b[k] === p));
    const score = (b, p) => {
      if (won(b, seat)) return 1;
      if (won(b, 1 - seat)) return -1;
      const empty = b.map((v, i) => (v === null ? i : -1)).filter((i) => i >= 0);
      if (!empty.length) return 0;
      const results = empty.map((i) => { b[i] = p; const r = score(b, 1 - p); b[i] = null; return r; });
      return p === seat ? Math.max(...results) : Math.min(...results);
    };
    const b = [...s.board];
    let best = -2, moves = [];
    for (const i of free) {
      b[i] = seat;
      const r = score(b, 1 - seat);
      b[i] = null;
      if (r > best) { best = r; moves = [i]; } else if (r === best) moves.push(i);
    }
    return { cell: moves[Math.floor(Math.random() * moves.length)] };
  },
};
