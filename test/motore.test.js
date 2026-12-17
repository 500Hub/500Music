// Prove del motore sulle parti che leggono il testo di Wikipedia: girano senza rete.
// Lancia con: npm test   (oppure: node --test test/*.test.js)
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { caricaMotore, esempio } = require('./carica');

const Engine = caricaMotore();
// gli oggetti nati dentro il motore hanno un altro Object.prototype: li copiamo per confrontarli
const copia = x => JSON.parse(JSON.stringify(x));

/* ---------- grade: un voto scritto su Wikipedia ---------- */

test('grade legge il template {{Rating|n|max}}, con maiuscole o minuscole', () => {
  assert.deepEqual(copia(Engine.grade('{{Rating|4|5}}')), { text: '4/5', pct: 80 });
  assert.deepEqual(copia(Engine.grade('{{rating|3.5|4}}')), { text: '3.5/4', pct: 87.5 });
});

test('grade legge i voti scritti a mano, anche con note intorno', () => {
  const g = Engine.grade('9.1/10');
  assert.equal(g.text, '9.1/10');
  assert.ok(Math.abs(g.pct - 91) < 1e-9); // 9.1 / 10 * 100 in virgola mobile fa 90.99999999999999
  assert.deepEqual(copia(Engine.grade('4.5/5 <small>(2008)</small>')), { text: '4.5/5', pct: 90 });
  assert.deepEqual(copia(Engine.grade('80/100')), { text: '80/100', pct: 80 });
});

test('grade converte i voti a lettera in centesimi', () => {
  assert.deepEqual(copia(Engine.grade('A')), { text: 'A', pct: 95 });
  assert.deepEqual(copia(Engine.grade('B+')), { text: 'B+', pct: 85 });
  assert.deepEqual(copia(Engine.grade('A−')), { text: 'A−', pct: 90 }); // segno meno tipografico, come su Wikipedia
  assert.deepEqual(copia(Engine.grade('F')), { text: 'F', pct: 20 });
});

test('grade scarta ciò che non è un voto', () => {
  assert.equal(Engine.grade(''), null);
  assert.equal(Engine.grade('favorable'), null);
  assert.equal(Engine.grade('6/5'), null);   // sopra il massimo
  assert.equal(Engine.grade('3/0'), null);   // massimo zero
  assert.equal(Engine.grade('Album of the Year'), null);
});

/* ---------- genreName: nomi dei generi tutti nella stessa forma ---------- */

test('genreName mette le maiuscole e toglie "music"', () => {
  assert.equal(Engine.genreName('post-rock'), 'Post-Rock');
  assert.equal(Engine.genreName('experimental music'), 'Experimental');
  assert.equal(Engine.genreName('  art rock '), 'Art Rock');
});

test('genreName unisce i sinonimi', () => {
  assert.equal(Engine.genreName('Electronica'), 'Electronic');
  assert.equal(Engine.genreName('hip-hop music'), 'Hip Hop');
  assert.equal(Engine.genreName('synth-pop'), 'Synthpop');
  assert.equal(Engine.genreName('rhythm and blues'), 'R&B');
  assert.equal(Engine.genreName('contemporary R&B'), 'R&B');
  assert.equal(Engine.genreName('intelligent dance music'), 'IDM');
  assert.equal(Engine.genreName('postpunk'), 'Post-Punk');
  assert.equal(Engine.genreName("canzone d'autore"), 'Singer-Songwriter');
});

test('genreName rispetta le sigle e le lettere accentate', () => {
  assert.equal(Engine.genreName('idm'), 'IDM');
  assert.equal(Engine.genreName('edm'), 'EDM');
  assert.equal(Engine.genreName('música popular brasileira'), 'Música Popular Brasileira');
});

/* ---------- readPage: pagine vere di Wikipedia, salvate in test/esempi ---------- */

test('readPage, Soundtracks for the Blind: voti, generi in {{hlist}}, anno scritto a mano', () => {
  const d = copia(Engine.readPage(esempio('soundtracks-for-the-blind')));
  assert.equal(d.year, '1996');
  assert.deepEqual(d.genres, ['Post-Rock', 'Drone', 'Experimental', 'Avant-Garde']);
  assert.equal(d.reviews.length, 9);
  assert.deepEqual(d.reviews[0], { by: 'AllMusic', text: '4.5/5' });
  assert.deepEqual(d.reviews[8], { by: 'Sputnikmusic', text: '4.5/5' }); // "4.5/5 <small>(2008)</small>"
  assert.deepEqual(d.score, { value: 86, of: 9 });
  assert.match(d.box.artist, /Swans/);
});

test('readPage, Remain in Light: le lettere contano anche nella media', () => {
  const d = copia(Engine.readPage(esempio('remain-in-light')));
  assert.equal(d.year, '1980'); // da {{Start date|1980|10|8}}
  assert.equal(d.genres.length, 9);
  assert.deepEqual(d.genres.slice(0, 3), ['New Wave', 'Post-Punk', 'Funk Rock']);
  assert.equal(d.reviews.length, 10);
  assert.deepEqual(d.reviews.find(r => r.text === 'A'), { by: "Christgau's Record Guide", text: 'A' });
  assert.deepEqual(d.score, { value: 100, of: 10 });
});

test('readPage, Kid A: commenti nel campo genere, sinonimi, tutti e due i riquadri dei voti', () => {
  const d = copia(Engine.readPage(esempio('kid-a')));
  assert.equal(d.year, '2000');
  assert.deepEqual(d.genres, ['Electronic', 'Post-Rock', 'Art Rock', 'Experimental Rock', 'Ambient']);
  // la pagina ha due riquadri "Music ratings" (all'uscita e retrospettivo): contano tutti e due
  assert.equal(d.reviews.length, 18);
  assert.deepEqual(d.reviews[0], { by: 'Chicago Sun-Times', text: '3.5/4' });
  assert.deepEqual(d.reviews[3], { by: 'Melody Maker', text: '1.5/5' });
  assert.deepEqual(d.reviews[10], { by: 'AllMusic', text: '5/5' });
  assert.deepEqual(d.score, { value: 82, of: 18 });
});

test('readPage su una pagina vuota o senza riquadri non si rompe', () => {
  const d = copia(Engine.readPage(''));
  assert.deepEqual(d, { box: {}, score: null, reviews: [], genres: [] });
});

/* ---------- partenze che non sono album: generi ---------- */
test('genre: un genere di partenza ha un numero finto, negativo e sempre lo stesso', () => {
  const a = Engine.genre('dark ambient'), b = Engine.genre('Dark Ambient');
  assert.equal(a.kind, 'genre');
  assert.equal(a.genre, 'Dark Ambient');
  assert.equal(a.dz, b.dz);
  assert.ok(a.dz < 0);
  assert.notEqual(Engine.genre('Plugg').dz, a.dz);
});

/* ---------- filtri di una ricerca nuova ---------- */
test('fitsAlbum: voto minimo e decennio, con l\'anno di Wikipedia', () => {
  const w = { decades: ['199'], min: 80 };
  assert.equal(Engine.fitsAlbum(w, { dz: 1, wikiYear: '1997', score: { value: 85, of: 4 } }), true);
  assert.equal(Engine.fitsAlbum(w, { dz: 1, wikiYear: '2004', score: { value: 85, of: 4 } }), false);
  assert.equal(Engine.fitsAlbum(w, { dz: 1, wikiYear: '1997', score: { value: 70, of: 4 } }), false);
  // una recensione sola non fa media
  assert.equal(Engine.fitsAlbum(w, { dz: 1, wikiYear: '1997', score: { value: 90, of: 1 } }), false);
  // senza anno sicuro il decennio non si può dire
  assert.equal(Engine.fitsAlbum({ decades: ['199'] }, { dz: 1, date: '1995-01-01' }), false);
  assert.equal(Engine.fitsAlbum(null, { dz: 1 }), true);
});

/* ---------- plant: i dischi che passano i filtri sono sparsi ---------- */
test('plant, con i filtri: un disco senza anelli intermedi si attacca alla radice', () => {
  // 1 → 2 → 3: solo 3 passa i filtri, e 1 e 3 non sono legati direttamente
  const links = new Map([[1, new Map([[2, 1]])], [2, new Map([[1, 1], [3, 1]])], [3, new Map([[2, 1]])]]);
  const j = { links, taste: { like: () => .1 }, prize: () => 1, deep: () => 1 };
  assert.equal(Engine.plant(j, [1], [{ dz: 3, title: 'Tre' }], 5).length, 0);
  const loose = Engine.plant(j, [1], [{ dz: 3, title: 'Tre' }], 5, true);
  assert.deepEqual(copia(loose.map(c => [c.dz, c.up])), [[3, 1]]);
});
