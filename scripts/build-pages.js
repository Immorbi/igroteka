#!/usr/bin/env node
'use strict';
// Собирает версию для GitHub Pages в папку dist/: те же страницы и картинки, но без сервера —
// комнаты живут прямо в браузере, играть можно с ботом. Логика (core.js) и игры (games/*.js)
// упаковываются в один файл bundle.js.
//
// Запуск:  node scripts/build-pages.js
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const OUT = path.join(ROOT, 'dist');

fs.rmSync(OUT, { recursive: true, force: true });
fs.cpSync(path.join(ROOT, 'public'), OUT, { recursive: true });

// Маленький загрузчик модулей в стиле Node (module.exports / require('./x')) для браузера.
const files = ['core', ...fs.readdirSync(path.join(ROOT, 'games')).filter((f) => f.endsWith('.js')).map((f) => 'games/' + f.slice(0, -3))];
const defs = files.map((name) => {
  const src = fs.readFileSync(path.join(ROOT, name + '.js'), 'utf8');
  return `${JSON.stringify(name)}: function (module, exports, require) {\n${src}\n}`;
}).join(',\n');

const dictText = fs.readFileSync(path.join(ROOT, 'games', 'dictionary.txt'), 'utf8');
const bundle = `// Собрано scripts/build-pages.js — не редактировать вручную.
// Словарь: OpenCorpora (CC BY-SA 3.0) + FrequencyWords (CC BY-SA 4.0), см. games/DICTIONARY-LICENSE.md
self.IGROTEKA_DICT = ${JSON.stringify(dictText)};
(function () {
  var defs = {
${defs}
  };
  var cache = {};
  function load(name) {
    if (cache[name]) return cache[name].exports;
    var module = { exports: {} };
    cache[name] = module;
    var dir = name.indexOf('/') >= 0 ? name.slice(0, name.lastIndexOf('/') + 1) : '';
    defs[name](module, module.exports, function (req) { return load(dir + req.replace(/^\\.\\//, '').replace(/\\.js$/, '')); });
    return module.exports;
  }
  self.IgrotekaCore = load('core');
  self.IGROTEKA_GAMES = {
    tictactoe: load('games/tictactoe'),
    connect4: load('games/connect4'),
    battleship: load('games/battleship'),
    words: load('games/words'),
  };
  self.IGROTEKA_STATIC = true;
})();
`;
fs.writeFileSync(path.join(OUT, 'bundle.js'), bundle);

const indexFile = path.join(OUT, 'index.html');
// метка версии: браузер и GitHub Pages не отдадут старые файлы после обновления
const ver = Date.now().toString(36);
const html = fs.readFileSync(indexFile, 'utf8')
  .replace('<script src="app.js"></script>', '<script src="bundle.js"></script>\n  <script src="app.js"></script>')
  .replace(/(href="style\.css|src="(?:app|bundle|zumelie)\.js)"/g, `$1?v=${ver}"`);
if (!html.includes('bundle.js')) throw new Error('В index.html не нашлось <script src="app.js">');
fs.writeFileSync(indexFile, html);
// фоновый поток «Словодела» тоже берёт свежие файлы
const bump = (file, from, to) => { const f = path.join(OUT, file); fs.writeFileSync(f, fs.readFileSync(f, 'utf8').split(from).join(to)); };
bump('words-worker.js', "importScripts('bundle.js')", `importScripts('bundle.js?v=${ver}')`);
bump('app.js', "'words-worker.js'", `'words-worker.js?v=${ver}'`);
fs.writeFileSync(path.join(OUT, '.nojekyll'), ''); // GitHub Pages не должен пропускать файлы как Jekyll
fs.copyFileSync(path.join(ROOT, 'games', 'DICTIONARY-LICENSE.md'), path.join(OUT, 'DICTIONARY-LICENSE.md')); // лицензия словаря рядом с ним

console.log('Готово: dist/ — версия для GitHub Pages');
