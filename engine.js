/* Il motore di 500Music: da un album di partenza a un albero di album da scoprire.

   1. Vicini      per ogni artista: i collegati di Deezer e gli artisti della sua radio.
   2. Scena       chi, su Wikidata, ha i generi di quel disco: prima stesso paese e stessi anni.
   3. Cammino     una passeggiata casuale con ritorno parte da ogni album di partenza. Chi viene
                  raggiunto da più strade, e da più partenze, sale. Chi è vicino a tutti scende.
   4. Generi      quelli di Wikidata, pesati per rarità: avere in comune "dark ambient" conta
                  più che avere in comune "rock".
   5. Profondità  si punta un po' sotto la popolarità di ciò da cui parti.
   6. Album       il più seguito dell'artista, corretto dal voto della critica.
   7. Albero      ogni disco si attacca a chi lo spiega meglio, sempre con un legame vero.
   8. Contesto    chi riparte da un disco in fondo a un ramo si porta dietro tutto l'albero: quel
                  disco pesa di più, poi la strada fatta per arrivarci, poi il resto.

   Tutto gira nel browser di chi visita: nessun server, nessuna chiave. */
const Engine = (() => {
  const P = {
    restart: .35, steps: 18,        // cammino
    hub: .4,                        // quanto pesa contro chi è vicino a tutti
    many: 1.5,                      // quanto vale piacere a più radici insieme
    rel: 1, genre: .3, deep: .9,   // pesi di vicinanza, generi, profondità
    below: 1,                       // quanto scendere sotto la tua popolarità media (log10 dei fan): il sito cerca la nicchia
    step: .35,                      // e quanto ancora a ogni passo verso destra
    ceil: 4.5,                      // e comunque non sopra i ~30.000 fan: da un disco famoso si scende alla nicchia
    dislike: .8,
    path: .45, fade: .7,            // contesto: chi ti ha portato lì, e quanto sbiadisce a ogni passo
    starts: .15, rest: .1,          // le altre partenze, e tutti gli altri rami insieme
  };

  /* ---------- testo ---------- */
  const norm = s => (s || '').normalize('NFKD').toLowerCase().replace(/&/g, 'and').replace(/[^\p{L}\p{N}]/gu, '');
  const bare = t => norm((t || '').replace(/\s*[([].*?[)\]]|\s+-\s+(EP|Single)$/gi, '')) || norm(t);
  const capital = g => g.toLowerCase().replace(/(^|[\s-])\p{L}/gu, c => c.toUpperCase()).replace(/\bEdm\b/, 'EDM').replace(/\bIdm\b/, 'IDM').replace(/\bR&b\b/, 'R&B');
  const SAME = { 'Hip-Hop': 'Hip Hop', 'Synth-Pop': 'Synthpop', 'Minimal': 'Minimalism', 'New Age': 'New-Age', 'Trap Music': 'Trap', 'Avant-Garde Music': 'Avant-Garde', 'Electronica': 'Electronic', 'Intelligent Dance Music': 'IDM', 'Electronic Dance Music': 'EDM', 'Contemporary R&B': 'R&B', 'Rhythm And Blues': 'R&B', 'Minimal Music': 'Minimalism', 'Minimalist Music': 'Minimalism', 'Postpunk': 'Post-Punk', 'Alternative Hip-Hop': 'Alternative Hip Hop', 'Canzone D\'autore': 'Singer-Songwriter', 'Italian Singer-Songwriter': 'Singer-Songwriter', 'Traditional Folk': 'Folk' };
  function genreName(raw) {
    const g = capital(raw.trim());
    return SAME[g] || SAME[g.replace(/ Music$/, '')] || g.replace(/ Music$/, '').replace(/Hip-Hop/, 'Hip Hop');
  }

  /* ---------- rete: una coda sola, sotto il limite di Deezer (50 ogni 5 secondi) ---------- */
  // Deezer conta le richieste degli ultimi 5 secondi: finché c'è posto partono subito, tutte insieme.
  // Gli ultimi posti restano ai clic di chi guarda, che così non aspettano mai il motore
  const MOST = 48, SPARE = 4, SPAN = 5200;
  const KEY = '500music-grafo-3', WEEKS = 3 * 7 * 864e5;
  let store = {};
  try { store = JSON.parse(localStorage.getItem(KEY)) || {}; } catch {}
  let saving = 0;
  function keep(key, v) {
    store[key] = [Date.now(), v];
    clearTimeout(saving);
    saving = setTimeout(() => {
      for (let i = 0; i < 6; i++) {
        try { return localStorage.setItem(KEY, JSON.stringify(store)); }
        catch { // pieno: via la metà più vecchia
          const old = Object.entries(store).sort((a, b) => a[1][0] - b[1][0]);
          store = Object.fromEntries(old.slice(Math.ceil(old.length / 2)));
        }
      }
    }, 800);
  }
  const held = key => store[key] && Date.now() - store[key][0] < WEEKS ? store[key][1] : undefined;
  const wait = ms => new Promise(r => setTimeout(r, ms));

  let calls = 0;
  function jsonp(url) {
    return new Promise((ok, no) => {
      const cb = 'cb' + ++calls, s = document.createElement('script');
      const end = (f, v) => { clearTimeout(t); window[cb] = () => {}; s.remove(); f(v); };
      const t = setTimeout(() => end(no, new Error('timeout')), 12000);
      window[cb] = d => d.error ? end(no, Object.assign(new Error(d.error.message), { code: d.error.code })) : end(ok, d);
      s.onerror = () => end(no, new Error('rete'));
      s.src = url + (url.includes('?') ? '&' : '?') + 'callback=' + cb;
      document.head.append(s);
    });
  }
  // due file: i clic di chi guarda passano davanti alle richieste del motore
  const lines = [[], []];
  const sent = [];
  let ticking = false;
  const turnAt = fast => new Promise(ok => {
    lines[fast ? 0 : 1].push(ok);
    if (ticking) return;
    ticking = true;
    (async () => {
      while (lines[0].length || lines[1].length) {
        const now = performance.now();
        while (sent.length && now - sent[0] >= SPAN) sent.shift();
        const room = (lines[0].length ? MOST : MOST - SPARE) - sent.length;
        // l'attesa è corta: un clic che arriva intanto trova subito il suo posto
        if (room <= 0) { await wait(Math.min(120, Math.max(5, sent[0] + SPAN - now))); continue; }
        sent.push(now);
        (lines[0].shift() || lines[1].shift())();
      }
      ticking = false;
    })();
  });
  let era = 0;   // cambia quando parte una crescita nuova: quella vecchia si ferma
  async function deezer(path, fast) {
    for (let i = 0; ; i++) {
      await turnAt(fast);
      try { return await jsonp('https://api.deezer.com/' + path + (path.includes('?') ? '&' : '?') + 'output=jsonp'); }
      catch (e) {
        // 4 = quota finita. Gli altri errori di Deezer non cambiano riprovando
        if (i >= 3 || (e.code && e.code !== 4)) throw e;
        await wait(1200 * (i + 1));
      }
    }
  }
  async function wiki(lang, params) {
    for (let i = 0; ; i++) {
      try {
        const r = await fetch(`https://${lang}.wikipedia.org/w/api.php?` + new URLSearchParams({ action: 'query', format: 'json', formatversion: 2, origin: '*', ...params }));
        if (!r.ok) throw new Error(r.status);
        return (await r.json()).query || {};
      } catch (e) { if (i >= 2) throw e; await wait(900 * (i + 1)); }
    }
  }
  const chunks = (a, n) => Array.from({ length: Math.ceil(a.length / n) }, (_, i) => a.slice(i * n, i * n + n));
  // pochi lavori alla volta, nell'ordine dato
  async function pool(list, n, job) {
    const out = [], mine = era; let i = 0;
    await Promise.all(Array.from({ length: Math.min(n, list.length) }, async () => { while (i < list.length) { if (mine !== era) throw new Error('superato'); const k = i++; out[k] = await job(list[k], k).catch(() => null); } }));
    return out;
  }

  /* ---------- 1. vicini ---------- */
  const people = new Map();   // id -> { id, name, fans }
  function meet(id, name, fans) {
    const a = people.get(id) || { id, name, fans: null };
    if (fans != null) a.fans = fans;
    people.set(id, a);
    return a;
  }
  async function relatedTo(id) {
    let v = held('r' + id);
    if (!v) {
      v = (await deezer(`artist/${id}/related?limit=50`)).data.map(a => [a.id, a.name, a.nb_fan]);
      keep('r' + id, v);
    }
    v.forEach(a => meet(...a));
    return v.map(a => a[0]);
  }
  async function radioOf(id) {
    let v = held('m' + id);
    if (!v) {
      const seen = new Map();
      for (const t of (await deezer(`artist/${id}/radio?limit=40`)).data) {
        const a = seen.get(t.artist.id) || [t.artist.id, t.artist.name, 0];
        a[2]++;
        seen.set(a[0], a);
      }
      v = [...seen.values()].filter(a => a[0] !== id);
      keep('m' + id, v);
    }
    v.forEach(a => meet(a[0], a[1]));
    return v.map(a => [a[0], a[2]]);
  }
  async function fansOf(id) {
    const a = people.get(id);
    if (a?.fans != null) return a.fans;
    let v = held('f' + id);
    if (!v) { const d = await deezer('artist/' + id); v = [d.name, d.nb_fan, d.picture_xl || '']; keep('f' + id, v); }
    meet(id, v[0], v[1]);
    return v[1];
  }
  // la foto dell'artista, per gli artisti nell'albero
  async function pictureOf(id) {
    let v = held('f' + id);
    if (!v || v.length < 3) { const d = await deezer('artist/' + id); v = [d.name, d.nb_fan, d.picture_xl || '']; keep('f' + id, v); }
    meet(id, v[0], v[1]);
    return v[2];
  }

  function Graph() {
    const out = new Map();   // da -> Map(a -> peso)
    const add = (a, b, w) => { if (a === b) return; if (!out.has(a)) out.set(a, new Map()); const m = out.get(a); m.set(b, (m.get(b) || 0) + w); };
    const g = {
      opened: new Set(), add,
      // solo: la pagina Deezer è di omonimi, i suoi "simili" non valgono
      async open(id, radio, solo) {
        if (g.opened.has(id)) return;
        g.opened.add(id);
        if (solo) return;
        const [rel, mix] = await Promise.all([relatedTo(id).catch(() => []), radio ? radioOf(id).catch(() => []) : []]);
        rel.forEach((b, i) => add(id, b, 1 - .6 * i / Math.max(rel.length, 1)));
        mix.forEach(([b, c]) => add(id, b, .4 * Math.sqrt(c)));
      },
      heard(r, id, scenes) {
        const near = new Set(), fake = new Set(scenes.filter(x => x[0] === r).map(x => x[1]));
        for (const a of out.get(r)?.keys() || []) if (!fake.has(a)) { near.add(a); for (const b of out.get(a)?.keys() || []) near.add(b); }
        const his = [...out.get(id)?.keys() || []], hit = his.filter(a => a === r || near.has(a)).length;
        return near.has(id) ? 1 : his.length ? Math.min(1, .1 + 4 * hit / his.length) : .2;
      },
      // il legame conta anche al contrario, la metà: se è reciproco vale di più
      weight: (a, b) => (out.get(a)?.get(b) || 0) + .5 * (out.get(b)?.get(a) || 0),
      links() {
        const all = new Map(), put = (a, b) => { if (!all.has(a)) all.set(a, new Map()); if (!all.get(a).has(b)) all.get(a).set(b, g.weight(a, b)); };
        for (const [a, m] of out) for (const b of m.keys()) { put(a, b); put(b, a); }
        return all;
      },
    };
    return g;
  }

  /* ---------- 2. cammino ---------- */
  function walk(links, start) {
    const ids = [...links.keys()], at = new Map(ids.map((id, i) => [id, i])), n = ids.length;
    const rows = ids.map(id => { const m = [...links.get(id)], t = m.reduce((s, x) => s + x[1], 0); return m.map(([b, w]) => [at.get(b), w / t]); });
    const r0 = new Float64Array(n);
    for (const [id, w] of start) if (at.has(id)) r0[at.get(id)] = w;
    let p = r0.slice();
    for (let s = 0; s < P.steps; s++) {
      const q = new Float64Array(n);
      for (let i = 0; i < n; i++) if (p[i]) for (const [j, w] of rows[i]) q[j] += p[i] * w;
      for (let i = 0; i < n; i++) q[i] = (1 - P.restart) * q[i] + P.restart * r0[i];
      p = q;
    }
    return new Map(ids.map((id, i) => [id, p[i]]));
  }
  // vicinanza a ogni radice, da 0 a 1, tolto il vantaggio di chi è vicino a tutti
  // una partenza può essere anche un gruppo di artisti; chi è in "mine" non fa da metro per gli altri
  function closeness(links, roots, mine = new Set(roots.flat())) {
    const all = walk(links, [...links.keys()].map(id => [id, 1 / links.size]));
    return roots.map(r => {
      const p = walk(links, [r].flat().map(id => [id, 1])), out = new Map();
      let top = 0;
      for (const [id, v] of p) { const x = v / all.get(id) ** P.hub; out.set(id, x); if (!mine.has(id)) top = Math.max(top, x); }
      for (const [id, x] of out) out.set(id, Math.min(1, x / (top || 1)));
      return out;
    });
  }
  function together(maps, id) {
    const v = maps.map(m => m.get(id) || 0), top = Math.max(0, ...v);
    return top + P.many * (v.reduce((a, b) => a + b, 0) - top);
  }

  /* ---------- 3. generi ---------- */
  // Wikidata si interroga in due posti insieme, il servizio ufficiale e QLever (Università di Friburgo, gli stessi dati):
  // vale la prima risposta buona, e se uno dei due è lento o fermo non se ne accorge nessuno
  const WIKIDATA = ['https://query.wikidata.org/sparql', 'https://qlever.cs.uni-freiburg.de/api/wikidata'];
  const PREFIXES = 'PREFIX wd: <http://www.wikidata.org/entity/> PREFIX wdt: <http://www.wikidata.org/prop/direct/> PREFIX wikibase: <http://wikiba.se/ontology#> PREFIX rdfs: <http://www.w3.org/2000/01/rdf-schema#> PREFIX skos: <http://www.w3.org/2004/02/skos/core#> ';
  async function sparql(q, ms = 12000) {
    const stop = new AbortController(), late = setTimeout(() => stop.abort(), ms);
    try {
      return await Promise.any(WIKIDATA.map(async url => {
        const r = await fetch(url, { method: 'POST', headers: { Accept: 'application/sparql-results+json', 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'query=' + encodeURIComponent(PREFIXES + q), signal: stop.signal });
        if (!r.ok) throw new Error(r.status);
        return (await r.json()).results.bindings;
      }));
    } finally { clearTimeout(late); stop.abort(); }
  }
  async function patient(job) {
    for (let i = 0; ; i++) try { return await job(); } catch (e) { if (i >= 1) throw e; await wait(1500); }
  }
  const ODD = /^(art|religious|popular|revolutionary song|vocal|traditional folk song|bard song|music|song|spoken word poetry|classical|instrumental|children's|film score|soundtrack)$/i;
  const facts = new Map();    // id -> { genres, since }
  const MUSIC = /\b(band|musician|singer|rapper|producer|composer|duo|trio|group|songwriter|DJ|musical|artist|guitarist|pianist|cellist|organist|project|collective)\b/i;
  async function learn(ids) {
    ids = ids.filter(id => id > 0);   // un genere di partenza non è un artista
    const unsure = new Set();
    const ask = async (pairs, byItem) => {
      await pool(chunks(pairs, 120), 3, async part => {
        const vals = part.map(([id, item]) => byItem ? `("${id}" wd:${item})` : `"${id}"`).join(' ');
        const rows = await patient(() => sparql(`SELECT ?dz (GROUP_CONCAT(DISTINCT ?gl;separator="|") AS ?g) (MIN(?y) AS ?since) WHERE { VALUES ${byItem ? '(?dz ?a)' : '?dz'} { ${vals} } ${byItem ? '' : '?a wdt:P2722 ?dz.'} OPTIONAL { ?a wdt:P136 ?gg. ?gg rdfs:label ?gl. FILTER(lang(?gl)="en") } OPTIONAL { { ?a wdt:P571 ?d } UNION { ?a wdt:P2031 ?d } BIND(YEAR(?d) AS ?y) } } GROUP BY ?dz`)).catch(() => null);
        // senza risposta non si sa: non va ricordato come "nessun genere"
        if (!rows) return part.forEach(x => unsure.add(x[0]));
        for (const r of rows) {
          const genres = [...new Set((r.g?.value || '').split('|').filter(Boolean).map(genreName))].filter(g => !ODD.test(g));
          const f = { genres, since: +r.since?.value || 0, sure: !byItem };
          if (genres.length || !byItem) { facts.set(+r.dz.value, f); keep('g' + r.dz.value, [f.genres, f.since, f.sure]); }
        }
      });
    };
    const need = ids.filter(id => {
      if (facts.has(id)) return false;
      const v = held('g' + id);
      if (v) facts.set(id, { genres: v[0], since: v[1], sure: v[2] });
      return !v;
    });
    if (!need.length) return;
    await ask(need.map(id => [id]));
    // chi non ha l'ID Deezer su Wikidata si cerca per nome, controllando che sia un musicista
    const lost = need.filter(id => !facts.get(id)?.genres.length && people.get(id)), want = new Map();
    for (const id of lost) for (const t of ['', ' (band)', ' (musician)', ' (singer)', ' (rapper)', ' (group)', ' (duo)']) want.set(people.get(id).name + t, id);
    const found = new Map();
    await pool(chunks([...want.keys()].filter(t => !/[|#<>[\]{}]/.test(t)), 50), 3, async titles => {
      const { pages = [], redirects = [], normalized = [] } = await wiki('en', { titles: titles.join('|'), redirects: 1, prop: 'pageprops|description', ppprop: 'wikibase_item' });
      const back = new Map();
      for (const t of titles) { let x = normalized.find(n => n.from === t)?.to || t; x = redirects.find(n => n.from === x)?.to || x; back.set(x, want.get(t)); }
      for (const p of pages) if (p.pageprops?.wikibase_item && MUSIC.test(p.description || '') && !/album|song|film/i.test(p.description)) {
        const id = back.get(p.title);
        if (id && norm(p.title.replace(/\s*\(.*$/, '')) === norm(people.get(id).name)) found.set(id, p.pageprops.wikibase_item);
      }
    });
    if (found.size) await ask([...found], true);
    for (const id of need) if (!facts.has(id) && !unsure.has(id)) { facts.set(id, { genres: [], since: 0 }); keep('g' + id, [[], 0, false]); }
  }

  // la scena di un disco: chi ha i suoi generi, prima dallo stesso paese e dagli stessi anni.
  // Lega l'albero a quell'album, non a tutta la carriera (né agli omonimi) dell'artista
  const WIDE = /^(rock|pop|jazz|hip hop|electronic|folk|classical|r&b|soul|blues|metal|alternative|alternative rock|indie rock|indie pop|dance|experimental|avant-garde|pop rock|hard rock|heavy metal|soft rock|rock and roll|edm|country|singer-songwriter|techno|downtempo)$/i;
  async function scene(s, prof = {}) {
    const all = [...new Set([...(s.genres || []), ...(prof.genres || [])])];
    let pick = all.filter(g => !WIDE.test(g)).slice(0, 5);
    const lands = prof.country ? [prof.country] : SPOKEN[prof.lang] || [];
    // solo generi larghi ("Hip Hop"): servono il paese o la lingua per dire qualcosa
    const wide = !pick.length;
    if (wide) pick = [...new Set([...all, ...(prof.broad || [])])].slice(0, 3);
    if (!pick.length || (wide && !lands.length)) return [];
    const key = 's2' + (s.alb || 'a' + s.dz);
    let v = held(key);
    if (!v) {
      // dal nome del genere al suo identificativo su Wikidata, con i sottogeneri: chi fa trap fa anche hip hop
      const names = pick.flatMap(g => [g.toLowerCase(), g.toLowerCase() + ' music']);
      const kinds = await sparql(`SELECT DISTINCT ?g ?top WHERE { VALUES ?nm { ${names.map(n => quote(n) + '@en').join(' ')} } ?top rdfs:label|skos:altLabel ?nm. ?top wdt:P31/wdt:P279* wd:Q188451. ?g wdt:P279* ?top. }`);
      if (!kinds.length) return [];
      // poi chi li suona. I generi vanno elencati uno per uno: chiesti insieme ai sottogeneri, Wikidata non risponde in tempo
      const id = x => 'wd:' + x.value.split('/').pop();
      const rows = await sparql(`SELECT ?a (SAMPLE(?d) AS ?dz) (SAMPLE(?l) AS ?name) (COUNT(DISTINCT ?top) AS ?k) (SAMPLE(?s) AS ?links) (MIN(?y) AS ?since) (GROUP_CONCAT(DISTINCT ?iso) AS ?from) WHERE { VALUES (?g ?top) { ${kinds.map(r => `(${id(r.g)} ${id(r.top)})`).join(' ')} } ?a wdt:P136 ?g; wdt:P2722 ?d; wikibase:sitelinks ?s; rdfs:label ?l. FILTER(lang(?l)="en") ${wide ? `VALUES ?iso { ${lands.map(quote).join(' ')} } ?c wdt:P297 ?iso. { ?a wdt:P495 ?c } UNION { ?a wdt:P27 ?c }` : 'OPTIONAL { { ?a wdt:P495 ?c } UNION { ?a wdt:P27 ?c } ?c wdt:P297 ?iso }'} OPTIONAL { { ?a wdt:P571 ?b } UNION { ?a wdt:P2031 ?b } BIND(YEAR(?b) AS ?y) } } GROUP BY ?a ORDER BY DESC(?k) DESC(?links) LIMIT 900`, 15000);
      const found = rows.map(r => ({ dz: +r.dz.value, name: r.name.value, k: +r.k.value, links: +r.links.value, since: +r.since?.value || 0, from: (r.from?.value || '').split(' ').filter(Boolean) }));
      const me = found.find(a => a.dz === s.dz) || { from: lands, since: prof.since || +(s.date || '').slice(0, 4) || 0 };
      const year = me.since || +(s.date || '').slice(0, 4) || 0;
      // stessi generi prima di tutto, poi stesso paese, poi stessi anni; a parità, chi è meno noto
      const worth = a => a.k + (a.from.some(c => me.from.includes(c)) ? 1.2 : 0) + (year && a.since ? .6 * Math.exp(-Math.abs(a.since - year) / 8) : 0) - .12 * Math.log(a.links + 1);
      v = found.filter(a => a.dz !== s.dz && norm(a.name) !== norm(s.artist)).sort((a, b) => worth(b) - worth(a)).slice(0, 24).map(a => [a.dz, a.name]);
      keep(key, v);
    }
    v.forEach(a => meet(a[0], a[1]));
    return v.map(a => a[0]);
  }

  // un genere come partenza: chi lo suona su Wikidata, quel genere prima dei suoi sottogeneri.
  // Metà sono i meno noti e portano alla nicchia, metà i più noti e legano la mappa degli ascoltatori
  async function members(s) {
    const key = 'gm' + norm(s.genre);
    let v = held(key);
    if (!v) {
      const g = s.genre.toLowerCase(), names = [g, g + ' music'];
      const kinds = await sparql(`SELECT DISTINCT ?g ?top WHERE { VALUES ?nm { ${names.map(n => quote(n) + '@en').join(' ')} } ?top rdfs:label|skos:altLabel ?nm. ?top wdt:P31/wdt:P279* wd:Q188451. ?g wdt:P279* ?top. } LIMIT 300`);
      if (!kinds.length) return [];
      // i generi vanno elencati uno per uno: chiesti insieme ai sottogeneri, Wikidata non risponde in tempo
      const id = x => 'wd:' + x.value.split('/').pop(), tops = new Set(kinds.map(r => r.top.value));
      const rows = await sparql(`SELECT ?a (SAMPLE(?d) AS ?dz) (SAMPLE(?l) AS ?name) (SAMPLE(?s) AS ?links) (SAMPLE(?g) AS ?kind) WHERE { VALUES ?g { ${[...new Set(kinds.map(r => id(r.g)))].join(' ')} } ?a wdt:P136 ?g; wdt:P2722 ?d; wikibase:sitelinks ?s; rdfs:label ?l. FILTER(lang(?l)="en") } GROUP BY ?a LIMIT 4000`, 15000);
      const found = rows.map(r => ({ dz: +r.dz.value, name: r.name.value, links: +r.links.value, exact: tops.has(r.kind.value) })).filter(a => a.dz > 0);
      const exact = found.filter(a => a.exact), use = (exact.length >= 12 ? exact : found).sort((a, b) => a.links - b.links);
      const half = Math.min(15, Math.ceil(use.length / 2)), out = [...use.slice(0, half), ...use.slice(half).slice(-15)];
      v = out.map(a => [a.dz, a.name]);
      if (v.length) keep(key, v);
    }
    v.forEach(a => meet(a[0], a[1]));
    return v.map(a => a[0]);
  }
  // un genere di partenza non ha una pagina Deezer: nel grafo è un nodo finto, con un numero negativo fisso
  const genreId = name => -1 - [...norm(name)].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 999999937, 7);
  function genre(name) {
    const g = genreName(name) || name;
    return { kind: 'genre', id: 'ge-' + norm(g), dz: genreId(g), genre: g, title: g, artist: '', cover: '', year: '', genres: [g], tags: [g], score: null, reviews: [], note: '' };
  }
  // un artista come partenza: i suoi generi da Wikidata; se no quelli del suo disco più ascoltato,
  // letti come per un album di partenza (MusicBrainz, poi Deezer). Quel disco serve anche a trovarne la scena
  async function artist(dz, name) {
    meet(dz, name);
    const [pic, shelf] = await Promise.all([pictureOf(dz).catch(() => ''), albumsOf(dz).catch(() => []), learn([dz]).catch(() => {})]);
    const me = people.get(dz)?.name || name, top = shelf?.[0];
    let all = facts.get(dz)?.genres || [];
    if (!all.length && top) {
      const p = await profile({ alb: top.alb, dz, artist: me, title: tidy(top.title) }).catch(() => ({}));
      all = p.genres?.length && !p.other ? p.genres : p.broad || [];
    }
    return { kind: 'artist', id: 'pe-' + dz, dz, artist: me, title: me, cover: pic, year: '', genres: all.slice(0, 5), tags: all, top: top?.alb || 0, score: null, reviews: [], note: '' };
  }

  // la grande famiglia di un genere, dalla gerarchia di Wikidata ("sottoclasse di", fino in cima): plugg sta nell'hip hop,
  // hyperpop nell'elettronica, nel pop e nella sperimentale. Un genere che Wikidata non conosce resta senza: ci pensa la pagina
  const FAMILY = { 'hip hop': ['Q11401'], pop: ['Q37073'], 'r&b and soul': ['Q45981', 'Q131272', 'Q850412'], rock: ['Q11399'], electronic: ['Q9778'],
    'classical and jazz': ['Q9730', 'Q8341'], folk: ['Q43343', 'Q205049'], experimental: ['Q1640319'], 'ambient and drone': ['Q193207', 'Q650316'] };
  async function families(names) {
    const out = new Map(), need = [], byQ = new Map(Object.entries(FAMILY).flatMap(([f, qs]) => qs.map(q => [q, f])));
    for (const g of new Set(names)) { const v = held('f' + g); if (v) out.set(g, v); else need.push(g); }
    await pool(chunks(need, 40), 2, async part => {
      const vals = part.flatMap(g => [...new Set([g, g.toLowerCase(), g.toLowerCase() + ' music'])].map(n => `(${quote(n)}@en ${quote(g)})`)).join(' ');
      // solo i generi arrivano a una di quelle cime per "sottoclasse di": chiedere anche "è un genere" rende la domanda troppo lenta.
      // Un nome può indicare più generi ("R&B"): vale il più noto, quello con più pagine Wikipedia
      const rows = await patient(() => sparql(`SELECT ?k ?g ?s (GROUP_CONCAT(DISTINCT STR(?top);separator=" ") AS ?t) WHERE { VALUES (?nm ?k) { ${vals} } ?g rdfs:label|skos:altLabel ?nm. VALUES ?top { ${[...byQ.keys()].map(q => 'wd:' + q).join(' ')} } ?g wdt:P279* ?top. ?g wikibase:sitelinks ?s. } GROUP BY ?k ?g ?s`)).catch(() => null);
      if (!rows) return;   // senza risposta non si sa: non si ricorda niente
      const best = new Map();
      for (const r of rows) {
        const x = { s: +r.s.value, t: r.t.value }, was = best.get(r.k.value);
        if (!was || x.s > was.s) best.set(r.k.value, x);
      }
      const got = new Map([...best].map(([k, x]) => [k, [...new Set(x.t.split(' ').map(u => byQ.get(u.split('/').pop())).filter(Boolean))]]));
      for (const g of part) { const v = got.get(g) || []; out.set(g, v); keep('f' + g, v); }
    });
    return out;
  }

  // un genere è fatto anche di parole: "ambient techno" somiglia ad "ambient" e a "techno"
  const parts = g => { const w = g.toLowerCase().split(/[\s-]+/).filter(x => x.length > 2 && x !== 'music' && x !== 'and'); return w.length > 1 ? [g, ...w.map(x => '~' + x)] : [g, '~' + w[0]]; };
  function Taste(ids, extra = new Map()) {
    const wrong = new Set(), of = id => extra.get(id) || (wrong.has(id) ? [] : facts.get(id)?.genres) || [], seen = new Map();
    const known = ids.filter(id => of(id).length);
    for (const id of known) for (const t of new Set(of(id).flatMap(parts))) seen.set(t, (seen.get(t) || 0) + 1);
    const rare = t => Math.log(1 + (known.length + 1) / ((seen.get(t) || 0) + 1));
    const unit = v => { const l = Math.hypot(...v.values()) || 1; for (const [k, x] of v) v.set(k, x / l); return v; };
    const own = new Map();
    for (const id of known) {
      const v = new Map();
      for (const t of of(id).flatMap(parts)) v.set(t, Math.max(v.get(t) || 0, rare(t) * (t[0] === '~' ? .6 : 1)));
      own.set(id, unit(v));
    }
    const dot = (a, b) => { let s = 0; for (const [k, x] of a) s += x * (b.get(k) || 0); return s; };
    return {
      rare, of, own,
      fits(genres, id) { const v = own.get(id); return !v || dot(unit(new Map(genres.flatMap(parts).map(t => [t, rare(t)]))), v) > .12; },
      // senza generi si prende in prestito la media dei vicini; solo per i calcoli, mai a schermo
      lend(links) {
        const around = id => {
          const v = new Map();
          for (const [b, w] of links.get(id)) if (of(b).length && own.has(b)) for (const [k, x] of own.get(b)) v.set(k, (v.get(k) || 0) + x * w);
          return v.size ? unit(v) : null;
        };
        // trovato solo per nome e senza niente in comune coi vicini: è un omonimo
        for (const id of ids) if (own.has(id) && !extra.has(id) && !facts.get(id)?.sure && links.get(id)) { const v = around(id); if (v && dot(v, own.get(id)) < .15) wrong.add(id); }
        for (const id of wrong) own.delete(id);
        for (const id of ids) if (!own.has(id) && links.get(id)) { const v = around(id); if (v) { v.lent = true; own.set(id, v); } }
      },
      like(a, b) {
        const x = own.get(a), y = own.get(b);
        if (!x || !y) return .3;
        return dot(x, y) * (x.lent || y.lent ? .85 : 1);
      },
    };
  }

  /* ---------- 5. album ---------- */
  const NOT_ALBUM = new RegExp('\\b(' + ['live', 'best of', 'the best', 'remix(es|ed)?', 'greatest', 'hits?', 'antholog(y|ie)', 'antologia', 'collection', 'collected', 'collezione', 'singles', 'soundtrack', 'ost', 'bbc', 'sessions?', 'instrumentals?', 'karaoke', 'demos?', 'b-sides', 'rarities', 'commentary', 'unplugged', 'very best', 'essentials?', 'definitive', 'ultimate', 'platinum', 'complete', 'box ?set', 'original album', 'playlist', 'nonstop', 'non stop', 'megamix', 'compilation', 'raccolta', 'success[io]', 'il meglio', 'mio meglio', 'i grandi', 'le pi[uù] belle', 'le canzoni', 'tutt[oi]', 'in concerto', 'dal vivo', 'en vivo', 'en concert', 'grandes [eé]xitos', 'the story', 'friends for', 'and friends', 'reworks?', 'revisited', 'tribute', 'acapellas?', 'slowed', 'sped up', '20 \\w+ \\w+'].join('|') + ')\\b|^tutto|& friends|nonstop|^gold$', 'i');
  async function albumsOf(id) {
    let v = held('a' + id);
    if (!v) {
      v = (await deezer(`artist/${id}/albums?limit=100`)).data.filter(x => x.record_type !== 'single' && x.record_type !== 'compile' && !NOT_ALBUM.test(x.title))
        .sort((a, b) => b.fans - a.fans).slice(0, 25).map(x => [x.id, x.title, x.cover_xl, x.fans, x.release_date, x.record_type]);
      keep('a' + id, v);
    }
    const seen = new Map();
    for (const [alb, title, cover, fans, date, type] of v) {
      const k = bare(title), x = seen.get(k);
      if (!x) seen.set(k, { alb, title, cover, fans, date, type, dz: id });
      // tra due edizioni resta il titolo più pulito, con la data più vecchia
      else { if (title.length < x.title.length) Object.assign(x, { alb, title, cover }); if (date && date < x.date) x.date = date; }
    }
    const all = [...seen.values()], full = all.filter(x => x.type === 'album');
    return (full.length ? full : all).slice(0, 7);
  }
  const tidy = t => t.replace(/\s*[([][^)\]]*(remaster|edition|deluxe|version|reissue|anniversary|expanded|explicit|bonus)[^)\]]*[)\]]/gi, '').replace(/\s+-\s+(EP|Single)$/i, '').trim() || t;
  const small = t => t.replace(/(?<=\S\s)(In|The|Of|And|To|A|An|For|On|At|By|With|From|Or|As|But|Into)(?=\s)/g, w => w.toLowerCase());

  /* ---------- Wikipedia: recensioni e generi ---------- */
  function template(text, name) {
    const m = name.exec(text);
    if (!m) return null;
    const bits = [];
    let depth = 0, cur = '';
    for (let i = m.index; i < text.length; i++) {
      const two = text.substr(i, 2);
      if (two === '{{' || two === '[[') { depth++; cur += two; i++; }
      else if (two === '}}' || two === ']]') { depth--; i++; if (!depth) break; cur += two; }
      else if (text[i] === '|' && depth === 1) { bits.push(cur); cur = ''; }
      else cur += text[i];
    }
    bits.push(cur);
    const out = {};
    for (const p of bits.slice(1)) {
      const k = p.indexOf('=');
      if (k > 0) out[p.slice(0, k).trim().toLowerCase()] = p.slice(k + 1).trim();
    }
    return out;
  }
  const unlink = s => s.replace(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, '$1');
  const plain = s => unlink(s || '').replace(/\{\{[^{}]*\}\}/g, '').replace(/<[^>]+>/g, ' ').replace(/'{2,}/g, '').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
  function grade(raw) {
    const m = raw.match(/\{\{\s*(?:rating|stars?)\s*\|\s*([\d.]+)\s*\|\s*(\d+)/i) || plain(raw).match(/([\d.]+)\s*\/\s*(\d+)/);
    if (m && +m[2] && +m[1] <= +m[2]) return { text: `${m[1]}/${m[2]}`, pct: m[1] / m[2] * 100 };
    // voti a lettera in centesimi: A+ 100, A 95, A− 90, B+ 85 … F 20
    const letter = plain(raw).match(/^([A-F])([+\-–−]?)$/);
    if (!letter) return null;
    const base = { A: 95, B: 80, C: 65, D: 50, E: 35, F: 20 }[letter[1]], sign = letter[2] === '+' ? 5 : letter[2] ? -5 : 0;
    return { text: letter[0], pct: letter[1] === 'F' ? 20 : base + sign };
  }
  function readPage(wt) {
    const text = wt.replace(/<!--[\s\S]*?-->/g, '').replace(/<ref[^>]*\/>/gi, '').replace(/<ref[\s\S]*?<\/ref>/gi, '');
    const box = template(text, /\{\{\s*infobox album/i) || {}, reviews = [];
    // tutti i riquadri di voti (spesso uno all'uscita e uno retrospettivo); un outlet conta una volta
    const boxes = [], RATE = /\{\{\s*(?:album|music) (?:ratings|reviews)/i;
    for (let rest = text, m; (m = RATE.exec(rest)); rest = rest.slice(m.index + m[0].length)) boxes.push(template(rest, RATE));
    for (const rate of boxes) for (let i = 1; i < 25; i++) {
      const g = rate[`rev${i}`] && grade(rate[`rev${i}score`] || ''), by = g && plain(rate[`rev${i}`]);
      if (g && !reviews.some(r => norm(r.by) === norm(by))) reviews.push({ by, ...g });
    }
    const mc = boxes.map(r => grade(r.mc || '')).find(Boolean), nums = reviews.filter(r => r.pct != null);
    const score = nums.length ? { value: Math.round(nums.reduce((a, r) => a + r.pct, 0) / nums.length), of: nums.length }
      : mc ? { value: Math.round(mc.pct), of: 0 } : null;
    const links = (box.genre || '').match(/\[\[[^\]]+\]\]/g) || [];
    return { box, score, reviews: reviews.map(({ by, text }) => ({ by, text })), genres: [...new Set(links.map(l => genreName(plain(l))))].filter(g => g.length < 32),
      year: (plain(box.released) + (box.released || '')).match(/\b(?:19|20)\d\d\b/)?.[0] };
  }
  // da Wikipedia solo voti e anno: i generi degli album vengono da MusicBrainz, Wikidata e Deezer
  const pack = d => ({ score: d.score, reviews: d.reviews, wikiYear: d.year });
  // tanti album in poche richieste: prima solo le descrizioni ("1996 studio album by Swans"), poi il testo
  async function criticise(list) {
    const todo = [], want = new Map();
    for (const x of list) {
      const v = held('w' + x.alb);
      if (v !== undefined) { if (v) Object.assign(x, v); continue; }
      todo.push(x);
      const t = tidy(x.title), a = people.get(x.dz)?.name || x.artist;
      for (const s of new Set([t, small(t)])) for (const e of x.type === 'ep' ? ['', ' (EP)', ` (${a} EP)`] : ['', ' (album)', ` (${a} album)`]) {
        const k = s + e;
        if (/[|#<>[\]{}]/.test(k)) continue;
        if (!want.has(k)) want.set(k, []);
        want.get(k).push([x, a]);
      }
    }
    const page = new Map();
    await pool(chunks([...want.keys()], 50), 8, async titles => {
      const { pages = [], redirects = [], normalized = [] } = await wiki('en', { titles: titles.join('|'), redirects: 1, prop: 'description|info' });
      const back = new Map();
      for (const t of titles) { let x = normalized.find(n => n.from === t)?.to || t; x = redirects.find(n => n.from === x)?.to || x; back.set(x, [...(back.get(x) || []), ...want.get(t)]); }
      for (const p of pages) for (const [x, a] of back.get(p.title) || [])
        if (/\b(album|EP|mixtape|extended play)\b/i.test(p.description || '') && norm(p.description).includes(norm(a))) {
          x.kind = /compilation|greatest|live album|box set|soundtrack|remix/i.test(p.description) ? 'no' : 'si';
          x.weight = p.length / 1000;
          page.set(x, p.title);
        }
    });
    // chi non c'è in inglese spesso c'è in italiano: ne bastano la conferma e l'anno
    const more = new Map();
    for (const x of todo) if (!page.has(x)) { const t = tidy(x.title), a = people.get(x.dz)?.name || x.artist; for (const k of [t, `${t} (album)`, `${t} (${a})`, small(t)]) if (!/[|#<>[\]{}]/.test(k)) more.set(k, [...(more.get(k) || []), [x, a]]); }
    await pool(chunks([...more.keys()], 50), 8, async titles => {
      const { pages = [], redirects = [], normalized = [] } = await wiki('it', { titles: titles.join('|'), redirects: 1, prop: 'description|info' });
      const back = new Map();
      for (const t of titles) { let x = normalized.find(n => n.from === t)?.to || t; x = redirects.find(n => n.from === x)?.to || x; back.set(x, [...(back.get(x) || []), ...more.get(t)]); }
      for (const p of pages) for (const [x, a] of back.get(p.title) || []) if (/\b(album|EP|mixtape|raccolta)\b/i.test(p.description || '') && norm(p.description).includes(norm(a))) {
        x.kind = /raccolta|dal vivo|live|colonna sonora|remix/i.test(p.description) ? 'no' : 'si';
        x.weight = p.length / 600;
        x.wikiYear ||= p.description.match(/\b(19|20)\d\d\b/)?.[0];
      }
    });
    // il testo intero serve solo per i tre più promettenti di ogni artista
    const open = new Set();
    for (const dz of new Set(todo.map(x => x.dz))) {
      const mine = todo.filter(x => x.dz === dz), top = Math.log(Math.max(...mine.map(x => x.fans || 0), 1) + 2);
      mine.filter(x => page.has(x) && x.kind !== 'no').sort((a, b) => worth(b, top) - worth(a, top)).slice(0, 3).forEach(x => open.add(page.get(x)));
    }
    await pool(chunks([...open], 12), 8, async titles => {
      const { pages = [] } = await wiki('en', { titles: titles.join('|'), prop: 'revisions', rvprop: 'content', rvslots: 'main' });
      for (const p of pages) {
        const d = readPage(p.revisions?.[0]?.slots?.main?.content || '');
        if (d.box.artist) for (const [x, t] of page) if (t === p.title) { Object.assign(x, pack(d)); x.read = true; }
      }
    });
    for (const x of todo) keep('w' + x.alb, x.read || x.kind ? { score: x.score, reviews: x.reviews, wikiYear: x.wikiYear, kind: x.kind, weight: x.weight, read: x.read } : null);
  }
  // una voce lunga su Wikipedia è il segno di un disco che conta
  const worth = (x, top) => Math.log((x.fans || 0) + 2) / top + (x.kind === 'si' ? .2 + .28 * Math.min(1.6, Math.log(1 + (x.weight || 0) / 4)) : 0) + (x.score && x.score.of !== 1 ? .5 * (x.score.value - 72) / 28 : 0);
  // l'album migliore tra i più seguiti, dopo aver controllato che sia proprio suo e che non sia una raccolta
  async function choose(list, taste) {
    const top = Math.log(Math.max(...list.map(x => x.fans), 1) + 2);
    for (const x of list.filter(x => x.kind !== 'no').sort((a, b) => worth(b, top) - worth(a, top))) {
      // omonimi: i generi del disco devono c'entrare qualcosa con l'artista o con i suoi vicini
      if (x.kind === 'si' && x.read) return x;   // Wikipedia ha già detto di chi è e che cos'è
      let v = held('d' + x.alb);
      if (!v) { const d = await deezer('album/' + x.alb); v = [d.artist.id, (d.contributors || []).map(c => c.id), d.nb_tracks, (d.genres?.data || []).map(g => g.name), d.duration]; keep('d' + x.alb, v); }
      const [who, all, tracks, genres, long] = v;
      if (who !== x.dz && !all.includes(x.dz)) continue;
      if (x.kind !== 'si' && (tracks > 26 || long > 6600)) continue;
      if (tracks < 3 && long < 1200) continue;
      x.broad = [...new Set(genres.map(g => BROAD[g] ?? g))].filter(Boolean);
      return x;
    }
    return null;
  }
  // i generi di Deezer sono larghi: si usano solo quando non c'è di meglio
  const BROAD = { 'Electro': 'Electronic', 'Rap/Hip Hop': 'Hip Hop', 'Alternative': 'Alternative', 'Films/Games': '', 'Kids': '', 'Classical': 'Classical', 'Singer & Songwriter': 'Singer-Songwriter', 'Techno/House': 'Techno', 'Chill Out/Trip-Hop/Lounge': 'Downtempo', 'Indie Pop/Folk': 'Indie Pop', 'Indie Rock/Rock pop': 'Indie Rock', 'International Pop': 'Pop', 'Metal': 'Metal', 'Film Scores': '', 'Dance': 'Dance' };

  /* ---------- 4. il disco di partenza: generi, lingua, paese, omonimi ---------- */
  // MusicBrainz chiede al massimo una richiesta al secondo
  let lastBrainz = 0, brainzLine = Promise.resolve();
  function brainz(path) {
    const go = brainzLine.then(async () => {
      for (let i = 0; ; i++) {
        await wait(Math.max(0, lastBrainz + 1100 - performance.now()));
        lastBrainz = performance.now();
        const r = await fetch('https://musicbrainz.org/ws/2/' + path + (path.includes('?') ? '&' : '?') + 'fmt=json', { signal: AbortSignal.timeout(12000) }).catch(e => e);
        if (r.ok) return r.json();
        if (i >= 2 || (r.status && r.status !== 503 && r.status !== 429)) throw new Error(r.status || r.message);
        await wait(600 * i);   // "occupato" capita spesso e passa subito: basta la pausa di sempre
      }
    });
    brainzLine = go.catch(() => {});
    return go;
  }
  const tags = list => (list || []).filter(g => g.count > 0).sort((a, b) => b.count - a.count).map(g => genreName(g.name)).filter(g => !ODD.test(g));
  const quote = s => '"' + s.replace(/["\\]/g, ' ') + '"';
  // il disco su MusicBrainz: i suoi generi, quelli dell'artista, paese, anno d'inizio, voti degli utenti
  // il disco su MusicBrainz, cercato per titolo e artista
  async function groupOf(artist, title) {
    const found = await brainz(`release-group?limit=8&query=${encodeURIComponent(`releasegroup:${quote(title)} AND artist:${quote(artist)}`)}`);
    const me = c => norm(c.name) === norm(artist) || norm(c.artist?.name) === norm(artist);
    const rg = found['release-groups']?.find(r => bare(r.title) === bare(title) && r['artist-credit']?.some(me));
    if (!rg) return null;
    const d = await brainz(`release-group/${rg.id}?inc=genres+ratings`);
    return { id: rg.id, who: rg['artist-credit'].find(me)?.artist?.id, genres: tags(d.genres),
      rating: d.rating?.['votes-count'] ? { value: Math.round(d.rating.value * 20), of: d.rating['votes-count'] } : null };
  }
  // i voti degli utenti di MusicBrainz, da 0 a 100: separati da quelli della critica
  async function users(n) {
    const p = held('p' + n.alb);
    if (p?.mb) return p.rating || null;
    let v = held('u' + n.alb);
    if (v === undefined) { v = (await groupOf(people.get(n.dz)?.name || n.artist, tidy(n.title)))?.rating || 0; keep('u' + n.alb, v); }
    return v || null;
  }
  async function brainzOf(s, title) {
    const out = { genres: [], mine: [], country: '', since: 0, rating: null, byLink: false };
    const rg = await groupOf(s.artist, title);
    let who = rg?.who;
    if (rg) Object.assign(out, { genres: rg.genres, mine: rg.genres, rating: rg.rating, mb: rg.id });
    // senza il disco, l'artista solo se MusicBrainz lo lega proprio a questa pagina Deezer
    if (!who) { who = (await brainz(`url?resource=${encodeURIComponent('https://www.deezer.com/artist/' + s.dz)}&inc=artist-rels`).catch(() => null))?.relations?.[0]?.artist?.id; out.byLink = !!who; }
    if (who) {
      const a = await brainz(`artist/${who}?inc=genres`);
      out.genres = [...new Set([...out.genres, ...tags(a.genres)])];
      out.country = a.country || a.area?.['iso-3166-1-codes']?.[0] || '';
      out.since = +(a['life-span']?.begin || '').slice(0, 4) || 0;
    }
    out.genres = out.genres.slice(0, 8);
    return out;
  }
  // la lingua dei titoli, dalle parole più comuni
  const WORDS = Object.fromEntries(Object.entries({
    it: 'il lo la gli le un una di del della dei che non per con sono mi ti ci ma come più quando io tu noi voi nel alla al se mai vita amore cuore notte sempre ancora quelli',
    es: 'el los las un una del que no por con soy mi te es pero como más cuando yo tú y en al se vida amor corazón noche siempre todo nada quiero',
    fr: 'le les un une du des que ne pas pour avec je tu nous vous est mais comme plus quand dans sur toi moi vie amour coeur nuit toujours',
    pt: 'o os as um uma do da que não por com sou eu você é mas como mais quando em no na meu minha vida amor coração noite sempre',
    de: 'der die das ein eine und nicht mit ich du wir ist aber wie mehr wenn von zu im auf dich mich liebe herz nacht immer',
    en: 'the a an of and to in is you i me my your we not for with on it be love heart night all what this that don\'t can\'t',
  }).map(([k, v]) => [k, new Set(v.split(' '))]));
  function language(titles) {
    const n = {};
    for (const w of titles.join(' ').toLowerCase().replace(/\(feat[^)]*\)|\[[^\]]*\]/g, ' ').split(/[^\p{L}']+/u)) for (const [k, set] of Object.entries(WORDS)) if (set.has(w)) n[k] = (n[k] || 0) + 1;
    const [a, b] = Object.entries(n).sort((x, y) => y[1] - x[1]);
    return a && a[1] >= 3 && a[1] >= 1.5 * (b?.[1] || 0) ? a[0] : '';
  }
  // dove si parla quella lingua (codici ISO). Inglese e Svizzera hanno troppe lingue o paesi per dire qualcosa
  const SPOKEN = { it: ['IT', 'SM'], es: ['ES', 'MX', 'AR', 'CO', 'CL', 'PE', 'VE', 'PR', 'CU', 'UY'], fr: ['FR', 'BE'], pt: ['BR', 'PT', 'AO'], de: ['DE', 'AT'] };
  // tutto quello che si sa del disco di partenza, senza Wikipedia
  async function profile(s) {
    let v = held('p' + s.alb);
    if (!v) {
      const [d, top] = await Promise.all([deezer('album/' + s.alb), deezer(`artist/${s.dz}/top?limit=50`).catch(() => ({ data: [] }))]);
      const lang = language([d.title, ...(d.tracks?.data || []).map(t => t.title)]), theirs = language(top.data.map(t => t.title));
      const inTop = top.data.some(t => t.album?.id === s.alb || bare(t.album?.title) === bare(d.title));
      const mb = await brainzOf(s, tidy(d.title)).catch(() => ({ genres: [], mine: [], country: '', since: 0, rating: null, failed: true }));
      // la pagina Deezer mescola omonimi, e i suoi "simili" sono di un altro artista, quando il disco
      // non è tra i suoi brani più ascoltati e non torna la lingua (o il paese che MusicBrainz lega a quella pagina)
      const away = lang && (theirs ? theirs !== lang : lang !== 'en' && !(mb.byLink && SPOKEN[lang]?.includes(mb.country)));
      const other = !inTop && top.data.length > 0 && !!away;
      // in quel caso l'artista trovato da MusicBrainz attraverso la pagina Deezer è l'omonimo
      if (other && mb.byLink) Object.assign(mb, { genres: mb.mine, country: '', since: 0 });
      delete mb.mine;
      v = { broad: [...new Set((d.genres?.data || []).map(g => BROAD[g.name] ?? g.name))].filter(Boolean), lang, other, ...mb };
      // se MusicBrainz non ha risposto si riprova la prossima volta
      if (!mb.failed) keep('p' + s.alb, v);
    }
    return v;
  }

  /* ---------- 6. albero ---------- */
  const JUNK = /^(various artists?|soundtrack|cast|karaoke|the karaoke|artisti vari|multi.?interpr)/i;
  const fame = id => Math.log10((people.get(id)?.fans ?? 800) + 10);

  // il contesto: gruppi di artisti col loro peso. La strada fatta, le altre partenze, il resto dell'albero
  function context(seeds, starts, rest, no) {
    const seen = new Set([...seeds.map(s => s.dz), ...no]), out = [], path = new Map();
    const fresh = list => [...new Set(list.map(n => n.dz))].filter(id => id > 0 && !seen.has(id));
    for (const s of seeds) (s.from || []).forEach((n, i) => path.set(n.dz, Math.max(path.get(n.dz) || 0, P.path * P.fade ** i)));
    for (const [id, w] of path) if (id > 0 && !seen.has(id)) { seen.add(id); out.push({ ids: [id], w }); }
    const others = fresh(starts);
    for (const id of others) { seen.add(id); out.push({ ids: [id], w: P.starts / Math.sqrt(others.length) }); }
    const far = fresh(rest);
    if (far.length) out.push({ ids: far, w: P.rest, crowd: true });
    return out;
  }

  function judge(g, roots, no, own, ctx = []) {
    const links = g.links(), taste = Taste([...links.keys()], own);
    taste.lend(links);
    // se di quel disco si conoscono i generi, i vicini dell'artista contano quanto gli somigliano
    for (const r of roots) if (own?.has(r) && links.has(r)) for (const [c, w] of links.get(r)) {
      const k = taste.own.has(c) ? .3 + 1.5 * taste.like(r, c) : .75;
      links.get(r).set(c, w * k);
      links.get(c).set(r, links.get(c).get(r) * k);
    }
    const mine = new Set([...roots, ...ctx.flatMap(c => c.ids)]);
    const near = closeness(links, roots, mine), side = closeness(links, ctx.map(c => c.ids), mine), far = no.filter(id => links.has(id)), bad = far.length ? closeness(links, far) : [];
    // radici e contesto insieme, ognuno col suo peso
    const anchors = [...roots.map((r, i) => ({ ids: [r], w: 1, near: near[i] })), ...ctx.map((c, i) => ({ ...c, near: side[i] }))], alone = anchors.filter(a => !a.crowd);
    const aim = alone.reduce((s, a) => s + a.w * fame(a.ids[0]), 0) / alone.reduce((s, a) => s + a.w, 0) - P.below;
    const goal = Math.min(aim, P.ceil);
    // di un gruppo contano i tre che somigliano di più: un albero vario non deve annacquarsi
    const alike = (ids, id) => { const v = ids.filter(x => taste.own.has(x)).map(x => taste.like(x, id)).sort((a, b) => b - a).slice(0, 3); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; };
    // somiglianza di genere con le radici più vicine; chi non ha generi noti resta neutro
    const kin = new Map();
    for (const id of links.keys()) if (taste.own.has(id)) {
      let w = 0, s = 0;
      for (const a of anchors) { const like = alike(a.ids, id); if (like == null) continue; const k = a.w * ((a.near.get(id) || 0) ** 2 + 1e-9); w += k; s += k * like; }
      if (w) kin.set(id, s / w);
    }
    const all = [...kin.values()], mid = all.reduce((a, b) => a + b, 0) / (all.length || 1), wide = Math.sqrt(all.reduce((a, b) => a + (b - mid) ** 2, 0) / (all.length || 1)) || 1;
    const prize = id => {
      const r = Math.max(0, together(near, id) + ctx.reduce((s, c, i) => s + c.w * (side[i].get(id) || 0), 0) - P.dislike * together(bad, id));
      const z = kin.has(id) ? Math.max(-2, Math.min(2, (kin.get(id) - mid) / wide)) : 0;
      return r ** P.rel * Math.exp(P.genre * z);
    };
    // quanto la fama di un artista è giusta a una certa distanza da te
    const deep = (id, depth) => {
      const d = fame(id) - (goal - P.step * (depth - 1));
      return 1 - P.deep + P.deep * Math.max(.02, Math.exp(-d * d / (2 * (d > 0 ? .6 : 1.1) ** 2)));
    };
    return { links, near, taste, prize, deep, known: alone.map(a => [a.ids[0], a.near]) };
  }
  // loose: con i filtri di una ricerca nuova, o sotto un genere, i dischi giusti sono sparsi e tra loro mancano gli anelli intermedi.
  // Allora un disco si può attaccare anche a chi gli somiglia nei generi, o alla sua radice, da cui il cammino è arrivato davvero.
  // true vale per tutte le radici; un Set solo per quelle radici
  function plant({ links, taste, prize, deep }, roots, pool, size, loose) {
    const tree = new Map(), titles = new Set(), out = [], kids = new Map(), weight = new Map();
    for (const r of roots) tree.set(r, { depth: 0, root: r });
    const value = new Map(pool.map(c => [c.dz, prize(c.dz) * (c.score && c.score.of !== 1 ? 1 + .35 * Math.max(-1, Math.min(1, (c.score.value - 74) / 26)) : 1)]));
    const left = new Map(pool.filter(c => !tree.has(c.dz)).map(c => [c.dz, c])), strongest = new Map();
    const room = d => d === 0 ? (roots.length < 3 ? 5 : 4) : d === 1 ? 3 : 2;
    const share = size / roots.length;   // quanto spetta a ogni radice
    while (out.length < size && left.size) {
      let best = null;
      for (const [p, at] of tree) {
        const mine = kids.get(p) || [];
        if (at.depth >= 5 || mine.length >= room(at.depth) || !links.has(p)) continue;
        if (!strongest.has(p)) strongest.set(p, Math.max(...links.get(p).values()));
        const free = loose === true || (loose instanceof Set && loose.has(at.root));
        for (const [c, w] of free ? [...left.keys()].map(c => [c, links.get(p).get(c) || 0]) : links.get(p)) {
          if (!left.has(c)) continue;
          if (!w && p !== at.root && taste.like(p, c) < .2) continue;
          const bond = w ? .55 * w / strongest.get(p) + .45 * Math.min(1, 1.5 * taste.like(p, c)) : p === at.root ? .2 : .45 * Math.min(1, 1.5 * taste.like(p, c));
          const crowd = mine.length ? 1 - .3 * Math.max(...mine.map(k => taste.like(k, c))) : 1;   // fratelli diversi tra loro
          const fair = 1 / (1 + 2 * Math.max(0, (weight.get(at.root) || 0) / share - .6));          // ogni radice cresce
          const v = value.get(c) * deep(c, at.depth + 1) * bond ** .8 * crowd * fair * .8 ** at.depth;
          if (!best || v > best.v) best = { v, p, c, at };
        }
      }
      if (!best) break;
      const { p, c, at } = best, title = left.get(c).title && bare(left.get(c).title);
      // lo stesso disco firmato da due artisti entra una volta sola
      if (title && titles.has(title)) { left.delete(c); continue; }
      titles.add(title);
      tree.set(c, { depth: at.depth + 1, root: at.root });
      kids.set(p, [...(kids.get(p) || []), c]);
      weight.set(at.root, (weight.get(at.root) || 0) + 1);
      out.push({ ...left.get(c), up: p, root: at.root });
      left.delete(c);
    }
    return out;
  }

  const list = a => a.length < 2 ? a[0] : a.slice(0, -1).join(', ') + (' and ') + a.at(-1);
  const heard = (dz, album, j) => [...new Set([...(album || []), ...j.taste.of(dz)])];
  // la nota dice perché è lì, e solo cose vere
  function why(c, { known, taste }, upAlbum) {
    const up = people.get(c.up).name, his = heard(c.up, upAlbum, { taste });
    // sotto un genere di partenza: quali dei suoi generi lo legano lì
    if (c.up < 0) { const g = heard(c.dz, [], { taste }).slice(0, 2); return g.length ? `From ${up.toLowerCase()}: ${list(g.map(x => x.toLowerCase()))}.` : `Close to ${up.toLowerCase()}.`; }
    const common = heard(c.dz, [], { taste }).filter(g => his.includes(g)).sort((a, b) => taste.rare(b) - taste.rare(a)).slice(0, 2);
    // si dice solo quando unisce due gusti lontani: tra artisti già vicini è ovvio
    const mine = known.find(k => k[0] === c.root)?.[1];
    const apart = (id, near) => (near.get(c.root) || 0) < .3 && (mine?.get(id) || 0) < .3;
    const from = known.filter(([id, near]) => id !== c.root && id !== c.up && near.get(c.dz) > .3 && apart(id, near)).map(k => people.get(k[0]).name).slice(0, 2);
    return (common.length ? `Like ${up}: ${list(common.map(x => x.toLowerCase()))}.` : `Close to ${up.replace(/\.$/, '')}.`) + (from.length ? ` You also get here from ${list(from)}.` : '');
  }
  function dress(c, j, upAlbum) {
    const f = { genres: j.taste.of(c.dz), since: facts.get(c.dz)?.since || 0 }, up = j.taste.of(c.up), all = f.genres.length ? [...f.genres].sort((a, b) => (up.includes(b) ? 5 : 0) + j.taste.rare(b) - (up.includes(a) ? 5 : 0) - j.taste.rare(a)) : c.broad || [], own = all.slice(0, 5);
    // le date di Deezer sono spesso ristampe: valgono solo per chi ha cominciato da poco
    const year = c.wikiYear || (f.since >= 2005 && c.date ? c.date.slice(0, 4) : '');
    const n = { id: 'ar-' + c.dz, alb: c.alb, dz: c.dz, artist: people.get(c.dz).name, title: tidy(c.title), cover: c.cover, year, genres: own, tags: all, score: c.score || null, reviews: c.reviews || [], read: !!c.read, up: c.up };
    n.note = why(c, j, upAlbum);
    return n;
  }

  // sotto un artista di partenza l'albero è di artisti, non di dischi
  function person(c, j) {
    const n = dress(c, j), a = people.get(c.dz);
    // "pa-": un artista nell'albero degli artisti; "ar-" è il disco di quell'artista nell'albero dei dischi
    return { id: 'pa-' + c.dz, kind: 'artist', dz: c.dz, artist: a.name, title: a.name, cover: a.pic || '', year: '', genres: n.genres, tags: n.tags, score: null, reviews: [], up: c.up, note: n.note };
  }
  // i filtri di una ricerca nuova: generi dell'artista, decennio e voto del disco
  const wanted = w => !!(w && (w.genres?.length || w.decades?.length || w.min));
  const fitsArtist = (w, taste, id) => !w?.genres?.length || taste.of(id).some(g => w.genres.includes(g));
  function fitsAlbum(w, x) {
    if (!w) return true;
    // le date di Deezer sono spesso ristampe: valgono solo per chi ha cominciato da poco, come sulla scheda
    const year = x.wikiYear || ((facts.get(x.dz)?.since || 0) >= 2005 && x.date ? x.date.slice(0, 4) : '');
    if (w.decades?.length && !w.decades.includes(year.slice(0, 3))) return false;
    return !w.min || (x.score && x.score.of !== 1 && x.score.value >= w.min);
  }

  // i migliori di ogni radice a turno: un gusto forte non deve mangiarsi gli altri
  function shortlist(j, skip, size, want) {
    const ids = [...j.links.keys()].filter(id => id > 0 && !skip.has(id) && !JUNK.test(people.get(id)?.name || 'various artists') && fitsArtist(want, j.taste, id))
      .map(id => [id, j.prize(id) * Math.max(j.deep(id, 1), j.deep(id, 3))]).sort((a, b) => b[1] - a[1]).map(x => x[0]);
    const turns = j.near.map(() => []), out = [];
    // "John Coltrane Quartet" è sempre John Coltrane
    const names = [...skip].map(id => norm(people.get(id)?.name || '')).filter(Boolean);
    const twin = (a, b) => a === b || (a.length > b.length ? a.includes(b) && b.length > 8 : b.includes(a) && a.length > 8);
    for (const id of ids) {
      const me = norm(people.get(id).name);
      if (me && names.some(n => twin(n, me))) continue;
      names.push(me);
      const v = j.near.map(m => m.get(id) || 0); turns[v.indexOf(Math.max(...v))].push(id); }
    for (let i = 0; out.length < size && turns.some(t => t[i]); i++) for (const t of turns) if (t[i]) out.push(t[i]);
    return out.slice(0, Math.ceil(size));
  }
  async function harvest(j, skip, size, say, want) {
    // con decennio o voto molti artisti non hanno un disco giusto: se ne guardano di più
    const more = want?.decades?.length || want?.min ? 2.5 : 1;
    await pool(shortlist(j, skip, size * 1.5 * more, want), 24, fansOf);
    const best = shortlist(j, skip, size * 1.6 * more, want).filter(id => (people.get(id).fans ?? 0) >= 25).slice(0, Math.ceil(size * 1.35 * more));
    say?.('bozza', best);
    let done = 0;
    const shelves = (await pool(best, 24, async id => { const a = await albumsOf(id); say?.('album', ++done, best.length); return a; })).filter(a => a?.length);
    say?.('voti');
    await criticise(shelves.flat()).catch(() => {});
    return (await pool(shelves.map(a => a.filter(x => fitsAlbum(want, x))).filter(a => a.length), 24, a => choose(a, j.taste))).filter(Boolean);
  }

  /* seeds: [{ dz, artist, from }], no: [dz]
     from: la strada che ha portato a quel disco, dal più vicino al più lontano
     starts, rest: le altre partenze e gli altri album già nell'albero. Danno contesto e non vengono riproposti */
  // alberi di dischi e alberi di artisti non si mescolano mai: crescono uno dopo l'altro, ognuno per conto suo
  async function grow(seeds, opts = {}) {
    const mine = ++era, persons = seeds.filter(s => s.kind === 'artist'), discs = seeds.filter(s => s.kind !== 'artist');
    if (!persons.length || !discs.length) return growOne(seeds, opts, mine, persons.length > 0);
    const a = await growOne(discs, opts, mine, false);
    const b = await growOne(persons, { ...opts, sketch: list => opts.sketch?.([...a.nodes, ...list]) }, mine, true);
    return { nodes: [...a.nodes, ...b.nodes], artists: a.artists + b.artists };
  }
  async function growOne(seeds, { no = [], starts = [], rest = [], say, sketch, size, want } = {}, mine, faces) {
    const roots = [...new Set(seeds.map(s => s.dz).filter(Boolean))], g = Graph(), own = new Map(), scenes = [], anchors = [];
    const live = () => { if (mine !== era) throw new Error('superato'); };
    // un albero di artisti non ha dischi: decennio e voto non lo riguardano, i generi sì
    if (faces && want) want = { genres: want.genres };
    if (!wanted(want)) want = null;
    // sotto un artista di partenza crescono artisti, non dischi
    const persons = new Set(faces ? roots : []);
    // le altre partenze e il resto dell'albero fanno da contesto solo se sono dello stesso tipo
    starts = starts.filter(n => (n.kind === 'artist') === faces);
    rest = rest.filter(n => (n.kind === 'artist') === faces);
    for (const s of seeds) if (s.dz) {
      meet(s.dz, s.kind === 'genre' ? s.genre : s.main || s.artist);
      // conta il disco che hai scelto, non tutta la carriera dell'artista
      if (s.genres?.length) own.set(s.dz, [...new Set([...(own.get(s.dz) || []), ...s.genres])]);
    }
    const ctx = context(seeds, starts, rest, no), near = ctx.filter(c => !c.crowd).flatMap(c => c.ids), far = ctx.filter(c => c.crowd).flatMap(c => c.ids);
    for (const n of [...seeds.flatMap(s => s.from || []), ...starts, ...rest]) if (n.dz) {
      meet(n.dz, n.main || n.artist);
      if (n.genres?.length && !own.has(n.dz) && !roots.includes(n.dz)) own.set(n.dz, n.genres);
    }
    size ||= Math.min(70, 30 + 8 * roots.length);
    // prima di tutto, che cosa sono davvero i dischi di partenza
    // di un artista si legge il suo disco più ascoltato
    const profs = new Map((await pool(seeds.filter(s => s.dz && (s.alb || s.top)), 3, async s => [s, await profile(s.alb ? s : { ...s, alb: s.top }).catch(() => ({}))])).filter(Boolean));
    const solo = new Set();
    for (const [s, p] of profs) {
      if (p.other) solo.add(s.dz);
      // i generi del disco, quando Wikipedia non li ha
      const mine = s.genres?.length ? s.genres : p.genres?.length ? p.genres : p.broad || [];
      if (mine.length && !own.has(s.dz)) own.set(s.dz, mine);
    }
    live();
    await Promise.all([
      pool([...roots, ...no], 16, id => g.open(id, true, solo.has(id) || id < 0)),
      pool([...near, ...far.slice(0, 24)], 16, id => g.open(id, false)),
      pool(seeds.filter(s => s.dz && s.kind !== 'genre'), 3, async s => (await scene(s, profs.get(s)).catch(() => [])).forEach((id, i) => { g.add(s.dz, id, 1.1 - .03 * i); if (!solo.has(s.dz)) scenes.push([s.dz, id, 1.1 - .03 * i]); })),
      // un genere si lega a chi lo suona
      pool(seeds.filter(s => s.kind === 'genre'), 2, async s => (await patient(() => members(s)).catch(() => [])).forEach((id, i) => { g.add(s.dz, id, 1.1 - .02 * i); anchors.push([s.dz, id]); })),
      pool([...roots, ...near].filter(id => id > 0), 16, fansOf),
    ]);
    // la fama di un genere è quella tipica di chi lo suona: da lì si scende verso la nicchia
    if (anchors.length) await pool([...new Set(anchors.map(a => a[1]))], 16, fansOf);
    for (const s of seeds) if (s.kind === 'genre') {
      const f = anchors.filter(a => a[0] === s.dz).map(a => people.get(a[1])?.fans).filter(x => x != null).sort((a, b) => a - b);
      meet(s.dz, s.genre, f.length ? f[Math.floor(f.length / 2)] : 800);
    }
    live();
    // si apre la mappa dove portano cammino e generi insieme, a due riprese
    // a tre riprese, e ogni volta più in basso: si aprono i vicini che somigliano e sono meno noti,
    // così anche da un disco famoso si arriva alla nicchia
    const rounds = [Math.min(26, 12 + 4 * roots.length), Math.min(22, 10 + 3 * roots.length), Math.min(18, 8 + 3 * roots.length)];
    for (const [i, n] of rounds.entries()) {
      say?.('artisti', g.links().size);
      await learn([...g.links().keys()]).catch(() => {});
      live();
      const j = judge(g, roots, no, own, ctx);
      const next = [...j.links.keys()].filter(id => !g.opened.has(id)).map(id => [id, j.prize(id) * j.deep(id, 2 + i) * (fitsArtist(want, j.taste, id) ? 1 : .35)]).sort((a, b) => b[1] - a[1]).slice(0, n).map(x => x[0]);
      // la radio di un artista porta a nomi più piccoli dei suoi "simili"
      await pool(next, 16, id => g.open(id, roots.length < 3 && (i > 0 || j.near.some(m => m.get(id) > .5))));
    }
    // stesso genere ma pubblico tutto diverso: chi arriva dalla scena deve avere anche una strada fra gli ascoltatori
    for (const [r, id, w] of scenes) g.add(r, id, w * (g.heard(r, id, scenes) - 1));
    say?.('artisti', g.links().size);
    await learn([...g.links().keys()]).catch(() => {});
    live();
    const j = judge(g, roots, no, own, ctx), skip = new Set([...roots, ...no, ...[...starts, ...rest].map(n => n.dz)]);
    const found = await harvest(j, skip, size, (step, a, b) => {
      if (step !== 'bozza') return say?.(step, a, b);
      // prima i nomi, poi le copertine
      sketch?.(plant(j, roots, a.map(dz => ({ dz })), size).map(c => ({ id: (faces ? 'pa-' : 'ar-') + c.dz, kind: faces ? 'artist' : undefined, dz: c.dz, up: c.up, artist: people.get(c.dz).name, title: people.get(c.dz).name, cover: '', year: '', genres: facts.get(c.dz)?.genres.slice(0, 5) || [], score: null, reviews: [], note: '', draft: true })));
    }, want);
    live();
    const planted = plant(j, roots, found, size, want ? true : new Set(seeds.filter(s => s.kind === 'genre').map(s => s.dz))), shown = planted.filter(c => persons.has(c.root)).map(c => c.dz);
    if (shown.length) await pool(shown, 24, async id => { people.get(id).pic = await pictureOf(id); });
    live();
    const nodes = planted.map(c => persons.has(c.root) ? person(c, j) : dress(c, j));
    return { nodes, artists: g.links().size };
  }

  async function seed(alb) {
    const d = await deezer('album/' + alb, true);
    const s = { alb: d.id, dz: d.artist.id, title: tidy(d.title), artist: d.artist.name, cover: d.cover_xl, fans: 0, date: d.release_date };
    meet(s.dz, s.artist);
    return polish(s);
  }
  // voti, generi e anno di un album scelto a mano
  async function polish(s) {
    meet(s.dz, s.main || s.artist);
    const [p] = await Promise.all([profile(s).catch(() => ({})), criticise([s]).catch(() => {}), learn([s.dz]).catch(() => {})]);
    // i generi del disco prima di quelli dell'artista; quelli dell'artista solo se è proprio lui
    const f = !p.other && facts.get(s.dz) || { genres: [], since: 0 };
    const genres = p.genres?.length ? p.genres.slice(0, 5) : f.genres.length ? f.genres.slice(0, 5) : p.broad || [];
    // tutti i generi, per i filtri: anche i sottogeneri che sulla scheda non stanno
    const tags = [...new Set([...genres, ...(p.genres || []), ...f.genres])];
    return { id: 'al-' + s.alb, alb: s.alb, dz: s.dz, artist: s.artist, title: s.title, cover: s.cover, year: s.wikiYear || (f.since >= 2005 && s.date ? s.date.slice(0, 4) : ''), genres, tags, score: s.score || null, reviews: s.reviews || [], users: p.rating || undefined, read: !!s.read, note: '' };
  }

  return { P, JUNK, grow, seed, polish, artist, genre, pictureOf, profile, language, users, deezer: path => deezer(path, true), jsonp, wiki, norm, bare, tidy, readPage, plain, genreName, people, facts, FAMILY, families,
    // per le prove
    Graph, closeness, together, judge, grade, learn, fansOf, pool, shortlist, scene, members, fitsAlbum, genreId, plant, name: (id, n) => meet(id, n), forget() { store = {}; localStorage.removeItem(KEY); } };
})();
