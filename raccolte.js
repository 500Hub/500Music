/* Le collection: ognuna ha i suoi album di partenza, i suoi "not for me" e il suo albero.
   Nel browser salva in localStorage; nelle prove riceve un finto archivio con getItem/setItem/removeItem. */
function creaRaccolte(mem) {
  const INDICE = '500music-raccolte', profilo = id => '500music-profilo-' + id, albero = id => '500music-albero-' + id;
  const leggi = k => { try { return JSON.parse(mem.getItem(k)); } catch { return null; } };
  const scrivi = (k, v) => { try { mem.setItem(k, typeof v === 'string' ? v : JSON.stringify(v)); return true; } catch { return false; } };

  // prima c'era un profilo solo: diventa la prima collection, albero compreso
  function migra() {
    if (leggi(INDICE)?.list) return;
    const vecchio = mem.getItem('500music-profilo');
    if (vecchio !== null) {
      if (!scrivi(profilo('c1'), vecchio)) return;   // senza posto non si tocca niente: ci si riprova la prossima volta
      // l'albero si sposta: prima si toglie, così c'è posto; se non entra torna dov'era
      const t = mem.getItem('500music-albero-en');
      if (t !== null) {
        mem.removeItem('500music-albero-en');
        if (!scrivi(albero('c1'), t)) scrivi('500music-albero-en', t);
      }
    }
    if (!scrivi(INDICE, { now: vecchio !== null ? 'c1' : null, list: vecchio !== null ? [{ id: 'c1', name: 'collection 1' }] : [] })) return;
    if (vecchio !== null) mem.removeItem('500music-profilo');
  }

  const indice = () => leggi(INDICE) || { now: null, list: [] };
  // un nome libero: collection 1, 2, 3…
  function nome(list) {
    let i = list.length + 1;
    while (list.some(c => c.name === 'collection ' + i)) i++;
    return 'collection ' + i;
  }

  return {
    migra,
    list: () => indice().list,
    now: () => { const x = indice(); return x.list.some(c => c.id === x.now) ? x.now : x.list[0]?.id || null; },
    nameOf: id => indice().list.find(c => c.id === id)?.name || '',
    load(id) {
      const p = leggi(profilo(id)) || {};
      return { seeds: p.seeds || [], no: p.no || [], tree: leggi(albero(id)) };
    },
    choose(id) { const x = indice(); x.now = id; scrivi(INDICE, x); },
    create() {
      const x = indice();
      let n = x.list.length + 1;
      while (x.list.some(c => c.id === 'c' + n)) n++;
      const c = { id: 'c' + n, name: nome(x.list) };
      x.list.push(c);
      x.now = c.id;
      scrivi(INDICE, x);
      return c.id;
    },
    rename(id, name) {
      const x = indice(), c = x.list.find(c => c.id === id);
      if (!c || !name.trim()) return;
      c.name = name.trim().slice(0, 60);
      scrivi(INDICE, x);
    },
    remove(id) {
      const x = indice();
      x.list = x.list.filter(c => c.id !== id);
      if (x.now === id) x.now = x.list[0]?.id || null;
      scrivi(INDICE, x);
      mem.removeItem(profilo(id));
      mem.removeItem(albero(id));
    },
    // il profilo è piccolo e conta; l'albero si può sempre ricrescere
    save(id, prof, tree) {
      scrivi(profilo(id), prof);
      if (scrivi(albero(id), tree)) return;
      // senza posto, si lasciano andare gli alberi delle altre collection: torneranno crescendo
      for (const c of indice().list) if (c.id !== id) mem.removeItem(albero(c.id));
      if (!scrivi(albero(id), tree)) mem.removeItem(albero(id));
    },
  };
}
if (typeof module !== 'undefined') module.exports = { creaRaccolte };
