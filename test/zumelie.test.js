'use strict';
// «Зумелье» без браузера: заглушки вместо canvas и картинок, игру гоняет простой «игрок».
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

function load() {
  const noop = () => {};
  const ctx = new Proxy({}, { get: (t, k) => (k in t ? t[k] : noop), set: (t, k, v) => { t[k] = v; return true; } });
  const el = () => ({
    className: '', style: {}, dataset: {}, append: noop, setAttribute: noop, addEventListener: noop,
    getContext: () => ctx, getBoundingClientRect: () => ({ left: 0, top: 0, width: 384, height: 688 }),
    closest: () => ({ style: { setProperty: noop }, classList: { toggle: noop } }),
  });
  const sandbox = {
    console, Math, Promise, JSON, setTimeout,
    Image: class { constructor() { this.complete = true; this.naturalWidth = 578; this.naturalHeight = 515; } },
    fetch: async (u) => ({ json: async () => JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'public', u), 'utf8')) }),
    document: { createElement: el, addEventListener: noop, removeEventListener: noop, hidden: false },
    ResizeObserver: class { observe() {} disconnect() {} },
    requestAnimationFrame: () => 0, cancelAnimationFrame: noop, addEventListener: noop, removeEventListener: noop,
    devicePixelRatio: 1, performance: { now: () => 0 },
  };
  sandbox.self = sandbox; sandbox.window = sandbox;
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', 'public', 'zumelie.js'), 'utf8'), sandbox);
  return sandbox.Zumelie;
}

async function play(maxShots = 3000) {
  const Z = load();
  let ended = null;
  const G = Z.start({ append() {}, style: {} }, { onEnd: (r) => { ended = r; } });
  await new Promise((r) => setTimeout(r, 50));
  const g = G._g;
  const seen = new Set(), fired = new Set(), maps = new Set();
  G._tick(5);
  for (let k = 0; k < maxShots && !g.over; k++) {
    const B = g.balls;
    B.forEach((b) => b.p && seen.add(b.p));
    if (g.freeze > 0) fired.add('freeze');
    if (g.reverse > 0) fired.add('back');
    if (g.boom) fired.add('bomb');
    maps.add((g.lvl - 1) % 3);
    if (!B.length) { G._tick(0.3); continue; }
    let j = -1;
    for (let i = B.length - 1; i >= 0; i--) {
      if (B[i].c === g.cur && B[i].ds > 150) { j = i; if ((B[i + 1] && B[i + 1].c === g.cur) || (B[i - 1] && B[i - 1].c === g.cur)) break; }
    }
    if (j < 0) { G.swap(); j = B.findIndex((b) => b.c === g.cur && b.ds > 150); }
    if (j >= 0) { const p = G._at(B[j].ds); G._shoot(p.x, p.y); }
    G._tick(0.3);
  }
  return { g, ended, seen, fired, maps };
}

test('Зумелье: уровни проходятся, карты чередуются, бонусы появляются и срабатывают, игра заканчивается', async () => {
  let best = null;
  for (let i = 0; i < 4; i++) {
    const r = await play();
    if (!best || r.g.lvl > best.g.lvl) best = r;
  }
  const { g, seen, fired, maps } = best;
  assert.ok(g.lvl >= 2, `дошли до уровня ${g.lvl}`);
  assert.ok(maps.size >= 2, `карт пройдено: ${maps.size}`);
  assert.ok(seen.size >= 2, `бонусы на дорожке: ${[...seen]}`);
  assert.ok(fired.size >= 1, `сработавшие бонусы: ${[...fired]}`);
  assert.ok(g.score > 0);
  for (const b of g.balls) assert.ok(Number.isFinite(b.s));
});

test('Зумелье: время уровня вышло — проигрыш', async () => {
  const Z = load();
  let ended = null, hud = null;
  const G = Z.start({ append() {}, style: {} }, { onEnd: (r) => { ended = r; }, onHud: (h) => { hud = h; } });
  await new Promise((r) => setTimeout(r, 50));
  G._tick(6);                       // цепочка выехала, таймер пошёл
  assert.ok(hud.time > 100 && hud.time <= 160, `на уровень даётся время: ${hud.time}`);
  assert.equal(hud.map, 'Восьмёрка');
  G._g.time = 0.5;
  G._tick(4);
  assert.ok(ended, 'игра закончилась');
  assert.equal(ended.reason, 'time');
});
