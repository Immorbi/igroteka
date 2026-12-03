'use strict';
// «Зумелье» — одиночная игра на рекорд: цепочка шариков катится по лесной дорожке от арки к магическому кругу,
// лягушка в центре стреляет шариками. Три и больше одного цвета подряд исчезают. Дошли до круга — игра окончена.
//
// Мир — в пикселях картинки поля 1536×2752; дорожки — public/zm/path*.json (scripts/trace-zumelie-path.py).
(function () {
  const W = 1536, H = 2752;
  const D = 92;                          // диаметр шарика на дорожке
  // Карты идут по кругу: 1-я — «восьмёрка», 2-я — «змейка», 3-я — «мятная». У каждой своё поле, дорожка и место лягушки.
  const MAPS = [
    { name: 'Восьмёрка', field: 'zm/field.webp', path: 'zm/path.json', frog: { x: 765, y: 1370, w: 416 } },
    { name: 'Змейка', field: 'zm/field2.webp', path: 'zm/path2.json', frog: { x: 768, y: 1168, w: 320 } },
    { name: 'Мятная поляна', field: 'zm/field3.webp', path: 'zm/path3.json', frog: { x: 840, y: 1225, w: 320 } },
  ];
  let FROG = MAPS[0].frog;
  const COLORS = ['coral', 'gold', 'green', 'blue', 'lilac', 'pink'];
  const SHOT_SPEED = 2600;
  const BACK_SPEED = 900;                // откат половинки цепочки к шарику того же цвета
  const PUSH_SPEED = 1400;               // как быстро цепочка раздвигается под вставленный шарик

  const img = (src) => { const i = new Image(); i.src = src; return i; };
  const SPR = { frog: img('zm/frog.webp'), frogBack: img('zm/frog-back.webp') };
  for (const c of COLORS) SPR[c] = img(`zm/ball-${c}.webp`);
  let PATH = null;                       // дорожка текущей карты
  let MOUTH = { x: 0.5, y: 0, r: 0.08 }; // где на картинке лягушки рот (scripts/cut-zumelie.py), доли ширины
  const pathReady = Promise.all([
    ...MAPS.map((m) => fetch(m.path).then((r) => r.json()).then((p) => { m.pathData = p; })),
    fetch('zm/frog-mouth.json').then((r) => r.json()).then((m) => { MOUTH = m; }).catch(() => {}),
  ]);
  // точка рта относительно центра лягушки (в повёрнутой системе: рот смотрит вверх)
  const mouthAt = (fh) => ({ x: (MOUTH.x - 0.5) * FROG.w, y: -fh / 2 + MOUTH.y * FROG.w, d: 2 * MOUTH.r * FROG.w });

  // уровни: сколько шариков, сколько цветов, скорость
  const level = (n) => ({
    count: Math.min(42 + n * 8, 110),
    colors: Math.min(4 + Math.floor((n - 1) / 2), 6),
    speed: Math.min(52 + n * 7, 110),
    time: Math.max(90, 160 - (n - 1) * 10),   // секунд на уровень: не успел — проигрыш
  });

  function start(box, opts = {}) {
    const canvas = document.createElement('canvas');
    canvas.className = 'zm-canvas';
    canvas.setAttribute('aria-label', 'Поле: нажмите, чтобы выстрелить; нажмите на лягушку, чтобы поменять шарик');
    box.append(canvas);
    const ctx = canvas.getContext('2d');

    let L = 0;                            // длина дорожки
    const at = (s) => {                  // точка дорожки на расстоянии s от арки
      const P = PATH.points, k = Math.max(0, Math.min(P.length - 1.001, s / PATH.step));
      const i = Math.floor(k), t = k - i, a = P[i], b = P[i + 1];
      return { x: a[0] + (b[0] - a[0]) * t, y: a[1] + (b[1] - a[1]) * t, dx: b[0] - a[0], dy: b[1] - a[1] };
    };

    const g = {
      lvl: 1, score: 0, balls: [], toSpawn: 0, colors: 4, speed: 60, intro: true,
      shots: [], cur: null, next: null, aim: -Math.PI / 2, combo: 0, over: false, lost: false,
      cool: 0, banner: null, pops: [], sink: 0,
      freeze: 0, reverse: 0, spawned: 0,
    };
    // Бонусы: шарик со значком. Срабатывает, когда сам исчезает в тройке.
    //   bomb   — взрывает шарики вокруг;
    //   freeze — цепочка стоит 4 секунды;
    //   back   — цепочка 2,5 секунды катится назад.
    const POWERS = ['bomb', 'freeze', 'back'];
    const POWER_NAMES = { bomb: 'Бабах!', freeze: 'Заморозка!', back: 'Назад!' };
    const hud = () => opts.onHud?.({ score: g.score, level: g.lvl, time: Math.ceil(g.time), map: g.mapName });

    const pickColor = () => {
      const present = [...new Set(g.balls.map((b) => b.c))];
      const pool = present.length ? present : COLORS.slice(0, g.colors);
      return pool[Math.floor(Math.random() * pool.length)];
    };
    function newLevel(n) {
      const p = level(n);
      const map = MAPS[(n - 1) % MAPS.length];
      PATH = map.pathData; FROG = map.frog;
      L = (PATH.points.length - 1) * PATH.step;
      box.style.backgroundImage = `url(${map.field})`;
      Object.assign(g, { lvl: n, balls: [], toSpawn: p.count, colors: p.colors, speed: p.speed, intro: true, shots: [], combo: 0, freeze: 0, reverse: 0, spawned: 0, boom: null });
      g.cur = COLORS[Math.floor(Math.random() * g.colors)];
      g.next = COLORS[Math.floor(Math.random() * g.colors)];
      g.time = p.time; g.mapName = map.name;
      g.banner = { text: `Уровень ${n}`, sub: map.name, t: 2 };
      hud();
    }
    let lastSpawn = null;
    function spawn() {
      // похожие цвета идут кучками — так интереснее, чем совсем вразнобой
      const c = lastSpawn && Math.random() < 0.38 ? lastSpawn : COLORS[Math.floor(Math.random() * g.colors)];
      lastSpawn = c;
      const s = g.balls.length ? g.balls[0].s - D : 0;
      // примерно каждый 18-й шарик — бонус (но не в самом начале цепочки)
      const p = g.spawned > 6 && Math.random() < 0.055 ? POWERS[Math.floor(Math.random() * POWERS.length)] : null;
      g.balls.unshift({ c, s, ds: s, fly: 0, p });
      g.toSpawn--; g.spawned++;
    }

    const touching = (a, b) => b.s - a.s <= D + 0.5;

    // убрать 3+ одного цвета вокруг индекса i; возвращает, сколько убрано
    function matchAt(i) {
      const B = g.balls;
      if (i < 0 || i >= B.length) return 0;
      const c = B[i].c;
      let a = i, b = i;
      while (a > 0 && B[a - 1].c === c && touching(B[a - 1], B[a])) a--;
      while (b < B.length - 1 && B[b + 1].c === c && touching(B[b], B[b + 1])) b++;
      const n = b - a + 1;
      if (n < 3) return 0;
      const gone = B.slice(a, b + 1);
      for (const ball of gone) { const p = at(ball.ds); g.pops.push({ x: p.x, y: p.y, c: ball.c, t: 0 }); }
      const mid = (gone[0].s + gone[gone.length - 1].s) / 2;
      B.splice(a, n);
      for (const ball of gone) if (ball.p) power(ball.p, mid);
      g.combo++;
      const pts = n * 10 * g.combo + (n > 3 ? (n - 3) * 20 : 0);
      g.score += pts;
      const p = at(B[a]?.s ?? B[a - 1]?.s ?? 0);
      g.pops.push({ x: p.x, y: p.y - 60, text: g.combo > 1 ? `+${pts} ×${g.combo}` : `+${pts}`, t: 0 });
      hud();
      return n;
    }

    function power(kind, s0) {
      const p = at(s0);
      g.pops.push({ x: p.x, y: p.y - 130, text: POWER_NAMES[kind], t: 0, big: true });
      if (kind === 'freeze') g.freeze = 4;
      else if (kind === 'back') g.reverse = 2.5;
      else if (kind === 'bomb') {
        // всё в радиусе ~3 шариков по дорожке и рядом на поле
        const R = D * 3.2;
        const hit = g.balls.filter((b) => {
          if (Math.abs(b.s - s0) < R) return true;
          const q = at(b.ds);
          return (q.x - p.x) ** 2 + (q.y - p.y) ** 2 < R * R;
        });
        g.boom = { x: p.x, y: p.y, t: 0 };
        for (const b of hit) { const q = at(b.ds); g.pops.push({ x: q.x, y: q.y, c: b.c, t: 0 }); }
        g.balls = g.balls.filter((b) => !hit.includes(b));
        g.score += hit.length * 10;
        for (const b of hit) if (b.p && b.p !== 'bomb') power(b.p, s0);
      }
    }

    function insert(shot, j) {
      const B = g.balls, hit = B[j], p = at(hit.s);
      // спереди или сзади от шарика, в который попали
      const after = (shot.x - p.x) * p.dx + (shot.y - p.y) * p.dy > 0;
      const idx = after ? j + 1 : j;
      const s = after ? hit.s + D : hit.s;
      const ball = { c: shot.c, s, ds: s, fly: 1, fx: shot.x, fy: shot.y };
      B.splice(idx, 0, ball);
      for (let k = idx + 1; k < B.length && B[k].s < B[k - 1].s + D; k++) B[k].s = B[k - 1].s + D;
      if (!matchAt(idx)) g.combo = 0;
    }

    function update(dt) {
      if (g.over) return;
      g.cool -= dt;
      if (g.banner) { g.banner.t -= dt; if (g.banner.t <= 0) g.banner = null; }
      g.pops = g.pops.filter((p) => (p.t += dt) < (p.text ? 1 : 0.35));

      if (g.lost) {
        // проигрыш: цепочка утягивается в круг
        g.sink += dt;
        for (const b of g.balls) { b.s += 1800 * dt; b.ds = b.s; }
        g.balls = g.balls.filter((b) => b.s < L);
        if (!g.balls.length || g.sink > 2.5) { g.over = true; opts.onEnd?.({ score: g.score, level: g.lvl, reason: g.reason }); }
        return;
      }

      // таймер уровня: идёт, пока цепочка не выехала полностью и после; вышло время — проигрыш
      if (!g.intro) {
        const before = Math.ceil(g.time);
        g.time = Math.max(0, g.time - dt);
        if (Math.ceil(g.time) !== before) hud();
        if (g.time <= 0) { g.lost = true; g.reason = 'time'; g.banner = { text: 'Время вышло!', t: 2.5 }; return; }
      }

      const B = g.balls;
      while (g.toSpawn > 0 && (!B.length || B[0].s >= 0)) spawn();

      // первая половина пути — быстрый выезд из арки
      const head = B.length ? B[B.length - 1].s : 0;
      if (g.intro && (head > L * 0.3 || (g.toSpawn === 0 && !B.length))) g.intro = false;
      let v = g.intro ? 520 : g.speed;
      if (g.freeze > 0) { g.freeze -= dt; v = 0; }
      if (g.boom) { g.boom.t += dt; if (g.boom.t > 0.5) g.boom = null; }
      if (g.reverse > 0) {
        g.reverse -= dt;
        // вся цепочка катится назад, медленнее к концу отката
        const back = (120 + 200 * Math.min(1, g.reverse / 2.5)) * dt;
        for (const b of B) b.s -= back;
        v = 0;
      }
      if (B.length) {
        B[0].s += v * dt;
        // толкает только задняя половина: шарики за разрывом стоят, пока их не догонят
        for (let i = 1; i < B.length; i++) if (B[i].s < B[i - 1].s + D) B[i].s = B[i - 1].s + D;
      }
      // разрыв с одинаковыми цветами по краям — передняя половина откатывается назад
      for (let i = 1; i < B.length; i++) {
        if (B[i].s - B[i - 1].s > D + 0.5 && B[i].c === B[i - 1].c) {
          let e = i;
          while (e + 1 < B.length && touching(B[e], B[e + 1])) e++;
          const back = Math.min(BACK_SPEED * dt, B[i].s - (B[i - 1].s + D));
          for (let k = i; k <= e; k++) B[k].s -= back;
          if (B[i].s - B[i - 1].s <= D + 0.5) {
            B[i].s = B[i - 1].s + D;
            if (!matchAt(i)) g.combo = 0;
          }
          break;
        }
      }
      for (const b of B) {
        b.ds += Math.sign(b.s - b.ds) * Math.min(Math.abs(b.s - b.ds), PUSH_SPEED * dt);
        if (b.fly > 0) b.fly = Math.max(0, b.fly - dt * 8);
      }

      // выстрелы
      for (const sh of g.shots) {
        sh.x += sh.vx * dt; sh.y += sh.vy * dt;
        if (sh.x < -D || sh.y < -D || sh.x > W + D || sh.y > H + D) { sh.dead = true; g.combo = 0; continue; }
        for (let j = 0; j < B.length; j++) {
          if (B[j].ds < D * 0.4) continue;
          const p = at(B[j].ds);
          if ((p.x - sh.x) ** 2 + (p.y - sh.y) ** 2 < (D * 0.92) ** 2) { sh.dead = true; insert(sh, j); break; }
        }
      }
      g.shots = g.shots.filter((s) => !s.dead);

      // цвет кончился на дорожке — в руке его тоже больше не будет (и во рту, и на спине)
      if (B.length) {
        const present = new Set(B.map((b) => b.c));
        if (!present.has(g.cur)) g.cur = pickColor();
        if (!present.has(g.next)) g.next = pickColor();
      }
      if (B.length && B[B.length - 1].s >= L - D * 0.3) { g.lost = true; g.reason = 'hole'; return; }
      if (!B.length && g.toSpawn === 0 && !g.shots.length) {
        // уровень пройден: бонус за уровень и за оставшиеся секунды, дальше — следующая локация
        g.score += 100 * g.lvl + Math.ceil(g.time) * 5;
        hud();
        newLevel(g.lvl + 1);
      }
    }

    // ---------- рисование ----------
    let scale = 1;
    function resize() {
      const r = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      // getBoundingClientRect уже учитывает масштаб страницы (zoom у #app)
      canvas.width = Math.round(r.width * dpr);
      canvas.height = Math.round(r.height * dpr);
      scale = canvas.width / W;
    }
    const ball = (c, x, y, d, alpha = 1) => {
      ctx.globalAlpha = alpha;
      // картинка шарика (scripts/make-zumelie-balls.py): круг радиусом 0.44 с центром в 0.47, остальное — тень
      const k = d / 0.88;
      if (SPR[c].complete) ctx.drawImage(SPR[c], x - 0.47 * k, y - 0.47 * k, k, k);
      ctx.globalAlpha = 1;
    };
    // значки бонусов поверх шарика: светлый кружок с тёмным рисунком
    function icon(kind, x, y, a = 1) {
      const r = D * 0.25;
      ctx.save();
      ctx.globalAlpha = a;
      ctx.translate(x, y);
      ctx.fillStyle = '#F4DDAE'; ctx.strokeStyle = '#302824'; ctx.lineWidth = 6; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.lineWidth = 5;
      if (kind === 'bomb') {
        ctx.fillStyle = '#302824';
        ctx.beginPath(); ctx.arc(-2, 3, r * 0.55, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.moveTo(4, -6); ctx.quadraticCurveTo(10, -16, 16, -12); ctx.stroke();
        ctx.fillStyle = '#D97768'; ctx.beginPath(); ctx.arc(17, -13, 4, 0, Math.PI * 2); ctx.fill();
      } else if (kind === 'freeze') {
        ctx.strokeStyle = '#4f86a3';
        for (let i = 0; i < 3; i++) {
          ctx.rotate(Math.PI / 3);
          ctx.beginPath(); ctx.moveTo(0, -r * 0.7); ctx.lineTo(0, r * 0.7); ctx.stroke();
        }
      } else if (kind === 'back') {
        ctx.beginPath(); ctx.arc(0, 0, r * 0.52, -Math.PI * 0.15, Math.PI * 1.25); ctx.stroke();
        ctx.fillStyle = '#302824';
        ctx.beginPath(); ctx.moveTo(r * 0.62, -r * 0.48); ctx.lineTo(r * 0.68, r * 0.08); ctx.lineTo(r * 0.12, -r * 0.2); ctx.closePath(); ctx.fill();
      }
      ctx.restore();
    }

    function draw() {
      ctx.setTransform(scale, 0, 0, scale, 0, 0);
      ctx.clearRect(0, 0, W, H);
      // опасность: голова цепочки близко к кругу — круг светится
      const head = g.balls.length ? g.balls[g.balls.length - 1].s : 0;
      const danger = Math.max(0, (head - L * 0.75) / (L * 0.25));
      if (danger > 0) {
        const e = at(L), t = performance.now() / 300;
        ctx.fillStyle = `rgba(217, 119, 104, ${0.18 + danger * 0.3 * (0.6 + 0.4 * Math.sin(t))})`;
        ctx.beginPath(); ctx.arc(e.x, e.y, 190, 0, Math.PI * 2); ctx.fill();
      }
      for (const b of g.balls) {
        if (b.ds < 0) continue;
        let { x, y } = at(b.ds);
        if (b.fly > 0) { x += (b.fx - x) * b.fly; y += (b.fy - y) * b.fly; }
        const a = Math.min(1, b.ds / (D * 0.8));
        ball(b.c, x, y, D, a);
        if (b.p) icon(b.p, x, y, a);
        if (g.freeze > 0) { // иней на замороженных шариках
          ctx.globalAlpha = 0.45 * a * Math.min(1, g.freeze);
          ctx.fillStyle = '#e8f6ff';
          ctx.beginPath(); ctx.arc(x, y, D * 0.44, 0, Math.PI * 2); ctx.fill();
          ctx.globalAlpha = 1;
        }
      }
      if (g.boom) {
        const k = g.boom.t / 0.5;
        ctx.globalAlpha = 1 - k;
        ctx.fillStyle = '#E8BC5E';
        ctx.beginPath(); ctx.arc(g.boom.x, g.boom.y, D * (1 + k * 3.2), 0, Math.PI * 2); ctx.fill();
        ctx.globalAlpha = 1;
      }
      for (const p of g.pops) {
        if (p.text) {
          ctx.globalAlpha = 1 - p.t;
          ctx.font = `700 ${p.big ? 84 : 64}px Marmelad, sans-serif`;
          ctx.textAlign = 'center';
          ctx.lineWidth = 10; ctx.strokeStyle = '#302824'; ctx.fillStyle = '#F4DDAE';
          ctx.strokeText(p.text, p.x, p.y - p.t * 80); ctx.fillText(p.text, p.x, p.y - p.t * 80);
          ctx.globalAlpha = 1;
        } else ball(p.c, p.x, p.y, D * (1 + p.t * 1.5), 1 - p.t / 0.35);
      }
      for (const s of g.shots) ball(s.c, s.x, s.y, D);

      // лягушка, повёрнутая ртом к цели
      const fr = SPR.frog;
      if (fr.complete && fr.naturalWidth) {
        const k = FROG.w / fr.naturalWidth, fh = fr.naturalHeight * k;
        ctx.save();
        ctx.translate(FROG.x, FROG.y);
        ctx.rotate(g.aim + Math.PI / 2);
        const m = mouthAt(fh);
        if (SPR.frogBack.complete) ctx.drawImage(SPR.frogBack, -FROG.w / 2, -fh * 0.5, FROG.w, fh); // рот
        ball(g.cur || COLORS[0], m.x, m.y, m.d);   // шарик во рту всегда, голова прикрывает его снизу
        ctx.drawImage(fr, -FROG.w / 2, -fh * 0.5, FROG.w, fh);
        if (!g.lost && g.next) ball(g.next, 0, fh * 0.08, m.d * 0.6); // на спине — следующий
        ctx.restore();
      }
      if (g.banner) {
        ctx.globalAlpha = Math.min(1, g.banner.t * 2);
        ctx.font = '700 110px Marmelad, sans-serif';
        ctx.textAlign = 'center';
        ctx.lineWidth = 16; ctx.strokeStyle = '#302824'; ctx.fillStyle = '#F4DDAE';
        ctx.strokeText(g.banner.text, W / 2, FROG.y - 260); ctx.fillText(g.banner.text, W / 2, FROG.y - 260);
        if (g.banner.sub) {
          ctx.font = '700 70px Marmelad, sans-serif'; ctx.lineWidth = 12;
          ctx.strokeText(g.banner.sub, W / 2, FROG.y - 170); ctx.fillText(g.banner.sub, W / 2, FROG.y - 170);
        }
        ctx.globalAlpha = 1;
      }
    }

    // ---------- управление ----------
    const toWorld = (e) => {
      const r = canvas.getBoundingClientRect();
      return { x: (e.clientX - r.left) / r.width * W, y: (e.clientY - r.top) / r.height * H };
    };
    const aimAt = (p) => { g.aim = Math.atan2(p.y - FROG.y, p.x - FROG.x); };
    function swap() { if (g.cur && g.next) [g.cur, g.next] = [g.next, g.cur]; }
    function shoot() {
      if (g.over || g.lost || g.cool > 0 || g.shots.length >= 2 || !g.cur) return;
      const fr = SPR.frog, fh = fr.naturalHeight * (FROG.w / (fr.naturalWidth || 1));
      const dx = Math.cos(g.aim), dy = Math.sin(g.aim);
      const r0 = -mouthAt(fh).y;
      g.shots.push({ c: g.cur, x: FROG.x + dx * r0, y: FROG.y + dy * r0, vx: dx * SHOT_SPEED, vy: dy * SHOT_SPEED });
      g.cur = g.next;
      g.next = pickColor();
      // в руке только цвета, которые ещё есть на дорожке
      if (g.balls.length && !g.balls.some((b) => b.c === g.cur)) g.cur = pickColor();
      g.cool = 0.16;
    }
    const onFrog = (p) => (p.x - FROG.x) ** 2 + (p.y - FROG.y) ** 2 < (FROG.w * 0.42) ** 2;
    canvas.addEventListener('pointerdown', (e) => {
      const p = toWorld(e);
      if (onFrog(p)) { swap(); return; }
      aimAt(p);
      canvas.setPointerCapture?.(e.pointerId);
      canvas.dataset.down = '1';
    });
    canvas.addEventListener('pointermove', (e) => {
      if (e.pointerType === 'mouse' || canvas.dataset.down) aimAt(toWorld(e));
    });
    canvas.addEventListener('pointerup', (e) => {
      if (!canvas.dataset.down) return;
      delete canvas.dataset.down;
      aimAt(toWorld(e));
      shoot();
    });
    canvas.addEventListener('pointercancel', () => { delete canvas.dataset.down; });
    canvas.addEventListener('contextmenu', (e) => { e.preventDefault(); swap(); });
    const onKey = (e) => { if (e.code === 'Space') { e.preventDefault(); swap(); } };
    addEventListener('keydown', onKey);

    // ---------- цикл ----------
    let raf = 0, last = 0, stopped = false, paused = false;
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);
    function frame(t) {
      if (stopped) return;
      const dt = Math.min(0.05, (t - (last || t)) / 1000);
      last = t;
      if (!paused) update(dt);
      draw();
      raf = requestAnimationFrame(frame);
    }
    const onVis = () => { paused = document.hidden; last = 0; };
    document.addEventListener('visibilitychange', onVis);

    pathReady.then(() => {
      if (stopped) return;
      resize();
      newLevel(1);
      raf = requestAnimationFrame(frame);
    });

    return {
      stop() {
        stopped = true;
        cancelAnimationFrame(raf);
        ro.disconnect();
        removeEventListener('keydown', onKey);
        document.removeEventListener('visibilitychange', onVis);
      },
      swap,
      // для проверки в браузере (во вкладке без фокуса кадры не идут)
      _g: g,
      _tick(sec, step = 1 / 60) { for (let t = 0; t < sec; t += step) update(step); draw(); },
      _shoot(x, y) { aimAt({ x, y }); shoot(); },
      _at: (s) => at(s),
    };
  }

  self.Zumelie = { start, W, H };
})();
