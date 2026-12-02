'use strict';
const test = require('node:test');
const assert = require('node:assert');
const ttt = require('../games/tictactoe');
const c4 = require('../games/connect4');
const bs = require('../games/battleship');
const words = require('../games/words');
const { server } = require('../server');

test('крестики-нолики: победа и запрет чужого хода', () => {
  const s = ttt.init(0);
  assert.equal(ttt.move(s, 1, { cell: 0 }), 'Сейчас не ваш ход');
  for (const [seat, cell] of [[0, 0], [1, 3], [0, 1], [1, 4], [0, 2]]) assert.equal(ttt.move(s, seat, { cell }), undefined);
  assert.equal(s.winner, 0);
  assert.deepEqual(s.line, [0, 1, 2]);
});

test('четыре в ряд: вертикаль', () => {
  const s = c4.init(0);
  for (let k = 0; k < 3; k++) { c4.move(s, 0, { col: 0 }); c4.move(s, 1, { col: 1 }); }
  c4.move(s, 0, { col: 0 });
  assert.equal(s.winner, 0);
});

test('морской бой: флот без касаний, потопление всего флота', () => {
  const s = bs.init(0);
  for (const b of s.boards) {
    assert.equal(b.ships.reduce((a, sh) => a + sh.cells.length, 0), 20);
    const cells = b.ships.flatMap((sh, i) => sh.cells.map(([r, c]) => ({ r, c, i })));
    for (const a of cells) for (const b2 of cells) {
      if (a.i !== b2.i) assert.ok(Math.max(Math.abs(a.r - b2.r), Math.abs(a.c - b2.c)) > 1, 'корабли касаются');
    }
  }
  assert.equal(bs.move(s, 0, { type: 'fire', r: 0, c: 0 }), 'Флот ещё не расставлен');
  bs.move(s, 0, { type: 'ready' }); bs.move(s, 1, { type: 'ready' });
  assert.equal(s.phase, 'play');
  // враг не видит корабли
  assert.ok(!bs.view(s, 1).boards[0].grid.flat().includes('ship'));
  for (const sh of s.boards[1].ships) for (const [r, c] of sh.cells) {
    if (!s.boards[1].shots[r][c]) assert.equal(bs.move(s, 0, { type: 'fire', r, c }), undefined);
  }
  assert.equal(s.winner, 0);
});

test('Словодел: первое слово, проверка соперником, очки', () => {
  const s = words.init(0);
  s.racks[0] = ['К', 'О', 'Т', 'А', 'А', 'А', 'А'];
  // не через центр
  assert.match(words.move(s, 0, { type: 'place', tiles: [{ i: 0, r: 0, c: 0 }, { i: 1, r: 0, c: 1 }] }), /звезду/);
  assert.equal(words.move(s, 0, { type: 'place', tiles: [{ i: 0, r: 7, c: 6 }, { i: 1, r: 7, c: 7 }, { i: 2, r: 7, c: 8 }] }), undefined);
  assert.equal(s.pending.words[0].text, 'КОТ');
  assert.equal(s.pending.score, 2 + 1 + 2); // старт без бонуса
  assert.equal(words.move(s, 0, { type: 'accept' }), 'Своё слово проверяет соперник');
  assert.equal(words.move(s, 1, { type: 'accept' }), undefined);
  assert.equal(s.scores[0], 5);
  assert.equal(s.board[7][7], 'О');
  assert.equal(s.racks[0].length, 7);
  assert.equal(s.turn, 1);
  // второй ход должен примыкать и не иметь дыр
  s.racks[1] = ['С', 'Н', 'А', 'А', 'А', 'А', 'А'];
  assert.match(words.move(s, 1, { type: 'place', tiles: [{ i: 0, r: 0, c: 0 }, { i: 1, r: 0, c: 1 }] }), /примыкать/);
  // СОН вертикально через О
  assert.equal(words.move(s, 1, { type: 'place', tiles: [{ i: 0, r: 6, c: 7 }, { i: 1, r: 8, c: 7 }] }), undefined);
  assert.equal(s.pending.words.map((w) => w.text).join(), 'СОН');
  words.move(s, 0, { type: 'reject' });
  assert.equal(s.scores[1], 0);
  assert.equal(s.turn, 0);
  // соперник не видит чужие буквы
  assert.equal(words.view(s, 1).racks, null);
});

test('HTTP: комната, вход, ход, стикер', async () => {
  await new Promise((r) => server.listen(0, r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const post = (p, b) => fetch(base + p, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) }).then(async (r) => ({ status: r.status, ...(await r.json()) }));
  try {
    const a = await post('/api/rooms', { game: 'tictactoe', name: 'Аня' });
    const b = await post(`/api/rooms/${a.room}/join`, { name: 'Боря' });
    assert.equal((await post(`/api/rooms/${a.room}/join`, { name: 'Третий' })).status, 409);
    assert.equal((await post(`/api/rooms/${a.room}/move`, { token: a.token, move: { cell: 4 } })).ok, true);
    assert.equal((await post(`/api/rooms/${a.room}/move`, { token: a.token, move: { cell: 0 } })).status, 400);
    assert.equal((await post(`/api/rooms/${a.room}/sticker`, { token: b.token, sticker: 7 })).ok, true);
    assert.equal((await post(`/api/rooms/${a.room}/sticker`, { token: b.token, sticker: 99 })).status, 400);
    assert.equal((await post(`/api/rooms/${a.room}/move`, { token: 'чужой', move: { cell: 1 } })).status, 403);
    const html = await fetch(base + '/').then((r) => r.text());
    assert.match(html, /Игротека/);
    assert.equal((await fetch(base + '/../server.js')).status !== 200, true);
  } finally {
    server.close();
  }
});

test('боты доигрывают каждую игру до конца без ошибок', () => {
  for (const g of [ttt, c4, bs, words]) {
    for (let round = 0; round < 5; round++) {
      const s = g.init(round % 2);
      for (let step = 0; step < 2000 && s.winner == null; step++) {
        const seat = [0, 1].find((p) => g.bot(s, p));
        assert.notEqual(seat, undefined, `${g.title}: никому нечем ходить`);
        assert.equal(g.move(s, seat, g.bot(s, seat)), undefined, g.title);
      }
      assert.notEqual(s.winner, null, `${g.title}: партия не закончилась`);
    }
  }
});

test('крестики-нолики: бот забирает победу и блокирует', () => {
  const s = ttt.init(1);
  s.board = [1, 1, null, 0, 0, null, null, null, null];
  let wins = 0;
  for (let k = 0; k < 50; k++) if (ttt.bot(s, 1).cell === 2) wins++;
  assert.ok(wins >= 30); // в 80% ходов бот играет точно
  const c = c4.init(1);
  for (const col of [0, 1, 2]) { c.board[5][col] = 0; }
  assert.equal(c4.bot(c, 1).col, 3);
});

test('HTTP: комната с ботом — бот отвечает на ход', async () => {
  await new Promise((r) => server.listen(0, r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const post = (p, b) => fetch(base + p, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) }).then((r) => r.json());
  try {
    const a = await post('/api/rooms', { game: 'tictactoe', name: 'Аня', bot: true });
    assert.equal((await post(`/api/rooms/${a.room}/move`, { token: a.token, move: { cell: 4 } })).ok, true);
    await new Promise((r) => setTimeout(r, 1500));
    assert.equal((await post(`/api/rooms/${a.room}/move`, { token: a.token, move: { cell: 4 } })).error, 'Сюда нельзя');
    const ok = await post(`/api/rooms/${a.room}/move`, { token: a.token, move: { cell: [0, 1, 2, 3, 5, 6, 7, 8].find(() => true) } });
    assert.ok(ok.ok || ok.error === 'Сюда нельзя');
  } finally {
    server.close();
  }
});
