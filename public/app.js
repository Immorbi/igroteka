'use strict';

/* ---------- утилиты ---------- */
const store = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch { /* приватный режим */ } },
};

function h(tag, props, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'style') el.style.cssText = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children.flat(Infinity)) {
    if (c == null || c === false) continue;
    el.append(c instanceof Node ? c : String(c));
  }
  return el;
}
const put = (el, ...kids) => el.replaceChildren(...kids.flat().filter((k) => k != null && k !== false));
// Фишки: если есть нарезанные картинки public/tiles/0..31.webp — берём их, иначе рисуем стилем.
const ALPHABET = 'АБВГДЕЖЗИЙКЛМНОПРСТУФХЦЧШЩЪЫЬЭЮЯ';
const ROWS = 'АБВГДЕЖЗИКЛМНОП';
let tilesReady = false;
const tileProbe = new Image();
tileProbe.onload = () => { tilesReady = true; currentView?.rerender(); };
tileProbe.src = 'tiles/0.webp';
function letterTile(l, value, tag, props = {}) {
  const idx = ALPHABET.indexOf(l);
  const cls = 'tile ' + (props.class || '');
  if (tilesReady && idx >= 0) {
    return h(tag, { ...props, class: cls + ' img', 'aria-label': `${l}, ${value} очк.`, style: `background-image:url(tiles/${idx}.webp)` });
  }
  return h(tag, { ...props, class: cls + tileTint(l) }, l, h('sub', {}, value));
}
// Перетаскивание фишки пальцем или мышью. Короткое касание остаётся обычным нажатием (onclick).
// onDrop(el) получает элемент под пальцем в момент отпускания.
function dragTile(e, src, onDrop) {
  if (e.button > 0) return;
  const x0 = e.clientX, y0 = e.clientY, id = e.pointerId;
  const root = src.closest('.words');
  let ghost = null, over = null;
  const hit = (ev) => {
    const el = document.elementFromPoint(ev.clientX, ev.clientY);
    return el && (el.closest('[data-free]') || el.closest('.rack'));
  };
  const moveH = (ev) => {
    if (ev.pointerId !== id) return;
    if (!ghost) {
      if (Math.hypot(ev.clientX - x0, ev.clientY - y0) < 6) return;
      const r = src.getBoundingClientRect();
      ghost = src.cloneNode(true);
      ghost.classList.add('drag-ghost');
      ghost.style.width = r.width + 'px'; ghost.style.height = r.height + 'px';
      document.body.append(ghost);
      src.classList.add('drag-src');
      root?.classList.add('dragging');
    }
    ev.preventDefault();
    ghost.style.transform = `translate(${ev.clientX}px, ${ev.clientY}px) translate(-50%, -60%) scale(1.15)`;
    const t = hit(ev);
    if (t !== over) { over?.classList.remove('drop'); over = t; over?.classList.add('drop'); }
  };
  const end = (ev) => {
    if (ev.pointerId !== id) return;
    removeEventListener('pointermove', moveH);
    removeEventListener('pointerup', end);
    removeEventListener('pointercancel', end);
    if (!ghost) return;
    ghost.remove(); src.classList.remove('drag-src'); root?.classList.remove('dragging'); over?.classList.remove('drop');
    // после перетаскивания браузер пришлёт click — гасим его, чтобы не сработало обычное нажатие
    const eat = (c) => { c.stopPropagation(); c.preventDefault(); };
    addEventListener('click', eat, { capture: true, once: true });
    setTimeout(() => removeEventListener('click', eat, true), 350);
    if (ev.type === 'pointerup') onDrop(hit(ev));
  };
  addEventListener('pointermove', moveH, { passive: false });
  addEventListener('pointerup', end);
  addEventListener('pointercancel', end);
}
// Цвет «капли» в углу фишки — как на картинке с буквами.
const tileTint = (l) => ' t' + ((l.codePointAt(0) * 7) % 4);
const svg = (markup) => { const s = h('span', { class: 'mark', 'aria-hidden': 'true' }); s.innerHTML = markup; return s; };
const MARK_X = '<svg viewBox="0 0 100 100"><path d="M22 22 78 78M78 22 22 78" stroke="currentColor" stroke-width="13" stroke-linecap="round" fill="none"/></svg>';
const MARK_O = '<svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="29" stroke="currentColor" stroke-width="13" fill="none"/></svg>';
// Нарисованные крестики и нолики (public/ui/ttt-*.webp); вариант рисунка чередуется по клеткам, чтобы было живее.
const tttMark = (v, i, small = false) => h('span', {
  class: 'mark img', 'aria-hidden': 'true',
  style: `background-image:url(ui/ttt-${v === 0 ? 'x' : 'o'}${small ? 's' : ''}${(i * 5) % 3 === 1 ? 2 : 1}.webp)`,
});

// Версия для GitHub Pages: сервера нет, комнаты живут прямо в браузере (только игра с ботом).
// Логика та же, что на сервере (core.js), игры — те же файлы из games/. Комнаты хранятся в localStorage.
const STATIC = !!window.IGROTEKA_STATIC;
const localHub = STATIC ? (() => {
  const KEY = 'igroteka:rooms';
  let saveTimer = null;
  const hub = IgrotekaCore.createHub({
    games: window.IGROTEKA_GAMES,
    makeToken: () => Array.from(crypto.getRandomValues(new Uint32Array(4)), (n) => n.toString(16)).join(''),
    onChange: () => {
      clearTimeout(saveTimer);
      saveTimer = setTimeout(() => { try { localStorage.setItem(KEY, JSON.stringify(hub.dump())); } catch {} }, 300);
    },
  });
  try { hub.load(JSON.parse(localStorage.getItem(KEY) || '[]')); } catch {}
  return hub;
})() : null;

// Бот «Словодела» в браузерной версии думает в Web Worker, чтобы не подвисал интерфейс.
if (STATIC && window.Worker) {
  let worker = null, seq = 0;
  const waiting = new Map();
  window.IGROTEKA_GAMES.words.botAsync = (state, seat) => new Promise((resolve) => {
    if (!worker) {
      worker = new Worker('words-worker.js');
      worker.onmessage = (e) => { waiting.get(e.data.id)?.(e.data.move); waiting.delete(e.data.id); };
    }
    const id = ++seq;
    waiting.set(id, resolve);
    worker.postMessage({ id, state, seat });
  });
}
const clone = (x) => JSON.parse(JSON.stringify(x)); // как будто пришло по сети: страница не меняет состояние игры напрямую

async function api(method, url, data) {
  if (STATIC) {
    const parts = url.split('?')[0].split('/').filter(Boolean).slice(1); // без «api»
    if (parts[0] === 'info') return { urls: [] };
    const r = localHub.handle(method, parts, clone(data || {}));
    if (r.status >= 400) throw new Error(r.data.error || 'Ошибка');
    return clone(r.data);
  }
  const r = await fetch(url.replace(/^\//, ''), {
    method,
    headers: data ? { 'Content-Type': 'application/json' } : {},
    body: data ? JSON.stringify(data) : undefined,
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || 'Ошибка сети');
  return j;
}

let toastTimer;
function toast(msg) {
  const t = document.getElementById('toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 2600);
}

/* ---------- стикеры ---------- */
// Картинка public/stickers.png — сетка 5×5. Пока её нет, стикеры не показываются.
const STICKERS = [
  'Привет', 'Хм', 'Ха-ха', 'Дубль!', 'Посвистываю',
  'Ура', 'Подмигиваю', 'Ржу', 'Класс', 'Тебе цветы',
  'Бе-бе-бе', 'Круто', 'Чмок', 'Ого!', 'Волнуюсь',
  'Довольный', 'Сдаюсь', 'Ну-ну', 'Закатил глаза', 'Не понял',
  'Хи-хи, коварно', 'Злюсь', 'Ха, ты!', 'Рукалицо', 'Подумаю',
];
let spriteReady = false;
const sprite = new Image();
sprite.onload = () => { spriteReady = true; currentView?.rerender(); };
sprite.src = 'stickers.png';

function stickerEl(id, cls = '') {
  const col = id % 5, row = Math.floor(id / 5);
  return h('span', {
    class: 'sticker img ' + cls, role: 'img', 'aria-label': STICKERS[id] || '',
    style: `background-image:url(stickers.png);background-position:${col * 25}% ${row * 25}%`,
  });
}

function popSticker(seat, id) {
  const badge = document.querySelector(`.player[data-seat="${seat}"]`);
  if (!badge || !spriteReady) return;
  const r = badge.getBoundingClientRect();
  const el = stickerEl(id, 'pop');
  el.style.left = `${r.left + r.width / 2}px`;
  el.style.top = `${r.top}px`;
  document.body.append(el);
  setTimeout(() => el.remove(), 2800);
}

/* Окно с полем «Словодела»: плавное увеличение щипком и Ctrl+колесом, прокрутка помнится между перерисовками. */
const BOARD_ZMAX = 3;
function boardScroller(view, board) {
  const el = h('div', { class: 'w-scroll' }, board);
  const save = () => {
    view.wpos = [el.scrollLeft, el.scrollTop];
    // какая точка поля сейчас в центре окна — от неё увеличивают кнопки
    view.center = { x: (el.scrollLeft + el.clientWidth / 2) / el.scrollWidth, y: (el.scrollTop + el.clientHeight / 2) / el.scrollHeight };
  };
  // точку поля (fx, fy — доли картинки) ставим в точку окна (sx, sy — доли окна)
  const place = ({ fx, fy, sx, sy }) => {
    el.scrollLeft = fx * el.scrollWidth - sx * el.clientWidth;
    el.scrollTop = fy * el.scrollHeight - sy * el.clientHeight;
  };
  el.addEventListener('scroll', save, { passive: true });
  queueMicrotask(() => { // элемент уже в документе, кадр ещё не нарисован
    if (view.anchor) { place(view.anchor); view.anchor = null; } else if (view.wpos) [el.scrollLeft, el.scrollTop] = view.wpos;
    save();
  });
  // живое изменение масштаба без перерисовки: точка под пальцами/курсором остаётся на месте
  const live = (z, cx, cy, fx, fy) => {
    z = Math.min(BOARD_ZMAX, Math.max(1, z));
    view.bz = z;
    const root = el.closest('.words');
    root.style.setProperty('--bz', z);
    root.classList.toggle('zoomed', z > 1.01);
    const r = el.getBoundingClientRect();
    place({ fx, fy, sx: (cx - r.left) / r.width, sy: (cy - r.top) / r.height });
  };
  const frac = (cx, cy) => {
    const r = board.getBoundingClientRect();
    return [(cx - r.left) / r.width, (cy - r.top) / r.height];
  };
  let pinch = null, endTimer = null;
  const settle = () => { clearTimeout(endTimer); endTimer = setTimeout(() => { if (view.bz < 1.1) view.bz = 1; view.rerender(); }, 250); }; // обновить кнопки «+»/«−»
  const two = (e) => {
    const [a, b] = e.touches;
    return { d: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY), x: (a.clientX + b.clientX) / 2, y: (a.clientY + b.clientY) / 2 };
  };
  el.addEventListener('touchstart', (e) => {
    if (e.touches.length !== 2) return;
    const t = two(e);
    const [fx, fy] = frac(t.x, t.y);
    pinch = { d0: t.d, z0: view.bz || 1, fx, fy };
  }, { passive: true });
  el.addEventListener('touchmove', (e) => {
    if (!pinch || e.touches.length !== 2) return;
    e.preventDefault();
    const t = two(e);
    live(pinch.z0 * t.d / pinch.d0, t.x, t.y, pinch.fx, pinch.fy);
  }, { passive: false });
  el.addEventListener('touchend', (e) => { if (pinch && e.touches.length < 2) { pinch = null; settle(); } });
  el.addEventListener('wheel', (e) => {
    if (!e.ctrlKey) return; // щипок на тачпаде приходит как Ctrl+колесо
    e.preventDefault();
    const [fx, fy] = frac(e.clientX, e.clientY);
    live((view.bz || 1) * Math.exp(-e.deltaY * 0.01), e.clientX, e.clientY, fx, fy);
    settle();
  }, { passive: false });
  return el;
}

/* ---------- описание игр для лобби ---------- */
const GAME_INFO = {
  tictactoe: {
    desc: 'Классика 3×3. Соберите три в ряд раньше соперника.',
    art: () => h('div', { class: 'art art-img', role: 'img', 'aria-label': 'Поле крестиков-ноликов в рамке', style: 'background-image:url(ui/art-tictactoe.webp)' }),
  },
  connect4: {
    desc: 'Бросайте фишки в колонки и выстройте четыре в ряд.',
    art: () => h('div', { class: 'art art-img', role: 'img', 'aria-label': 'Поле «Четыре в ряд» на траве', style: 'background-image:url(ui/art-connect4.webp)' }),
  },
  battleship: {
    desc: 'Флот на поле 10×10. Найдите и потопите все корабли соперника.',
    art: () => h('div', { class: 'art art-img', role: 'img', 'aria-label': 'Два поля морского боя в море', style: 'background-image:url(ui/art-battleship.webp)' }),
  },
  words: {
    desc: 'Составляйте слова из букв на поле с бонусными клетками. Все слова сверяются со словарём.',
    art: () => h('div', { class: 'art art-img', role: 'img', 'aria-label': 'Слово Словодел из фишек, обвитых лозой', style: 'background-image:url(ui/art-words.webp)' }),
  },
};

/* ---------- навигация ---------- */
const app = document.getElementById('app');

/* ---------- масштаб под экран ----------
   Вёрстка рассчитана на ширину DESIGN_W. На любом экране интерфейс равномерно увеличивается или уменьшается:
   лобби — по ширине, партия — так, чтобы целиком помещалась на экран и по ширине, и по высоте. */
const DESIGN_W = 400;
let fitKey = '';
function fit(force) {
  const vw = document.documentElement.clientWidth, vh = window.innerHeight;
  const room = app.querySelector('.room');
  const wide = !room && vw >= 900 && vw > vh * 1.15;
  const key = [vw, vh, document.body.className, app.firstElementChild?.className, !!app.querySelector('.bs-boards.battle'), wide].join('|');
  if (!force && key === fitKey) return;
  fitKey = key;
  app.classList.toggle('wide', wide);
  let z = vw / (wide ? 880 : DESIGN_W);
  if (room) {
    app.style.setProperty('--z', 1);
    app.style.width = DESIGN_W + 'px';         // мерим ровно на расчётной ширине
    const natural = app.scrollHeight;          // высота партии без масштаба
    app.style.width = '';
    if (natural > 0) z = Math.min(z, vh / natural);
  } else z = Math.min(z, 1.6);
  z = Math.max(0.6, Math.min(z, 2.4));
  app.style.setProperty('--z', z.toFixed(3));
}
let fitQueued = false;
const fitSoon = () => { if (!fitQueued) { fitQueued = true; requestAnimationFrame(() => { fitQueued = false; fit(); }); } };
new MutationObserver(fitSoon).observe(app, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });
addEventListener('resize', fitSoon);
document.fonts?.ready.then(() => fit(true));
let es = null;
let currentView = null;
let lanBase = null;
api('GET', '/api/info').then((i) => { lanBase = i.urls[0] || null; }).catch(() => {});

function route() {
  if (es) { es.close(); es = null; }
  document.body.classList.remove('game-over');
  currentView = null;
  document.body.classList.remove('theme-words', 'theme-ttt', 'theme-c4', 'theme-bs', 'theme-zm');
  zmGame?.stop(); zmGame = null;
  const q = new URLSearchParams(location.search);
  const code = q.get('room');
  if (q.get('play') === 'zumelie') showZumelie();
  else if (code) openRoom(code.toUpperCase()); else showLobby();
}

/* ---------- «Зумелье»: одиночная игра на рекорд (сама игра — public/zumelie.js) ---------- */
let zmGame = null;
const zmBest = () => Number(store.get('zm-best')) || 0;
function showZumelie() {
  document.body.classList.add('theme-zm');
  const scoreEl = h('span', { class: 'pill' }, 'Очки: 0');
  const bestEl = h('span', { class: 'pill lilac' }, `Рекорд: ${zmBest()}`);
  const timeEl = h('span', { class: 'pill zm-time', 'aria-label': 'Осталось времени' }, '0:00');
  const clock = (t) => `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
  const field = h('div', { class: 'zm-field' });
  const root = h('div', { class: 'room zm' },
    h('div', { class: 'zm-top' },
      h('button', { class: 'w-chip zoom-btn back-btn', 'aria-label': 'Все игры', onclick: () => go(location.pathname) }, '←'),
      scoreEl, timeEl, bestEl),
    field,
    h('div', { class: 'pill-row zm-help' }, h('span', { class: 'pill lilac' }, 'Нажмите на лягушку, чтобы сменить шарик')));
  put(app, root);

  const end = (score, lvl, reason) => {
    const record = score > zmBest();
    if (record) store.set('zm-best', String(score));
    bestEl.textContent = `Рекорд: ${zmBest()}`;
    const stats = readJSON('stats', {});
    const z = stats.zumelie || (stats.zumelie = { played: 0, won: 0, draw: 0, best: 0 });
    z.played++; z.best = Math.max(z.best || 0, score);
    store.set('stats', JSON.stringify(stats));
    root.append(h('div', { class: 'win-overlay', role: 'dialog', 'aria-label': 'Игра окончена' },
      h('div', { class: 'win-card' },
        h('h2', { class: 'plate pl-win' }, record ? 'Новый рекорд!' : reason === 'time' ? 'Время вышло' : 'Игра окончена'),
        h('p', { class: 'plate pl-room zm-result' }, `Очки: ${score}, уровень ${lvl}`),
        h('div', { class: 'row center zm-end-btns' },
          h('button', { class: 'btn compact ok', onclick: run }, 'Ещё раз'),
          h('button', { class: 'btn compact', onclick: () => go(location.pathname) }, 'Все игры')))));
  };
  function run() {
    root.querySelector('.win-overlay')?.remove();
    zmGame?.stop();
    field.replaceChildren();
    scoreEl.textContent = 'Очки: 0';
    zmGame = self.Zumelie.start(field, {
      onHud: ({ score, time }) => {
        scoreEl.textContent = `Очки: ${score}`;
        timeEl.textContent = clock(time);
        timeEl.classList.toggle('low', time <= 15);
      },
      onEnd: ({ score, level, reason }) => end(score, level, reason),
    });
  }
  run();
}

function zumelieCard() {
  const best = zmBest();
  return h('article', { class: 'card', 'data-game': 'zumelie' },
    h('div', { class: 'art art-img', role: 'img', 'aria-label': 'Лягушка в центре лесной дорожки с цветными шариками', style: 'background-image:url(ui/art-zumelie.webp)' }),
    h('h2', {}, 'Зумелье'),
    h('p', {}, 'Одиночная игра на рекорд. Стреляйте шариками и собирайте три одного цвета, пока цепочка не докатилась до круга.'),
    best ? h('div', { class: 'pill-row stats-row' }, h('span', { class: 'pill lilac' }, `Рекорд: ${best}`)) : null,
    h('div', { class: 'row' }, h('button', { class: 'btn bot', onclick: () => go('?play=zumelie') }, 'Играть')));
}
function go(url) { history.pushState(null, '', url); route(); }
window.addEventListener('popstate', route);

function roomLink(code) {
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
  return local && lanBase ? `${lanBase}/?room=${code}` : `${location.origin}${location.pathname}?room=${code}`;
}
async function copyLink(code) {
  const link = roomLink(code);
  try { await navigator.clipboard.writeText(link); toast('Ссылка скопирована. Отправьте её другу'); }
  catch { prompt('Скопируйте ссылку:', link); }
}


/* ---------- память: имя, статистика, свои партии (в этом браузере) ---------- */
const readJSON = (k, def) => { try { return JSON.parse(store.get(k)) ?? def; } catch { return def; } };

// Имя спрашиваем один раз; потом — приветствие и кнопка «Сменить».
function nameBlock(nameInput) {
  const name = (store.get('name') || '').trim();
  if (!name || nameBlock.editing) {
    const save = h('button', { class: 'btn compact ok', type: 'button', onclick: () => {
      const v = nameInput.value.trim();
      if (!v) { toast('Напишите, как вас зовут'); return; }
      store.set('name', v); nameBlock.editing = false; route();
    } }, 'Готово');
    return h('section', { class: 'panel name-panel' }, h('label', { class: 'label', for: 'name' }, 'Как вас зовут'),
      h('div', { class: 'row join-row' }, nameInput, save));
  }
  return h('div', { class: 'pill-row' },
    h('span', { class: 'pill' }, `Привет, ${name}!`),
    h('button', { class: 'pill pill-btn', type: 'button', onclick: () => { nameBlock.editing = true; route(); } }, 'Сменить имя'));
}

function rememberRoom(code, game) {
  const list = readJSON('recent', []).filter((r) => r.code !== code);
  list.unshift({ code, game, at: Date.now() });
  store.set('recent', JSON.stringify(list.slice(0, 8)));
}

// Незаконченные партии этого браузера — можно вернуться одним нажатием.
function recentBlock(games) {
  const titles = Object.fromEntries(games.map((g) => [g.id, g.title]));
  const done = readJSON('finished', {});
  const list = readJSON('recent', []).filter((r) => titles[r.game] && !done[r.code] && store.get('token:' + r.code)).slice(0, 3);
  if (!list.length) return null;
  return h('section', { class: 'pill-row recent' },
    h('span', { class: 'pill pill-label' }, 'Продолжить:'),
    list.map((r) => h('button', { class: 'pill pill-btn lilac', onclick: () => go('?room=' + r.code) }, titles[r.game], h('small', {}, ' · ' + r.code))));
}

// Статистика по играм: сыграно, побед, ничьих — пишется, когда партия заканчивается.
function recordResult(snap) {
  const st = snap.state;
  if (!st || st.winner == null || snap.seat < 0) return;
  const key = `${snap.id}:${snap.score.join(':')}:${st.winner}`; // одна запись на каждую законченную партию
  const seen = readJSON('counted', []);
  if (seen.includes(key)) return;
  store.set('counted', JSON.stringify(seen.concat(key).slice(-200)));
  const stats = readJSON('stats', {});
  const g = stats[snap.game] || (stats[snap.game] = { played: 0, won: 0, draw: 0 });
  g.played++;
  if (st.winner === 'draw') g.draw++;
  else if (st.winner === snap.seat) g.won++;
  store.set('stats', JSON.stringify(stats));
  const done = readJSON('finished', {});
  done[snap.id] = true;
  store.set('finished', JSON.stringify(done));
}

function statsPlate(game) {
  const g = readJSON('stats', {})[game];
  if (!g || !g.played) return null;
  return h('div', { class: 'pill-row stats-row' }, h('span', { class: 'pill lilac' },
    `Сыграно ${g.played}, побед ${g.won}${g.draw ? `, ничьих ${g.draw}` : ''}`));
}

/* ---------- лобби ---------- */
const LEVELS = ['easy', 'medium', 'hard', 'master'];
const LEVEL_NAMES = { easy: 'лёгкий', medium: 'средний', hard: 'сложный', master: 'магистр' };
const botLevel = () => (LEVELS.includes(store.get('level')) ? store.get('level') : 'medium');
async function showLobby(err) {
  const nameInput = h('input', { class: 'input', placeholder: 'Например, Маша', maxlength: 20, value: store.get('name') || '', id: 'name' });
  nameInput.addEventListener('input', () => store.set('name', nameInput.value.trim()));
  const codeInput = h('input', { class: 'input code', placeholder: 'КОД', maxlength: 5, 'aria-label': 'Код комнаты' });
  const games = await api('GET', '/api/games').catch(() => []);

  const create = async (id, btn, bot = false) => {
    btn.disabled = true;
    try {
      const r = await api('POST', '/api/rooms', { game: id, name: nameInput.value, bot, level: bot ? botLevel() : undefined });
      store.set('token:' + r.room, r.token);
      rememberRoom(r.room, id);
      go('?room=' + r.room);
    } catch (e) { toast(e.message); btn.disabled = false; }
  };

  put(app, 
    h('header', { class: 'hero' },
      h('h1', { class: 'plate pl-title pl-hero' }, 'Игротека'),
      h('p', { class: 'lead' }, 'Настольные игры на двоих. Позовите друга по ссылке или сыграйте с ботом.')),
    err ? h('p', { class: 'error' }, err) : null,
    nameBlock(nameInput),
    recentBlock(games),
    h('section', { class: 'cards' }, games.map((g) => {
      const info = GAME_INFO[g.id] || { desc: '', art: () => null };
      const friend = STATIC ? null : h('button', { class: 'btn friend' }, 'С другом');
      friend?.addEventListener('click', () => create(g.id, friend));
      const bot = h('button', { class: 'btn bot' }, 'С ботом');
      // уровень бота «Словодела»: нажатие переключает лёгкий → средний → сложный → магистр
      const levelBtn = g.id === 'words' ? h('button', { class: 'btn compact level-btn', type: 'button' }) : null;
      const showLevel = () => { if (levelBtn) levelBtn.textContent = 'Бот: ' + LEVEL_NAMES[botLevel()]; };
      levelBtn?.addEventListener('click', () => {
        const next = LEVELS[(LEVELS.indexOf(botLevel()) + 1) % LEVELS.length];
        store.set('level', next); showLevel();
      });
      showLevel();
      bot.addEventListener('click', () => create(g.id, bot, true));
      return h('article', { class: 'card', 'data-game': g.id }, info.art(), h('h2', {}, g.title), h('p', {}, info.desc), statsPlate(g.id),
        levelBtn ? h('div', { class: 'row level-row' }, levelBtn) : null, h('div', { class: 'row' }, friend, bot));
    }), zumelieCard()),
    STATIC ? h('p', { class: 'panel join muted' }, 'Здесь все игры с ботом. Чтобы играть с другом по ссылке, запустите Игротеку у себя: инструкция в README на GitHub.') : h('form', {
      class: 'panel join',
      onsubmit: (e) => { e.preventDefault(); const c = codeInput.value.trim().toUpperCase(); if (c) go('?room=' + c); },
    }, h('span', { class: 'label' }, 'Есть код комнаты от друга?'), h('div', { class: 'row join-row' }, codeInput, h('button', { class: 'btn compact ok' }, 'Войти'))),
  );
}

/* ---------- вход в комнату ---------- */
async function openRoom(code) {
  put(app, h('p', { class: 'muted center' }, 'Подключаемся…'));
  let info;
  try { info = await api('GET', '/api/rooms/' + code); }
  catch (e) { history.replaceState(null, '', location.pathname); return showLobby(e.message); }

  const tok = store.get('token:' + code);
  if (tok || info.players >= info.maxPlayers) return connect(code, tok);

  // имя уже спрашивали — входим сразу, без формы
  const known = (store.get('name') || '').trim();
  if (known) {
    try {
      const r = await api('POST', `/api/rooms/${code}/join`, { name: known });
      store.set('token:' + code, r.token);
      rememberRoom(code, info.game);
      return connect(code, r.token);
    } catch (err) { toast(err.message); }
  }
  const nameInput = h('input', { class: 'input', placeholder: 'Ваше имя', maxlength: 20, value: known, id: 'jname' });
  const btn = h('button', { class: 'btn primary' }, 'Присоединиться');
  put(app, h('form', {
    class: 'panel narrow',
    onsubmit: async (e) => {
      e.preventDefault();
      btn.disabled = true;
      try {
        store.set('name', nameInput.value.trim());
        const r = await api('POST', `/api/rooms/${code}/join`, { name: nameInput.value });
        store.set('token:' + code, r.token);
        rememberRoom(code, info.game);
        connect(code, r.token);
      } catch (err) { toast(err.message); btn.disabled = false; }
    },
  },
  h('p', { class: 'muted' }, `Приглашение в комнату ${code}`),
  h('h2', {}, info.title),
  h('label', { class: 'label', for: 'jname' }, 'Как вас зовут'), nameInput, btn,
  h('button', { class: 'link', type: 'button', onclick: () => go(location.pathname) }, '← Все игры')));
  nameInput.focus();
}

function connect(code, tok) {
  const view = { code, tok, root: h('div', { class: 'room' }), snap: null, seenChat: null, stickersOpen: false };
  view.rerender = () => { if (view.snap) renderRoom(view, view.snap); };
  currentView = view;
  put(app, view.root);
  const onSnap = (snap) => {
    view.snap = snap;
    recordResult(snap);
    if (snap.state && snap.state.winner == null) {
      const done = readJSON('finished', {});
      if (done[snap.id]) { delete done[snap.id]; store.set('finished', JSON.stringify(done)); }
    }
    renderRoom(view, snap);
    const fresh = view.seenChat == null ? [] : snap.chat.filter((m) => m.n > view.seenChat);
    view.seenChat = snap.chat.reduce((a, m) => Math.max(a, m.n), view.seenChat ?? 0);
    fresh.forEach((m, k) => setTimeout(() => popSticker(m.seat, m.id), k * 250));
  };
  if (STATIC) {
    const unsubscribe = localHub.subscribe(code, tok, (snap) => setTimeout(() => onSnap(clone(snap))));
    if (!unsubscribe) { history.replaceState(null, '', location.pathname); return showLobby('Комната не найдена'); }
    es = { close: unsubscribe };
    return;
  }
  es = new EventSource(`api/rooms/${code}/stream${tok ? `?token=${encodeURIComponent(tok)}` : ''}`);
  es.onmessage = (e) => onSnap(JSON.parse(e.data));
  es.onerror = () => view.root.classList.add('offline');
  es.onopen = () => view.root.classList.remove('offline');
}

/* ---------- комната ---------- */
const canPlay = (s) => s.seat >= 0 && s.state && s.state.winner == null && s.state.turn === s.seat;

function statusText(s) {
  const st = s.state, me = s.seat;
  const name = (i) => s.players[i]?.name || 'соперник';
  if (!st) return me >= 0 ? 'Ждём второго игрока' : 'Ждём игроков…';
  if (st.winner === 'draw') return 'Ничья!';
  if (st.winner != null) return st.winner === me ? 'Вы победили!' : `Победа: ${name(st.winner)}`;
  if (s.game === 'battleship' && st.phase === 'setup') {
    if (me < 0) return 'Игроки расставляют флот…';
    return st.ready[me] ? 'Соперник расставляет флот…' : 'Расставьте флот';
  }
  if (s.game === 'words' && st.pending) {
    if (me === st.pending.seat) return 'Соперник проверяет слова…';
    return me >= 0 ? 'Проверьте слова соперника' : 'Проверка слова…';
  }
  if (me < 0) return `Ходит ${name(st.turn)}`;
  return st.turn === me ? 'Ваш ход' : `Ходит ${name(st.turn)}`;
}

function renderRoom(view, s) {
  const act = (action, data = {}) =>
    api('POST', `/api/rooms/${view.code}/${action}`, { token: view.tok, ...data })
      .then(() => true).catch((e) => { toast(e.message); return false; });
  const move = (m) => act('move', { move: m });
  const st = s.state;
  document.body.classList.toggle('theme-words', s.game === 'words');
  document.body.classList.toggle('theme-ttt', s.game === 'tictactoe');
  document.body.classList.toggle('theme-c4', s.game === 'connect4');
  document.body.classList.toggle('theme-bs', s.game === 'battleship');
  const turnActive = st && st.winner == null && !(s.game === 'battleship' && st.phase === 'setup');

  const players = [0, 1].map((i) => {
    const p = s.players[i];
    return h('div', { class: `player p${i}${turnActive && st.turn === i ? ' active' : ''}`, 'data-seat': i },
      h('span', { class: 'chip' }),
      h('span', { class: 'pname' }, p ? p.name : 'ждём…', i === s.seat ? h('em', {}, ' (вы)') : null),
      h('span', { class: 'wins', title: 'победы в этой комнате' }, s.score[i] ?? 0));
  });

  let footer = null;
  if (st && st.winner != null && s.seat >= 0) {
    const voted = s.rematch.includes(s.seat);
    footer = h('div', { class: 'footer' },
      h('button', { class: 'btn ok', disabled: voted, onclick: () => act('rematch') }, voted ? 'Ждём соперника…' : 'Сыграть ещё'),
      !voted && s.rematch.length ? h('span', { class: 'muted' }, 'Соперник хочет реванш!') : null);
  }

  const stickerBar = s.seat >= 0 && spriteReady ? h('div', { class: 'stickers' },
    h('button', {
      class: 'btn small scroll', 'aria-expanded': String(view.stickersOpen),
      onclick: () => { view.stickersOpen = !view.stickersOpen; view.rerender(); },
    }, stickerEl(0, 'tiny'), ' Стикеры'),
    view.stickersOpen ? h('div', { class: 'sticker-grid' }, STICKERS.map((label, id) =>
      h('button', {
        class: 'sticker-btn', title: label, 'aria-label': label,
        onclick: () => { view.stickersOpen = false; view.rerender(); act('sticker', { sticker: id }); },
      }, stickerEl(id)))) : null) : null;

  // Конец партии — большая плашка на весь экран, игра под ней становится серой.
  // Нажатие мимо плашки прячет её, чтобы посмотреть поле; новая партия начинается снова без неё.
  const gameKey = st ? `${s.score.join(':')}:${st.winner}` : '';
  if (view.winKey !== gameKey) { view.winKey = gameKey; view.winHidden = false; }
  const winOverlay = st && st.winner != null && !view.winHidden ? h('div', {
    class: 'win-overlay', role: 'dialog', 'aria-label': 'Партия окончена',
    onclick: (e) => { if (e.target === e.currentTarget) { view.winHidden = true; view.rerender(); } },
  },
    h('div', { class: 'win-card' },
      h('p', { class: 'plate pl-win' }, st.winner === 'draw' ? 'Ничья!' : st.winner === s.seat ? 'Победа!' : `Победил ${s.players[st.winner]?.name || 'соперник'}`),
      h('p', { class: 'win-score plate pl-room' }, `Счёт ${s.score[0] ?? 0} : ${s.score[1] ?? 0}`),
      footer,
      h('button', { class: 'btn', onclick: () => go(location.pathname) }, 'Все игры'))) : null;
  document.body.classList.toggle('game-over', !!winOverlay);

  if (s.game === 'words' && st) {
    put(view.root, RENDER.words(s, move, view, { status: statusText(s), mine: canPlay(s) && !st.pending, footer: winOverlay ? null : footer, stickerBar }), winOverlay);
    return;
  }
  put(view.root, 
    h('div', { class: 'topbar' },
      h('button', { class: 'w-chip zoom-btn back-btn', 'aria-label': 'Все игры', title: 'Все игры', onclick: () => go(location.pathname) }, '←'),
      h('span', { class: 'room-code plate pl-room' }, 'Комната ', h('b', {}, s.id)),
      s.bot == null ? h('button', { class: 'btn small scroll', onclick: () => copyLink(s.id) }, 'Ссылка для друга') : null),
    h('div', { class: 'center' }, h('h1', { class: 'room-title plate pl-title' }, s.title)),
    h('div', { class: 'players' }, players),
    stickerBar,
    h('div', { class: 'board-wrap' }, st ? RENDER[s.game](s, move, view) : waiting(s)),
    // чей ход — под полем, по центру, на плашке
    h('div', { class: 'center' }, h('p', { class: 'status plate pl-status' + (canPlay(s) && !(st && st.pending) ? ' mine' : '') }, statusText(s))),
    winOverlay ? null : footer,
    h('p', { class: 'offline-note' }, 'Связь потеряна, переподключаемся…'),
    winOverlay,
  );
}

function waiting(s) {
  if (s.seat < 0) return h('p', { class: 'muted' }, 'Комната ещё собирается.');
  return h('div', { class: 'panel narrow center' },
    h('p', {}, 'Отправьте другу ссылку или код комнаты:'),
    h('p', { class: 'big-code' }, s.id),
    h('code', { class: 'link-box' }, roomLink(s.id)),
    h('button', { class: 'btn primary', onclick: () => copyLink(s.id) }, 'Скопировать ссылку'));
}

/* ---------- отрисовка игр ---------- */
const LETTERS_BS = 'АБВГДЕЖЗИК';
// Корабли на поле: связные куски клеток нужных видов (корабли не касаются друг друга).
function shipsOf(grid, kinds) {
  const n = grid.length, seen = new Set(), out = [];
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
    if (seen.has(r * n + c) || !kinds.includes(grid[r][c])) continue;
    const part = [], stack = [[r, c]];
    seen.add(r * n + c);
    while (stack.length) {
      const [y, x] = stack.pop();
      part.push([y, x]);
      for (const [dy, dx] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const ny = y + dy, nx = x + dx;
        if (ny >= 0 && nx >= 0 && ny < n && nx < n && !seen.has(ny * n + nx) && kinds.includes(grid[ny][nx])) {
          seen.add(ny * n + nx); stack.push([ny, nx]);
        }
      }
    }
    const rows = part.map((p) => p[0]), cols = part.map((p) => p[1]);
    const v = Math.min(...rows) !== Math.max(...rows);
    out.push({ r: Math.min(...rows), c: Math.min(...cols), len: part.length, v, sunk: part.every(([y, x]) => grid[y][x] === 'sunk') });
  }
  return out;
}

const RENDER = {
  tictactoe(s, move) {
    const st = s.state, mine = canPlay(s);
    // Поле — картинка рамки, поверх её трёх клеток прозрачная сетка с кнопками.
    return h('div', { class: 'ttt-frame' }, h('div', { class: 'ttt-grid' }, st.board.map((v, i) => h('button', {
      class: `ttt-cell${v != null ? ' p' + v : ''}${st.line?.includes(i) ? ' win' : ''}`,
      disabled: !(mine && v === null),
      'aria-label': `Клетка ${i + 1}${v === 0 ? ', крестик' : v === 1 ? ', нолик' : ''}`,
      onclick: () => move({ cell: i }),
    }, v != null ? tttMark(v, i) : null))));
  },

  connect4(s, move, view) {
    const st = s.state, mine = canPlay(s);
    const key = st.last ? st.last.join() + ':' + st.board.flat().filter((v) => v !== null).length : '';
    const animate = key && key !== view.c4last;
    view.c4last = key;
    const isWin = (r, c) => st.line?.some(([y, x]) => y === r && x === c);
    // Поле — картинка рамки с прозрачными отверстиями поверх сетки: фишки видны в отверстиях и падают за рамкой.
    return h('div', { class: 'c4-frame' }, h('div', { class: `c4${mine ? ' mine p' + s.seat : ''}` }, Array.from({ length: 7 }, (_, c) => h('button', {
      class: 'c4-col', disabled: !mine || st.board[0][c] !== null,
      'aria-label': `Колонка ${c + 1}`, onclick: () => move({ col: c }),
    }, st.board.map((row, r) => {
      const isLast = st.last && st.last[0] === r && st.last[1] === c;
      return h('span', {
        class: `c4-cell${row[c] != null ? ' p' + row[c] : ''}${isWin(r, c) ? ' win' : ''}${isLast ? ' last' : ''}${isLast && animate ? ' drop' : ''}`,
        style: isLast && animate ? `--rows:${r + 1}` : null,
      });
    })))));
  },

  battleship(s, move) {
    const st = s.state, me = s.seat;
    const name = (i) => s.players[i]?.name || 'соперник';
    const board = (i, title, onFire, cls = '') => {
      const b = st.boards[i];
      // Поле — картинка рамки с буквами и цифрами, поверх её клеток прозрачная сетка 10×10.
      const cells = [];
      b.grid.forEach((row, r) => {
        row.forEach((v, c) => {
          const last = st.last && st.last.board === i && st.last.r === r && st.last.c === c;
          const cls = `bs-cell ${v || ''}${last ? ' last' : ''}`;
          const label = `${LETTERS_BS[c]}${r + 1}`;
          const style = `grid-area:${r + 1}/${c + 1}`; // у каждой клетки своё место — корабли ложатся поверх
          cells.push(onFire && !v
            ? h('button', { class: cls, style, 'aria-label': 'Выстрел ' + label, onclick: () => onFire(r, c) })
            : h('span', { class: cls, style }));
        });
      });
      // Корабли — картинками поверх клеток: свои целиком, у соперника — только потопленные.
      for (const sh of shipsOf(b.grid, i === me ? ['ship', 'hit', 'sunk'] : ['sunk'])) {
        const area = sh.v ? `${sh.r + 1}/${sh.c + 1}/span ${sh.len}/span 1` : `${sh.r + 1}/${sh.c + 1}/span 1/span ${sh.len}`;
        cells.push(h('span', { class: `bs-ship${sh.v ? ' v' : ''}${sh.sunk ? ' sunk' : ''}`, style: `grid-area:${area};--len:${sh.len}`, 'aria-hidden': 'true' },
          h('i', { style: `background-image:url(ui/bs-ship${Math.min(sh.len, 4)}.webp)` })));
      }
      return h('div', { class: 'bs-board ' + cls },
        h('div', { class: 'center' }, h('p', { class: 'bs-title plate pl-small' }, `${title}: ${b.left}`)),
        h('div', { class: 'bs-frame' }, h('div', { class: 'bs-grid' + (onFire ? ' armed' : '') }, cells)));
    };

    if (me < 0) return h('div', { class: 'bs-boards' }, board(0, name(0)), board(1, name(1)));
    const setup = st.phase === 'setup';
    const fire = canPlay(s) && !setup ? (r, c) => move({ type: 'fire', r, c }) : null;
    // Во время боя оба поля на одном экране: своё — маленькое сверху, поле соперника (куда стреляем) — крупно.
    return h('div', { class: 'bs' },
      setup
        ? h('div', { class: 'bs-boards' }, board(me, 'Ваш флот'))
        : h('div', { class: 'bs-boards battle' },
          board(me, 'Ваш флот', null, 'mine'),
          board(1 - me, 'Флот соперника', fire, 'enemy')),
      // расстановка: две маленькие кнопки рядом, подсказка — в плашке «чей ход» внизу
      setup && !st.ready[me] ? h('div', { class: 'row center bs-setup' },
        h('button', { class: 'btn', onclick: () => move({ type: 'shuffle' }) }, 'Перемешать'),
        h('button', { class: 'btn compact ok', onclick: () => move({ type: 'ready' }) }, 'В бой!')) : null,
      null);
  },

  words(s, move, view, ui = {}) {
    const st = s.state, me = s.seat, V = st.values;
    const name = (i) => s.players[i]?.name || 'соперник';
    if (!view.draft || view.draft.moveNo !== st.moveNo) view.draft = { moveNo: st.moveNo, cells: [], sel: null, exch: null };
    const d = view.draft;
    const pend = st.pending;
    const myTurn = canPlay(s) && !pend;
    const rerender = () => view.rerender();
    const tile = (l, cls = '') => letterTile(l, V[l], 'span', { class: cls });
    const lastSet = new Set(st.last.map(([r, c]) => r + ',' + c));
    // Куда отпустили фишку i: на свободную клетку — ставим (или переносим), на подставку — убираем с поля.
    const dropOn = (t, i) => {
      if (!t) return;
      d.cells = d.cells.filter((x) => x.i !== i);
      if (t.dataset.free != null) d.cells.push({ i, r: +t.dataset.r, c: +t.dataset.c });
      d.sel = null;
      rerender();
    };

    // Поле — картинка, поверх неё прозрачная сетка 15×15 под фишки.
    const cells = [];
    for (let r = 0; r < st.board.length; r++) {
      for (let c = 0; c < st.board.length; c++) {
        const fixed = st.board[r][c];
        const p = pend?.tiles.find((t) => t.r === r && t.c === c);
        const dr = d.cells.find((t) => t.r === r && t.c === c);
        let content = null;
        if (fixed) content = tile(fixed, lastSet.has(r + ',' + c) ? 'last' : '');
        else if (p) content = tile(p.l, 'pending');
        else if (dr) content = tile(st.rack[dr.i], 'draft');
        const where = `${ROWS[r]}${c + 1}`;
        const free = myTurn && !fixed && !p && !dr ? { 'data-free': '', 'data-r': r, 'data-c': c } : {};
        if (dr && myTurn) {
          cells.push(h('button', {
            class: 'w-cell', 'aria-label': `Убрать фишку с ${where}`,
            onclick: () => { d.cells = d.cells.filter((t) => t !== dr); rerender(); },
            onpointerdown: (e) => dragTile(e, e.currentTarget, (t) => dropOn(t, dr.i)),
          }, content));
        } else if (myTurn && !fixed && !p && !dr && d.sel != null) {
          cells.push(h('button', { class: 'w-cell target', ...free, 'aria-label': `Поставить ${st.rack[d.sel]} на ${where}`, onclick: () => { d.cells.push({ i: d.sel, r, c }); d.sel = null; rerender(); } }));
        } else {
          cells.push(h('span', { class: 'w-cell', ...free }, content));
        }
      }
    }
    // Лупа: поле плавно увеличивается (×1…×3) внутри своего окна — щипком, Ctrl+колесом или кнопками «+»/«−».
    const GRID = { x: 0.14667, y: 0.14433, w: 0.72667, h: 0.69954 }; // где сетка лежит на картинке поля
    const cellFocus = (list) => {
      const r = list.reduce((a, t) => a + t[0], 0) / list.length, c = list.reduce((a, t) => a + t[1], 0) / list.length;
      return { x: GRID.x + GRID.w * (c + 0.5) / 15, y: GRID.y + GRID.h * (r + 0.5) / 15 };
    };
    const bz = view.bz || 1;
    const zoomStep = (k) => {
      const z = Math.min(BOARD_ZMAX, Math.max(1, bz * k));
      if (z === bz) return;
      // из обычного вида наводимся на место игры, дальше — увеличиваем то, что сейчас в центре окна
      const f = bz <= 1.01 ? cellFocus(d.cells.length ? d.cells.map((t) => [t.r, t.c]) : st.last.length ? st.last : [[7, 7]]) : view.center;
      view.bz = z;
      view.anchor = f ? { fx: f.x, fy: f.y, sx: 0.5, sy: 0.5 } : null;
      rerender();
    };
    const zoomBtns = [
      bz > 1.01 ? h('button', { class: 'w-chip zoom-btn', 'aria-label': 'Уменьшить поле', onclick: () => zoomStep(1 / 1.6) }, '−') : null,
      h('button', { class: 'w-chip zoom-btn', 'aria-label': 'Увеличить поле', disabled: bz >= BOARD_ZMAX - 0.01, onclick: () => zoomStep(1.6) }, '+'),
    ];
    const turnOn = st.winner == null && !pend;
    // Игроки с очками — поверх верхней части картинки (там же всплывают стикеры).
    const chips = [0, 1].map((i) => h('div', {
      class: `player p${i}${turnOn && st.turn === i ? ' active' : ''}`, 'data-seat': i,
    }, h('span', { class: 'pname' }, name(i)), h('span', { class: 'wins' }, st.scores[i])));

    let rack = null, controls = null;
    if (me >= 0 && st.rack) {
      const pendUsed = pend && pend.seat === me ? new Set(pend.tiles.map((t) => t.i)) : new Set();
      rack = h('div', { class: 'rack' }, st.rack.map((l, i) => {
        const used = d.cells.some((t) => t.i === i) || pendUsed.has(i);
        const selected = d.exch ? d.exch.has(i) : d.sel === i;
        return letterTile(l, V[l], 'button', {
          class: `big${selected ? ' selected' : ''}${used ? ' used' : ''}`,
          disabled: used || !myTurn, 'aria-pressed': String(selected),
          onpointerdown: (e) => { if (myTurn && !used && !d.exch) dragTile(e, e.currentTarget, (t) => dropOn(t, i)); },
          onclick: () => {
            if (d.exch) { d.exch.has(i) ? d.exch.delete(i) : d.exch.add(i); }
            else d.sel = d.sel === i ? null : i;
            rerender();
          },
        });
      }));
      if (myTurn && d.exch) {
        controls = h('div', { class: 'w-controls' },
          h('div', { class: 'row center' },
            h('button', { class: 'btn primary', disabled: !d.exch.size, onclick: () => move({ type: 'exchange', tiles: [...d.exch] }) }, `Обменять (${d.exch.size})`)),
          h('div', { class: 'row center' },
            h('button', { class: 'btn compact danger', onclick: () => { d.exch = null; rerender(); } }, 'Отмена')));
      } else if (myTurn) {
        // главная кнопка — своим рядом, под ней маленькие
        controls = h('div', { class: 'w-controls' },
          h('div', { class: 'row center' }, h('button', {
            class: 'btn primary', disabled: !d.cells.length,
            onclick: async () => { if (await move({ type: 'place', tiles: d.cells })) { d.cells = []; d.sel = null; rerender(); } },
          }, 'Сделать ход')),
          h('div', { class: 'row center' },
          d.cells.length ? h('button', { class: 'w-chip zoom-btn undo-btn', 'aria-label': 'Вернуть фишки', onclick: () => { d.cells = []; d.sel = null; rerender(); } }, '↩︎') : null,
          h('button', { class: 'btn compact', disabled: !st.bag, onclick: () => { d.cells = []; d.sel = null; d.exch = new Set(); rerender(); } }, 'Обмен'),
          h('button', { class: 'btn compact danger', onclick: () => { if (confirm('Пропустить ход?')) move({ type: 'pass' }); } }, 'Пас')));
      }
    }

    let review = null;
    if (pend) {
      const judge = me >= 0 && me !== pend.seat;
      review = h('div', { class: 'panel review' },
        h('div', { class: 'review-words' }, pend.words.map((w) => h('span', { class: 'rw' }, w.text, h('b', {}, '+' + w.score)))),
        pend.bonus ? h('p', { class: 'small' }, `Все 7 фишек: +${pend.bonus}`) : null,
        h('p', {}, `Итого: `, h('b', {}, pend.score)),
        judge ? h('div', { class: 'row center' },
          h('button', { class: 'btn compact ok', onclick: () => move({ type: 'accept' }) }, 'Принять'),
          h('button', { class: 'btn compact danger', onclick: () => move({ type: 'reject' }) }, 'Не слово')) : null);
    }

    const hint = myTurn && !d.exch
      ? h('span', { class: 'pill lilac' }, d.sel != null ? 'Нажмите на клетку поля' : 'Выберите букву, затем клетку')
      : null;

    const finalRacks = st.racks ? h('p', { class: 'muted small center' },
      [0, 1].map((i) => `${name(i)}: ${st.racks[i].join(' ') || 'пусто'}`).join(', '), ' (очки за оставшиеся буквы вычтены)') : null;

    // Вся картинка — это экран игры: сетка лежит на её поле, управление — на каменной стене внизу.
    return h('div', { class: 'words' + (bz > 1.01 ? ' zoomed' : ''), style: `--bz:${bz}` },
      h('div', { class: 'w-stage' },
        h('div', { class: 'w-top' },
          h('button', { class: 'w-chip', 'aria-label': 'Все игры', onclick: () => go(location.pathname) }, '←'),
          h('div', { class: 'w-players players' }, chips),
          h('div', { class: 'w-zoom' }, zoomBtns)),
        boardScroller(view, h('div', { class: 'w-board' }, h('div', { class: 'w-grid' }, cells)))),
      h('div', { class: 'w-bottom' },
        h('div', { class: 'pill-row w-info' }, hint, h('span', { class: 'pill', title: 'Фишек в мешке' }, `Мешок: ${st.bag}`)),
        review, rack, controls,
        // чей ход — внизу, по центру, на плашке
        h('div', { class: 'center' }, h('p', { class: 'status plate pl-status' + (ui.mine ? ' mine' : '') }, ui.status)),
        ui.footer, finalRacks, ui.stickerBar,
        st.log.length ? h('ol', { class: 'log small w-log' }, st.log.slice(-6).map((l) => h('li', {}, l))) : null));
  },
};

route();
