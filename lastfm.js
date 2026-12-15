/* Last.fm: similar artists and listener counts. Off without a key. */
const LastFM = (() => {
  const CACHE = 'roots-lastfm', TTL = 7 * 864e5;   // their terms: temporary cache only
  let store = {};
  try { store = JSON.parse(localStorage.getItem(CACHE)) || {}; } catch {}
  let queue = Promise.resolve(), saving = 0;
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const on = () => !!window.LASTFM_KEY;

  // one request at a time, at most two a second
  function request(params) {
    const job = queue.then(async () => {
      const r = await fetch('https://ws.audioscrobbler.com/2.0/?' + new URLSearchParams({ ...params, autocorrect: 1, api_key: window.LASTFM_KEY, format: 'json' }), { signal: AbortSignal.timeout(10000) });
      const d = await r.json();
      if (d.error) throw new Error(d.message);
      return d;
    });
    queue = job.catch(() => {}).then(() => wait(500));
    return job;
  }
  async function kept(key, make) {
    if (!on()) return null;
    const hit = store[key];
    if (hit && Date.now() - hit[0] < TTL) return hit[1];
    const v = await make();
    store[key] = [Date.now(), v];
    clearTimeout(saving);
    saving = setTimeout(() => {
      store = Object.fromEntries(Object.entries(store).filter(x => Date.now() - x[1][0] < TTL));
      try { localStorage.setItem(CACHE, JSON.stringify(store)); } catch { store = {}; localStorage.removeItem(CACHE); }
    }, 1000);
    return v;
  }
  const list = x => Array.isArray(x) ? x : x ? [x] : [];

  return {
    on,
    similar: artist => kept('s|' + artist, async () => list((await request({ method: 'artist.getSimilar', artist, limit: 30 })).similarartists?.artist).map(a => [a.name, +a.match || 0])),
    artist: artist => kept('a|' + artist, async () => {
      const a = (await request({ method: 'artist.getInfo', artist })).artist;
      return { listeners: +a?.stats?.listeners || 0, url: a?.url || '' };
    }),
    album: (artist, album) => kept('b|' + artist + '|' + album, async () => {
      const a = (await request({ method: 'album.getInfo', artist, album })).album;
      return { listeners: +a?.listeners || 0, url: a?.url || '' };
    }),
    // one call covers every track of the artist
    tracks: artist => kept('t|' + artist, async () => list((await request({ method: 'artist.getTopTracks', artist, limit: 300 })).toptracks?.track).map(t => [t.name, +t.listeners || 0])),
  };
})();
