'use strict';
// Словарь «Словодела»: нарицательные существительные из OpenCorpora с частотностью FrequencyWords.
// Сам список — games/dictionary.txt (собирается scripts/build-dictionary.py, лицензия — games/DICTIONARY-LICENSE.md).
// Одна и та же база для игрока и для бота.
//
// На сервере файл читается с диска, в браузерной версии текст словаря кладётся в self.IGROTEKA_DICT при сборке.

function loadText() {
  try {
    const fs = require('fs');
    const path = require('path');
    return fs.readFileSync(path.join(__dirname, 'dictionary.txt'), 'utf8');
  } catch {
    return (typeof self !== 'undefined' && self.IGROTEKA_DICT) || '';
  }
}

// RANK — место слова по частоте (1 — самое частое, 0 — нет данных о частоте).
const RANK = new Map();
for (const line of loadText().split('\n')) {
  if (!line) continue;
  const sp = line.indexOf(' ');
  RANK.set(line.slice(0, sp).toUpperCase(), Number(line.slice(sp + 1)) || 0);
}

module.exports = {
  RANK,
  has: (w) => RANK.has(w.toUpperCase()),
  rank: (w) => RANK.get(w.toUpperCase()) ?? -1,
};
