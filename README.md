# 500Music

Pick an album to start from and a tree of connected records grows from it. Dig from any record in the tree to start again from there, with everything you went through as context.

**Open the site: https://d6niel.github.io/500Music/**

A static page with no server and no build step. It runs entirely in the visitor's browser.

- Connections, discographies, covers and previews: Deezer
- Scores, genres and descriptions: Wikipedia and Wikidata

## Tests

The parts of the engine that read Wikipedia text are tested offline against saved pages in `test/esempi/`. Needs Node 22 or later, nothing to install:

    npm test

They also run on GitHub on every push.
