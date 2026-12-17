# 500Music

Pick an album to start from and a tree of connected records grows from it. Dig from any record in the tree and it joins your collection where it is, glowing, and a new search grows from it with everything you went through as context.

The tree has three rows:

- **music**: albums. Albums searched with the + button are the only way to have more than one start in a row.
- **artists**: click an artist's name to start an artist tree. It links only to other artists, never to records, and the artist panel has a button that scrolls to their albums.
- **genres**: click a genre to start a tree of records of that genre, built from the artists Wikidata lists for it and its subgenres.

A new artist or genre start replaces the one in its row. Artist trees and album trees never mix.

Filters for genre, decade and score run a new search that only suggests what fits them. Tick "only in this tree" in the filter menu to filter the tree you already have instead. Ctrl (or Cmd) and the mouse wheel zoom the tree.

Everything is kept in collections: each collection has its own starts and its own tree. The collection name in the top bar opens them all, so you can switch, rename, delete or start a new one.

**Open the site: https://500hub.github.io/500Music/**

A static page with no server and no build step. It runs entirely in the visitor's browser.

## Where the data comes from

- **Deezer**: related artists, discographies, covers, track lists and 30-second previews.
- **iTunes**: track list and previews for an album that Deezer doesn't have.
- **MusicBrainz**: album and artist genres, the artist's country and user ratings.
- **Wikipedia**: critics' scores (outlet by outlet) and album descriptions.
- **Wikidata**: artists' genres, country and the year they started, and other artists of the same genres.

No API key is needed: every request goes straight from the browser to these public services.

## What the browser keeps

The site saves its state in the browser's `localStorage`, so nothing leaves your computer:

- your collections: for each one, the albums you started from, the artists you took out of the tree and the last tree it grew;
- a cache of answers from Deezer and Wikipedia, kept for three weeks so the next visit is faster.

A link with `#love=` followed by album ids (`a` and an id for an artist, `g` and a name for a genre) opens the site starting from those, so you can share where you started. The person who opens it can keep those albums as a collection of their own.

## Try it locally

Download or clone the repository and open `index.html` in a browser. There is nothing to install or build.

If your browser blocks something when the page is opened as a file, serve the folder instead and open http://localhost:8000:

```sh
python3 -m http.server 8000
```

A local copy keeps its own collections, separate from the ones saved on the published site.

## Files

- `index.html`: the page, the drawing of the tree and the player.
- `engine.js`: the engine that finds and ranks the records to suggest.
- `test/`: the tests, with saved Wikipedia pages in `test/esempi/`.

## Tests

The parts of the engine that read Wikipedia text are tested offline against saved pages in `test/esempi/`. Needs Node 22 or later, nothing to install:

    npm test

They also run on GitHub on every push.
