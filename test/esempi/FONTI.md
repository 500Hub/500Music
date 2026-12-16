# Esempi di testo da Wikipedia

Wikitesto grezzo di pagine inglesi, salvato così com'era per provare `readPage` senza rete.
Testo di Wikipedia, licenza CC BY-SA 4.0.

| File | Pagina | Revisione |
|---|---|---|
| soundtracks-for-the-blind.wikitext | Soundtracks for the Blind | 1390948801 (11 dic 2026) |
| kid-a.wikitext | Kid A | 1390518380 (9 dic 2026) |
| remain-in-light.wikitext | Remain in Light | 1391180545 (12 dic 2026) |

Per riscaricare una pagina a una revisione precisa:

    curl -o test/esempi/kid-a.wikitext "https://en.wikipedia.org/w/index.php?oldid=1390518380&action=raw"
