'use strict';
// Web Worker для бота «Словодела» в браузерной версии: поиск ходов идёт здесь, а не в основном потоке,
// поэтому интерфейс не подвисает, пока бот думает. Те же движок и словарь, что и на сервере (bundle.js).
importScripts('bundle.js');
const words = self.IGROTEKA_GAMES.words;
self.onmessage = (e) => {
  const { id, state, seat } = e.data;
  let move = null;
  try { move = words.bot(state, seat); } catch (err) { console.error(err); }
  self.postMessage({ id, move });
};
