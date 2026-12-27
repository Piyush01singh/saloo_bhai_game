# Reel Run — Aakhri Show

A free 3D driving game for the browser. Cruise a red jeep around **Noorabad**, an invented Indian city, on a rainy night. Grab coins, stay out of trouble, or don't. Built with **TypeScript**, **Three.js (WebGL2)**, **Rapier** physics and **Vite**.

## How it plays

- **PLAY** puts you straight on the road. Nobody is chasing you.
- **Coins** lie in trails along every road and come back after a while. Each one also adds a little nitro.
- **Hit a person or a deer** and the police come. Hit more people and more cars join, up to five stars. Get out of sight for 15 seconds to lose them.
- **Drive past the film studio** and Moti Seth, an invented film-mafia don, sends his black 4x4s through the gate after you. They always know where you are: outrun them, wreck them or last a minute.
- **The more people are after you, the more everything pays** (×2 to ×7). Near misses, drifts and escapes pay as well. Hitting someone never does.
- Getting caught or wrecking the jeep ends the drive. Your best score and coins are kept on the device.
- Stop and get out to walk around. Children in the protected sleeping bays can never be hurt.

The game has no spoken lines. The sound is engine, horn, siren, crashes, rain, coins and the gang's music.

## Controls

| Action | Keyboard | Touch |
| --- | --- | --- |
| Drive or walk | `WASD` or arrow keys | Slide pad, `GAS`, `BRAKE` |
| Drift | `Space` | `BRAKE` while turning at speed |
| Nitro (jog on foot) | `Shift` | `NITRO` |
| Get in or out | `E` or `Enter` | On-screen button when stopped |
| Horn | `H` | |
| Look around | `C`, or drag | Drag |
| Pause | `Esc` | Pause button |

Gamepads are supported but have not been tried on real hardware.

## Code map

- `src/contracts/` — shared types, no Three.js or DOM
- `src/simulation/` — 60 Hz fixed clock, maths, ray casts, state
- `src/systems/world/` — roads, buildings, people, deer, coins and the starting street
- `src/systems/vehicles/` — jeep, traffic and pursuer physics on Rapier, with a simple fallback if it cannot start
- `src/systems/actors/` — walking, dodging, boarding, and child protection
- `src/systems/response/` — `responseSystem.ts` (crime and police), `gang.ts` (Moti Seth)
- `src/arcade/` — score, saved progress, first-run hints
- `src/app/` — `gameApp.ts` (game loop), `hud.ts`, `screens.ts` (home, settings, pause, result)
- `src/presentation/` — renderer, city and vehicle models, sound, input, styles

## Development

```bash
npm install
npm run dev        # local server
npm test           # unit and integration tests
npm run build      # type check and production build
node tools/playtest.mjs drive --out playtest-out   # drives the running dev server in installed Chrome
```

The playtest renders in software, so use it for behaviour and screenshots, not frame rates. In dev builds `window.__REEL_RUN_APP__` lets a script stage any situation.

Earlier versions with the story chapters, garage, daily missions and voices are in the git history up to commit `68e5852`.

See [asset credits](CREDITS.md).
