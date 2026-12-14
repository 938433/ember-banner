[![make.fun](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600)
[![rank](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600/938433/ember-banner/rank.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600)
[![reward](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600/938433/ember-banner/reward.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600)# Ember Banner ⚑

A complete turn-based tactics campaign in the browser: four heroes, three
grid battle maps, and an ash-dark king waiting at the end. Every round, all
living units act once in speed order — read the turn-order rail, move along
the blue tiles, and strike the red-ringed targets.

**Play it:** open `game/index.html` in any modern browser, or serve the folder:

```sh
node serve.ts        # then open http://localhost:8080
```

No build step, no dependencies, no assets, no network requests. Every figure,
tile and banner is drawn on `<canvas>` and every sound is synthesized live
with WebAudio.

## How to play

1. **Read the queue** — units act fastest-first; the rail at top right shows
   the order, gold is acting now, faded has acted. On your hero's turn, click
   a **blue tile** to move, then a **red-ringed target** to strike — or strike
   first without moving. `U` takes a move back before you commit.
2. **Check the forecast** — hover a target to see damage, hit chance and the
   counterattack you would take. Terrain is already counted: forest and ruins
   soak damage, hills hit harder from above, walls block arrows and spells,
   lava burns, shrines mend.
3. **Spend abilities** (`Q`) — Branna's **Bulwark** (+4 DEF), Wren's
   **Piercing Shot** (range 4, ignores cover), Odile's **Ember Nova** (area
   blast), Brother Fen's **Sanctuary** (heals every hero).
4. **End the war** — clear *The Ember Ford* and the *Chapel of Cinders*
   (watch for reinforcements), then bring down **The Ashen King**. Heroes mend
   half their wounds between maps; the fallen return at half strength. Lose
   every hero and the banner falls.

The four heroes play differently: Ser Branna holds the line, Wren shoots from
range 2–3 and acts first, Odile splashes fire onto neighbours, and Brother Fen
heals allies at range 2 instead of attacking. Enemies hunt your weakest hero,
keep their hexers at range, and mend their own wounded — kill the cultist
early.

**Controls:** mouse / touch, or arrows/WASD + `Enter`, `Space` wait, `Q`
ability, `U` undo move, `Tab` inspect, `R` restart map, `H` help, `M` sound.
Three difficulties (Story / Normal / Hard), score and star ratings per map.

## Structure

```
game/index.html     page shell (one canvas)
game/css/style.css  page layout
game/js/data.js     heroes, enemies, terrain, the three maps, difficulties
game/js/audio.js    WebAudio sound engine + effects
game/js/art.js      canvas-drawn terrain, figures and backdrop
game/js/game.js     rules, AI, input, rendering, screenshot scenes, playtest
main.ts             hands game/ + screenshots/ in, writes dossier.json
vendor/makefun-game.ts  make.fun dossier library, copied from the kit unchanged
screenshots/        real gameplay captures (first by name is the cover)
```

## License

MIT — see `LICENSE`.
