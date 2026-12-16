// Carica engine.js in Node così com'è, senza modificarlo: il motore è uno script da browser
// che dichiara `const Engine`, quindi lo eseguiamo in un contesto a parte con un finto localStorage.
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function caricaMotore() {
  const codice = fs.readFileSync(path.join(__dirname, '..', 'engine.js'), 'utf8');
  const memoria = new Map();
  const contesto = {
    localStorage: {
      getItem: k => (memoria.has(k) ? memoria.get(k) : null),
      setItem: (k, v) => memoria.set(k, String(v)),
      removeItem: k => memoria.delete(k),
    },
    setTimeout, clearTimeout, console,
  };
  return vm.runInNewContext(codice + '\n;Engine', contesto, { filename: 'engine.js' });
}

const esempio = nome => fs.readFileSync(path.join(__dirname, 'esempi', nome + '.wikitext'), 'utf8');

module.exports = { caricaMotore, esempio };
