// Prove delle collection: girano senza rete, con un finto localStorage.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { creaRaccolte } = require('../raccolte.js');

function archivio(dati = {}, posto = Infinity) {
  const m = new Map(Object.entries(dati));
  const usato = () => [...m.values()].reduce((a, v) => a + v.length, 0);
  return {
    m,
    getItem: k => (m.has(k) ? m.get(k) : null),
    setItem(k, v) {
      const prima = m.get(k);
      m.set(k, String(v));
      if (usato() > posto) { if (prima === undefined) m.delete(k); else m.set(k, prima); throw new Error('QuotaExceededError'); }
    },
    removeItem: k => m.delete(k),
  };
}
const profilo = JSON.stringify({ seeds: [{ alb: 1, title: 'A' }, { alb: 2, title: 'B' }], no: [{ dz: 9 }] });
const albero = JSON.stringify({ stamp: '1,2/9', nodes: [{ id: 'x', parent: 'al-1' }] });

test('il profilo salvato diventa la prima collection, albero compreso, senza perdere niente', () => {
  const a = archivio({ '500music-profilo': profilo, '500music-albero-en': albero, '500music-grafo-3': '{}' });
  const R = creaRaccolte(a);
  R.migra();
  assert.deepEqual(R.list(), [{ id: 'c1', name: 'collection 1' }]);
  assert.equal(R.now(), 'c1');
  const c = R.load('c1');
  assert.deepEqual(c.seeds, JSON.parse(profilo).seeds);
  assert.deepEqual(c.no, [{ dz: 9 }]);
  assert.deepEqual(c.tree, JSON.parse(albero));
  assert.equal(a.getItem('500music-profilo'), null);
  assert.equal(a.getItem('500music-albero-en'), null);
  assert.equal(a.getItem('500music-grafo-3'), '{}');   // la cache del motore non si tocca
  R.migra();   // una seconda volta non cambia niente
  assert.equal(R.list().length, 1);
});

test('senza niente di salvato non nasce nessuna collection', () => {
  const R = creaRaccolte(archivio());
  R.migra();
  assert.deepEqual(R.list(), []);
  assert.equal(R.now(), null);
});

test('se manca il posto per spostare il profilo, i dati vecchi restano dove sono', () => {
  const a = archivio({ '500music-profilo': profilo }, profilo.length + 10);
  creaRaccolte(a).migra();
  assert.equal(a.getItem('500music-profilo'), profilo);
});

test('crea, rinomina, cambia e cancella', () => {
  const R = creaRaccolte(archivio());
  const uno = R.create(), due = R.create();
  assert.deepEqual(R.list().map(c => c.name), ['collection 1', 'collection 2']);
  assert.equal(R.now(), due);
  R.save(uno, JSON.stringify({ seeds: [{ alb: 5 }], no: [] }), JSON.stringify({ stamp: '5/', nodes: [] }));
  R.save(due, JSON.stringify({ seeds: [{ alb: 6 }], no: [] }), JSON.stringify({ stamp: '6/', nodes: [] }));
  assert.deepEqual(R.load(uno).seeds, [{ alb: 5 }]);   // ognuna tiene i suoi album
  assert.deepEqual(R.load(due).seeds, [{ alb: 6 }]);
  R.choose(uno);
  assert.equal(R.now(), uno);
  R.rename(uno, '  notte  ');
  assert.equal(R.nameOf(uno), 'notte');
  R.rename(uno, '   ');   // un nome vuoto non vale
  assert.equal(R.nameOf(uno), 'notte');
  R.remove(uno);
  assert.equal(R.now(), due);
  assert.deepEqual(R.load(uno).seeds, []);
  const tre = R.create();   // id e nome nuovi, mai uguali a quelli rimasti
  assert.notEqual(tre, due);
  assert.equal(R.nameOf(tre), 'collection 3');
});

test('senza posto si lasciano andare gli alberi delle altre collection, mai i profili', () => {
  const a = archivio({}, 400);
  const R = creaRaccolte(a);
  const uno = R.create(), due = R.create();
  R.save(uno, '{"seeds":[1],"no":[]}', JSON.stringify({ stamp: 'a', nodes: 'x'.repeat(150) }));
  R.save(due, '{"seeds":[2],"no":[]}', JSON.stringify({ stamp: 'b', nodes: 'y'.repeat(150) }));
  assert.equal(R.load(uno).tree, null);
  assert.equal(R.load(due).tree.stamp, 'b');
  assert.deepEqual(R.load(uno).seeds, [1]);
});
