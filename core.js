'use strict';
// Логика комнат: создание, вход, ходы, реванш, стикеры, ход бота.
// Один и тот же файл работает и на сервере (server.js), и прямо в браузере (версия для GitHub Pages).
// Сюда не попадает ничего про сеть: запрос приходит как (метод, путь, тело), ответ — как { status, data }.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.IgrotekaCore = factory();
})(typeof self !== 'undefined' ? self : this, () => {
  const STICKERS = 25; // сетка 5×5 в public/stickers.png

  /**
   * games      — { id: модуль игры }
   * makeToken  — () => случайная строка для игрока
   * onChange   — вызывается после любого изменения (чтобы сохранить комнаты)
   */
  function createHub({ games, makeToken, onChange = () => {} }) {
    const rooms = new Map();

    function newCode() {
      const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
      let s;
      do s = Array.from({ length: 5 }, () => abc[Math.floor(Math.random() * abc.length)]).join('');
      while (rooms.has(s));
      return s;
    }

    const seatOf = (room, tok) => (tok ? room.players.findIndex((p) => p.token === tok) : -1);

    function snapshot(room, seat) {
      const g = games[room.game];
      const online = new Set([...room.clients].map((c) => c.seat));
      return {
        id: room.id,
        game: room.game,
        title: g.title,
        maxPlayers: g.players,
        seat,
        bot: room.bot,
        players: room.players.map((p, i) => ({ name: p.name, online: online.has(i) || !!p.bot })),
        rematch: room.rematch,
        score: room.score,
        chat: room.chat.slice(-8),
        state: room.state ? g.view(room.state, seat) : null,
      };
    }

    function broadcast(room) {
      room.touched = Date.now();
      onChange();
      for (const c of room.clients) c.send(snapshot(room, c.seat));
    }

    function pushSticker(room, seat, id) {
      room.chat.push({ n: ++room.seq, seat, id });
      if (room.chat.length > 20) room.chat.shift();
    }

    // После любого хода: счёт побед, реакция бота, рассылка, ход бота.
    function afterChange(room, wasOver) {
      const w = room.state.winner;
      if (w != null && w !== 'draw' && !room.scored) { room.score[w]++; room.scored = true; }
      if (room.bot != null && !wasOver && w != null) {
        // 20 — «коварно», 16 — «сдаюсь», 17 — «ну-ну»
        pushSticker(room, room.bot, w === room.bot ? 20 : w === 'draw' ? 17 : 16);
      }
      broadcast(room);
      scheduleBot(room);
    }

    function botHasWork(s, seat) {
      if (s.winner != null) return false;
      if (s.phase === 'setup') return !s.ready[seat];
      if (s.pending) return s.pending.seat !== seat;
      return s.turn === seat;
    }

    function scheduleBot(room) {
      if (room.bot == null || !room.state || room.botTimer || !botHasWork(room.state, room.bot)) return;
      room.botTimer = setTimeout(async () => {
        const g = games[room.game];
        const state = room.state;
        const moveNo = state.moveNo;
        // в браузере тяжёлый поиск идёт в Web Worker (botAsync), чтобы не подвисал интерфейс
        let m;
        try { m = g.botAsync ? await g.botAsync(state, room.bot) : g.bot(state, room.bot); }
        catch (e) { console.error('Бот не смог походить:', e); m = null; }
        room.botTimer = null;
        if (room.state !== state || state.moveNo !== moveNo) return scheduleBot(room); // пока думал, партия сменилась
        if (!m) return;
        const wasOver = state.winner != null;
        const err = g.move(state, room.bot, m);
        if (err) { console.error('Бот ошибся:', err, m); return; }
        afterChange(room, wasOver);
      }, 600 + Math.random() * 700);
    }

    function addPlayer(room, name) {
      const tok = makeToken();
      const clean = String(name || '').trim().slice(0, 20) || `Игрок ${room.players.length + 1}`;
      room.players.push({ name: clean, token: tok });
      room.score.push(0);
      return tok;
    }

    const ok = (data) => ({ status: 200, data });
    const fail = (status, error) => ({ status, data: { error } });

    /** Запрос к «серверу»: p — части пути после /api/, b — тело запроса. */
    function handle(method, p, b = {}) {
      if (method === 'GET' && p[0] === 'games' && p.length === 1) {
        return ok(Object.entries(games).map(([id, g]) => ({ id, title: g.title, players: g.players })));
      }

      if (method === 'POST' && p[0] === 'rooms' && p.length === 1) {
        if (!Object.prototype.hasOwnProperty.call(games, b.game)) return fail(400, 'Нет такой игры');
        const room = {
          id: newCode(), game: b.game, players: [], clients: new Set(), state: null,
          rematch: [], score: [], start: 0, scored: false, touched: Date.now(),
          chat: [], seq: 0, lastSticker: [], bot: null, botTimer: null,
          level: typeof b.level === 'string' ? b.level : null, // уровень бота (для «Словодела»)
        };
        rooms.set(room.id, room);
        const token = addPlayer(room, b.name);
        if (b.bot) {
          room.players.push({ name: 'Бот', token: null, bot: true });
          room.score.push(0);
          room.bot = 1;
          room.state = games[b.game].init(room.start, { level: room.level });
          scheduleBot(room);
        }
        onChange();
        return ok({ room: room.id, token });
      }

      if (p[0] !== 'rooms' || !p[1]) return fail(404, 'Не найдено');
      const room = rooms.get(String(p[1]).toUpperCase());
      if (!room) return fail(404, 'Комната не найдена');
      const g = games[room.game];
      const action = p[2];

      if (method === 'GET' && !action) {
        return ok({ id: room.id, game: room.game, title: g.title, players: room.players.length, maxPlayers: g.players });
      }
      if (method !== 'POST') return fail(405, 'Метод не поддерживается');

      if (action === 'join') {
        if (room.players.length >= g.players) return fail(409, 'Комната уже заполнена');
        const token = addPlayer(room, b.name);
        if (room.players.length === g.players && !room.state) room.state = g.init(room.start, { level: room.level });
        broadcast(room);
        return ok({ token });
      }

      const seat = seatOf(room, b.token);
      if (seat < 0) return fail(403, 'Вы не участник этой комнаты');

      if (action === 'sticker') {
        const id = b.sticker;
        if (!Number.isInteger(id) || id < 0 || id >= STICKERS) return fail(400, 'Нет такого стикера');
        const now = Date.now();
        if (now - (room.lastSticker[seat] || 0) < 600) return fail(429, 'Не так быстро');
        room.lastSticker[seat] = now;
        pushSticker(room, seat, id);
        broadcast(room);
        return ok({ ok: true });
      }

      if (action === 'move') {
        if (!room.state) return fail(400, 'Ждём второго игрока');
        const wasOver = room.state.winner != null;
        const err = g.move(room.state, seat, b.move || {});
        if (err) return fail(400, err);
        afterChange(room, wasOver);
        return ok({ ok: true });
      }

      if (action === 'rematch') {
        if (!room.state || room.state.winner == null) return fail(400, 'Игра ещё идёт');
        if (!room.rematch.includes(seat)) room.rematch.push(seat);
        if (room.bot != null && !room.rematch.includes(room.bot)) room.rematch.push(room.bot);
        if (room.rematch.length === g.players) {
          room.start = (room.start + 1) % g.players;
          room.state = g.init(room.start, { level: room.level });
          room.rematch = [];
          room.scored = false;
        }
        broadcast(room);
        scheduleBot(room);
        return ok({ ok: true });
      }

      return fail(404, 'Не найдено');
    }

    /** Подписка на обновления комнаты (вместо SSE). send(snapshot) вызывается при каждом изменении. */
    function subscribe(code, token, send) {
      const room = rooms.get(String(code).toUpperCase());
      if (!room) return null;
      const client = { seat: seatOf(room, token), send };
      room.clients.add(client);
      broadcast(room);
      return () => { room.clients.delete(client); broadcast(room); };
    }

    /** Комнаты для сохранения: без соединений и таймеров. */
    function dump() {
      return [...rooms.values()].map(({ clients, botTimer, ...r }) => r);
    }

    function load(list) {
      for (const r of list || []) {
        if (!games[r.game]) continue;
        rooms.set(r.id, { ...r, clients: new Set(), botTimer: null });
      }
      for (const room of rooms.values()) scheduleBot(room);
      return rooms.size;
    }

    /** Уборка: удалить комнаты без игроков в сети, к которым давно не обращались. */
    function sweep(ttl) {
      const now = Date.now();
      let removed = 0;
      for (const room of rooms.values()) {
        if (room.clients.size === 0 && now - room.touched > ttl) { rooms.delete(room.id); removed++; }
      }
      if (removed) onChange();
    }

    return { handle, subscribe, dump, load, sweep, rooms };
  }

  return { createHub, STICKERS };
});
