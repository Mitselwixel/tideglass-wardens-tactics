# Tideglass Wardens — Turn-Based Tactics

[![make.fun competition](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600.svg)](https://make.fun/c/best-turn-based-tactics-game-20261213-1600)
[![rank](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600/Mitselwixel/tideglass-wardens-tactics/rank.svg)](https://make.fun/c/best-turn-based-tactics-game-20261213-1600)
[![reward](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600/Mitselwixel/tideglass-wardens-tactics/reward.svg)](https://make.fun/c/best-turn-based-tactics-game-20261213-1600)

An original turn-based tactics game built for the
[make.fun "best turn-based tactics game" competition](https://make.fun/c/best-turn-based-tactics-game-20261213-1600).
Four lighthouse wardens hold a drowning shore against wreckers, hexers and
the Keeper of the Drowned Bell, across three missions.

![Mid-battle on the plank bridge: move and attack overlays, initiative order and a damage preview](screenshots/1-battle.jpg)

![The Tidecaller's Maelstrom ability targeting a 3x3 area](screenshots/2-ability.jpg)

## How it plays

- **Initiative order, not phases.** Every unit acts once per round, fastest
  first — the turn-order bar shows who is next, who has acted and who fell.
- **Four classes, four silhouettes.** Warden (sword + tower shield, Cleave),
  Longbow (range 2–3, Pinning Volley slows initiative), Tidecaller
  (3×3 Maelstrom), Lanternmender (Mend & Ward heal + shield). Abilities run
  on cooldowns and combine: pin a brute, flood the cluster, cleave the rest.
- **Terrain changes the plan.** Saltpine groves give cover (−25% to be hit,
  +2 DEF), signal hills give ranged units +1 range and +2 damage, the
  wardstone fort soaks damage and heals 4 HP a turn, and tide channels can
  only be crossed at the plank bridges.
- **Preview before you commit.** Clicking a foe shows damage, hit %, crit %,
  the counterattack you would take, and a plain-language cover note. Misses
  explain themselves in the combat log ("misses — the saltpine grove gives
  cover").
- **An enemy that thinks a little.** Foes score every reachable tile and
  target by expected damage, kills, wounded wardens, cover and counter risk;
  the boss tolls its bell when wardens crowd it.
- **Three missions** with rising difficulty, victory/defeat screens with
  battle statistics, procedural WebAudio feedback, and full mouse + keyboard
  play (arrows/WASD cursor, Enter confirm, Esc cancel, Tab inspect,
  1 attack, 2 ability, E end turn, H help, M mute, R restart).

## Run it

Static files, no build step, no network requests:

```sh
node serve.ts          # serves game/ on http://localhost:8080
```

Or open `game/index.html` through any static file server. Add `?seed=N` for
a reproducible battle; `?shot=battle|ability|title|victory` shows the
deterministic states used for the screenshots in `screenshots/`.

`main.ts` (Node 22+, standard library only) hands the entry in: it copies
`game/` and `screenshots/` to `/output` (or `MAKEFUN_OUTPUT_DIR`) and writes
`dossier.json` with the vendored `vendor/makefun-game.ts`.

## Layout

- `game/src/config.js` — terrain rules, classes, missions
- `game/src/world.js` — map, movement reachability, range geometry
- `game/src/units.js` — unit construction and initiative order
- `game/src/combat.js` — damage preview, hit/crit, counters, shields
- `game/src/ai.js` — enemy tile/target scoring
- `game/src/render.js` — board, overlays, silhouettes, panel, overlays screens
- `game/src/input.js` — mouse/keyboard translation
- `game/src/audio.js` — procedural sound effects
- `game/src/main.js` — game flow and screenshot states

## License

MIT — see [LICENSE](LICENSE).
