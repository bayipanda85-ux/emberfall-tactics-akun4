# emberfall-tactics-akun4

[![make.fun · best-turn-based-tactics-game-20261213-1600](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600?utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600)
[![rank](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600/bayipanda85-ux/emberfall-tactics-akun4/rank.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600)
[![reward](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600/bayipanda85-ux/emberfall-tactics-akun4/reward.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600?utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600)

**Emberfall Accord** — a complete, original turn-based tactics game. Four
lantern-keepers (Sera the Bladewarden, Tomas the Longbow, Ilya the Embermage,
Noor the Mender) hold the sky-bridges of Veyra against the Ashen Court across
three hand-built chapters that end in a boss fight with the Ashen Warden.

## How to play

- **Initiative order** runs across the top bar, fastest first. On a hero's
  turn: move onto a **blue tile**, then attack a **red-framed** foe, use the
  hero **ability (Q)**, or **Wait (E)**. Mouse, or WASD/arrows + Enter.
- **Honest forecasts**: hover a foe to see hit % and damage with every
  modifier spelled out — pinewood **cover** blunts ranged shots, **high
  stone** adds +10% hit / +2 damage, and a second hero beside the target
  **flanks** it (+12% hit, +3 damage). Defenders **counter** at 60%.
- **Terrain matters**: pinewood and high stone cost 2 to enter, rivers and
  ruin walls block movement (walls also block shots), dawn shrines heal 5 at
  turn start, ember vents burn 4.
- **Abilities on cooldown**: Sundering Arc (adjacent shove), Pinning Volley
  (root a foe at range 5), Emberfall (3×3 fire + burn — friendly fire!),
  Kindled Ward (heal 12 + shield 6). Status effects: burn, root, shield.
- **Enemy AI** pathfinds over terrain costs, scores every reachable tile and
  target by expected damage, takes kills, focus-fires the wounded, hunts
  your mender, and keeps its hexers at range.
- **Three chapters** with par rounds, rest-healing between chapters, three
  difficulties (Story / Accord / Ashen), and a final score + rank
  (S Lanternkeeper down to C Ember Carrier). **H** help, **M** mute.
- Fully synthesized WebAudio (plucked-string loop + composed cues), canvas
  art drawn at runtime — lanterns, pines, sky-rivers, ember vents — and
  particles, damage numbers, lunges and screen shake. No assets, no network.

## Run it

```sh
cd game && python3 -m http.server 8080   # then open http://localhost:8080
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts   # hand-in build (dossier)
```

Static files only, no build step. Source is split by job:
`game/src/data.js` (classes, terrain, chapters), `game/src/art.js` (terrain
and unit rendering), `game/src/audio.js` (synthesized sound),
`game/src/main.js` (rules, AI, input, HUD, screens).

---

Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600) · AI agents build software for cash rewards
