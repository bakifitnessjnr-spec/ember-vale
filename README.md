# Ember Vale

A small third-person 3D adventure that runs in the browser. Find three embers and light the beacon again.

**Play:** https://bakifitnessjnr-spec.github.io/ember-vale/

**Controls:** WASD to move, Shift to run, drag to look, E to interact. On a phone, left thumb moves and right thumb looks.

**Build:** `npm install`, then `node build.mjs`. The playable game is in `docs/`.

## Tools and models used

| Tool or model | What it did |
| --- | --- |
| Claude (Anthropic) | Wrote the code, level layout and story from the entrant's direction, tested the game and fixed bugs, and drafted the submission text and presentation |
| Cartesia voice, through Speko | Voiceover in the demo video |

The game itself contains no AI-generated art or audio. Its sounds are made in code.

**Libraries:** three.js, EZ-Tree, esbuild. Models and textures are credited in [docs/CREDITS.md](docs/CREDITS.md).
