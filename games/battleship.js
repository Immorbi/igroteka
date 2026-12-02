'use strict';
const N = 10;
const FLEET = [4, 3, 3, 2, 2, 2, 1, 1, 1, 1];
const rand = (n) => Math.floor(Math.random() * n);
const inside = (r, c) => r >= 0 && r < N && c >= 0 && c < N;

function randomFleet() {
  for (;;) {
    const occ = Array.from({ length: N }, () => Array(N).fill(false));
    const near = (r, c) => {
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        if (inside(r + dy, c + dx) && occ[r + dy][c + dx]) return true;
      }
      return false;
    };
    const ships = [];
    let ok = true;
    for (const len of FLEET) {
      let placed = false;
      for (let t = 0; t < 300 && !placed; t++) {
        const hor = Math.random() < 0.5;
        const r = rand(hor ? N : N - len + 1), c = rand(hor ? N - len + 1 : N);
        const cells = Array.from({ length: len }, (_, k) => (hor ? [r, c + k] : [r + k, c]));
        if (cells.every(([y, x]) => !near(y, x))) {
          for (const [y, x] of cells) occ[y][x] = true;
          ships.push({ cells, hits: 0 });
          placed = true;
        }
      }
      if (!placed) { ok = false; break; }
    }
    if (ok) return ships;
  }
}

const newBoard = () => ({ ships: randomFleet(), shots: Array.from({ length: N }, () => Array(N).fill(null)) });
const isSunk = (sh) => sh.hits === sh.cells.length;
const shipAt = (b, r, c) => b.ships.find((sh) => sh.cells.some(([y, x]) => y === r && x === c));

function publicGrid(b) {
  return b.shots.map((row, r) => row.map((v, c) => (v === 'hit' && isSunk(shipAt(b, r, c)) ? 'sunk' : v)));
}
function ownGrid(b) {
  const g = publicGrid(b);
  for (const sh of b.ships) for (const [r, c] of sh.cells) if (!g[r][c]) g[r][c] = 'ship';
  return g;
}

module.exports = {
  title: 'Морской бой',
  players: 2,
  init(start = 0) {
    return { phase: 'setup', boards: [newBoard(), newBoard()], ready: [false, false], turn: start, winner: null, last: null };
  },
  move(s, seat, m) {
    if (s.winner != null) return 'Игра окончена';
    if (m.type === 'shuffle' || m.type === 'ready') {
      if (s.phase !== 'setup') return 'Бой уже идёт';
      if (s.ready[seat]) return 'Вы уже готовы';
      if (m.type === 'shuffle') { s.boards[seat] = newBoard(); return; }
      s.ready[seat] = true;
      if (s.ready.every(Boolean)) s.phase = 'play';
      return;
    }
    if (m.type !== 'fire') return 'Неизвестный ход';
    if (s.phase !== 'play') return 'Флот ещё не расставлен';
    if (seat !== s.turn) return 'Сейчас не ваш ход';
    const { r, c } = m;
    if (!Number.isInteger(r) || !Number.isInteger(c) || !inside(r, c)) return 'Мимо поля';
    const target = 1 - seat;
    const b = s.boards[target];
    if (b.shots[r][c]) return 'Сюда уже стреляли';
    s.last = { board: target, r, c };
    const ship = shipAt(b, r, c);
    if (!ship) { b.shots[r][c] = 'miss'; s.turn = target; return; }
    b.shots[r][c] = 'hit';
    ship.hits++;
    if (isSunk(ship)) {
      for (const [y, x] of ship.cells) {
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
          if (inside(y + dy, x + dx) && !b.shots[y + dy][x + dx]) b.shots[y + dy][x + dx] = 'miss';
        }
      }
      if (b.ships.every(isSunk)) s.winner = seat;
    }
    // Попал — стреляешь ещё раз.
  },
  // Бот видит только то же, что и игрок: попадания, промахи и потопленные корабли.
  bot(s, seat) {
    if (s.winner != null) return null;
    if (s.phase === 'setup') return s.ready[seat] ? null : { type: 'ready' };
    if (s.turn !== seat) return null;
    const g = publicGrid(s.boards[1 - seat]);
    const open = (r, c) => inside(r, c) && !g[r][c];
    const pick = (list) => list[Math.floor(Math.random() * list.length)];
    const hits = [];
    g.forEach((row, r) => row.forEach((v, c) => { if (v === 'hit') hits.push([r, c]); }));
    if (hits.length) {
      let cand = [];
      const sameRow = hits.length > 1 && hits.every(([r]) => r === hits[0][0]);
      const sameCol = hits.length > 1 && hits.every(([, c]) => c === hits[0][1]);
      if (sameRow) {
        const cs = hits.map(([, c]) => c), r = hits[0][0];
        cand = [[r, Math.min(...cs) - 1], [r, Math.max(...cs) + 1]];
      } else if (sameCol) {
        const rs = hits.map(([r]) => r), c = hits[0][1];
        cand = [[Math.min(...rs) - 1, c], [Math.max(...rs) + 1, c]];
      }
      cand = cand.filter(([r, c]) => open(r, c));
      if (!cand.length) {
        for (const [r, c] of hits) for (const [dy, dx] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          if (open(r + dy, c + dx)) cand.push([r + dy, c + dx]);
        }
      }
      if (cand.length) { const [r, c] = pick(cand); return { type: 'fire', r, c }; }
    }
    const free = [];
    g.forEach((row, r) => row.forEach((v, c) => { if (!v) free.push([r, c]); }));
    const parity = free.filter(([r, c]) => (r + c) % 2 === 0);
    const [r, c] = pick(parity.length ? parity : free);
    return { type: 'fire', r, c };
  },
  view(s, seat) {
    const reveal = s.winner != null;
    return {
      phase: s.phase, ready: s.ready, turn: s.turn, winner: s.winner, last: s.last,
      boards: s.boards.map((b, i) => ({
        grid: i === seat || reveal ? ownGrid(b) : publicGrid(b),
        left: b.ships.filter((sh) => !isSunk(sh)).length,
      })),
    };
  },
};
