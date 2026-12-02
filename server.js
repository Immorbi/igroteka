'use strict';
// Игротека — простой сервер без зависимостей: отдаёт страницы и передаёт ходы через Server-Sent Events.
// Сама логика комнат — в core.js (тот же файл работает в браузере в версии для GitHub Pages).
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const os = require('os');
const { createHub } = require('./core');

const PORT = Number(process.env.PORT) || 3000;
const PUBLIC = path.join(__dirname, 'public');
const GAMES = {
  tictactoe: require('./games/tictactoe'),
  connect4: require('./games/connect4'),
  battleship: require('./games/battleship'),
  words: require('./games/words'),
};
const ROOM_TTL = 30 * 24 * 3600 * 1000; // комната без игроков живёт месяц

// Комнаты сохраняются в файл, чтобы пережить перезапуск сервера. Включается только при обычном запуске (не в тестах).
const DATA_FILE = process.env.DATA_FILE || path.join(__dirname, 'data', 'rooms.json');
let persist = false, saveTimer = null;

const hub = createHub({
  games: GAMES,
  makeToken: () => crypto.randomBytes(16).toString('hex'),
  onChange: saveSoon,
});

function saveSoon() {
  if (!persist || saveTimer) return;
  saveTimer = setTimeout(saveNow, 400);
}

function saveNow() {
  saveTimer = null;
  try {
    fs.mkdirSync(path.dirname(DATA_FILE), { recursive: true });
    const tmp = DATA_FILE + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(hub.dump()));
    fs.renameSync(tmp, DATA_FILE); // запись целиком или никак — файл не побьётся при сбое
  } catch (e) { console.error('Не удалось сохранить комнаты:', e.message); }
}

function loadRooms() {
  let list;
  try { list = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8')); } catch { return; }
  console.log(`  Восстановлено комнат: ${hub.load(list)}`);
}

function lanUrls() {
  const out = [];
  for (const list of Object.values(os.networkInterfaces())) {
    for (const i of list || []) if (i.family === 'IPv4' && !i.internal) out.push(`http://${i.address}:${PORT}`);
  }
  return out;
}

function json(res, code, data) {
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(data));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let d = '';
    req.on('data', (c) => {
      d += c;
      if (d.length > 2e4) { reject(new Error('too big')); req.destroy(); }
    });
    req.on('end', () => { try { resolve(d ? JSON.parse(d) : {}); } catch { resolve({}); } });
    req.on('error', reject);
  });
}

async function api(req, res, url, p) {
  if (req.method === 'GET' && p[0] === 'info') return json(res, 200, { urls: lanUrls() });

  // обновления комнаты — поток Server-Sent Events
  if (req.method === 'GET' && p[0] === 'rooms' && p[2] === 'stream') {
    if (!hub.rooms.has(String(p[1]).toUpperCase())) return json(res, 404, { error: 'Комната не найдена. Возможно, она была удалена' });
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive' });
    res.write('retry: 2000\n\n');
    const send = (snap) => res.write(`data: ${JSON.stringify(snap)}\n\n`);
    send.ping = () => res.write(': ping\n\n');
    const unsubscribe = hub.subscribe(p[1], url.searchParams.get('token'), send);
    req.on('close', () => unsubscribe());
    return;
  }

  const body = req.method === 'POST' ? await readBody(req) : {};
  const { status, data } = hub.handle(req.method, p, body);
  return json(res, status, data);
}

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp',
};

function serveStatic(res, pathname) {
  let rel = decodeURIComponent(pathname);
  if (rel === '/') rel = '/index.html';
  // общие файлы с браузерной версией: логика комнат и сами игры
  let file;
  if (rel === '/core.js') file = path.join(__dirname, 'core.js');
  else if (/^\/games\/[a-z0-9]+\.js$/.test(rel)) file = path.join(__dirname, rel);
  else {
    file = path.join(PUBLIC, path.normalize(rel));
    if (!file.startsWith(PUBLIC + path.sep)) { res.writeHead(403); return res.end(); }
  }
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404); return res.end('Not found'); }
    // всегда сверять с сервером, чтобы правки сразу были видны
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
    res.end(data);
  });
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://local');
    const parts = url.pathname.split('/').filter(Boolean);
    if (parts[0] === 'api') return await api(req, res, url, parts.slice(1));
    serveStatic(res, url.pathname);
  } catch (e) {
    console.error(e);
    if (!res.headersSent) json(res, 500, { error: 'Ошибка сервера' });
  }
});

// Пинг для SSE и уборка старых комнат.
setInterval(() => {
  for (const room of hub.rooms.values()) for (const c of room.clients) c.send.ping?.();
  hub.sweep(ROOM_TTL);
}, 25000).unref();

if (require.main === module) {
  persist = true;
  loadRooms();
  // при остановке (Ctrl+C) успеваем дописать последние изменения
  for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => { if (saveTimer) { clearTimeout(saveTimer); saveNow(); } process.exit(0); });
  server.listen(PORT, '0.0.0.0', () => {
    console.log(`\n  Игротека запущена:  http://localhost:${PORT}`);
    for (const u of lanUrls()) console.log(`  Для друзей в той же Wi‑Fi сети:  ${u}`);
    console.log('');
  });
}

module.exports = { server, GAMES, hub };
