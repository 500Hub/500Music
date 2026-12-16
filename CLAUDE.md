# 500Music

Sito statico (GitHub Pages), niente server e niente build. Tutto gira nel browser di chi visita.

## Regole del progetto

- Sito neutro e pubblico: nessun artista, legame, genere o peso scelto a mano per un gusto preciso. Tutto viene dai dati letti al momento.
- L'obiettivo è far scoprire musica di nicchia: le cose famose si trovano altrove.
- Deve funzionare per qualsiasi album, non solo per i casi provati.
- Wikipedia serve solo per descrizione dell'album (copiata così com'è) e voti della critica, non per i collegamenti.
- Voti della critica (Wikipedia) e voti degli utenti (MusicBrainz) restano separati.
- Commenti e nomi nel codice in italiano, README in inglese.

## Fonti

- Deezer (JSONP, 50 richieste ogni 5 s): ricerca, album, tracce, artisti correlati, radio. Una pagina artista Deezer può mescolare omonimi: `profile()` in `engine.js` lo controlla.
- MusicBrainz (al massimo 1 richiesta al secondo): generi di album e artisti, paese, voti degli utenti.
- Wikidata (SPARQL): generi degli artisti e scena per genere e paese.
- Wikipedia: voti della critica, descrizioni.
- iTunes: tracce e anteprime quando Deezer non ha l'album.

## Prove

`npm test` (Node 22+), offline. Per provare il motore su album veri serve un browser: `Engine.seed(idAlbumDeezer)` e poi `Engine.grow([seed])`.
