# 500Music

Sito statico (GitHub Pages), niente server e niente build. Tutto gira nel browser di chi visita.

## Regole del progetto

- Sito neutro e pubblico: nessun artista, legame, genere o peso scelto a mano per un gusto preciso. Tutto viene dai dati letti al momento.
- L'obiettivo è far scoprire musica di nicchia: le cose famose si trovano altrove.
- Deve funzionare per qualsiasi album, non solo per i casi provati.
- Wikipedia serve solo per descrizione dell'album (copiata così com'è) e voti della critica, non per i collegamenti.
- Voti della critica (Wikipedia) e voti degli utenti (MusicBrainz) restano separati.
- Commenti e nomi nel codice in italiano, README in inglese.

- Tre tipi di partenza, tre righe nell'albero: album (più d'uno, solo col +), artista e genere (uno per riga, il nuovo sostituisce il vecchio). "dig from here" lascia l'elemento al suo posto e lo mette nella collection.
- Alberi di artisti e alberi di dischi non si mescolano mai: `grow()` in `engine.js` li fa crescere separati. Id: `al-`/`ar-` dischi, `pe-`/`pa-` artisti, `ge-` generi; nel grafo un genere è un numero negativo.

## Fonti

- Deezer (JSONP, 50 richieste ogni 5 s): ricerca, album, tracce, artisti correlati, radio. La coda in `engine.js` ne lascia partire 48 per finestra, subito e insieme: il tempo di una crescita a freddo (circa 25 s) è quasi tutto questo limite, quindi per andare più veloci bisogna fare meno richieste a Deezer. Una pagina artista Deezer può mescolare omonimi: `profile()` in `engine.js` lo controlla.
- MusicBrainz (al massimo 1 richiesta al secondo): generi di album e artisti, paese, voti degli utenti.
- Wikidata (SPARQL): generi degli artisti e scena per genere e paese. Ogni domanda parte insieme verso il servizio ufficiale e verso QLever (stessi dati, Università di Friburgo): vale la prima risposta. I sottogeneri si chiedono prima e si elencano uno per uno, altrimenti il servizio ufficiale non risponde in tempo.
- Wikipedia: voti della critica, descrizioni.
- iTunes: tracce e anteprime quando Deezer non ha l'album.

## Prove

`npm test` (Node 22+), offline. Per provare il motore su album veri serve un browser: `Engine.seed(idAlbumDeezer)` e poi `Engine.grow([seed])`.
