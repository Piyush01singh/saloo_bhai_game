# Reel Run — Aakhri Sho
A compact, freely traversable 3D browser narrative driving game set in **Noorabad**, built with **TypeScript**, **Three.js (WebGL2)**, and **Vite**.

> At 11:30 PM the last screening at Naaz Cinema goes blank on a shot of a forest bridge. The final reel is missing. The red open-top jeep in the picture has Kabir's number plate: **NB 04 2711**.

## Arc 1 · Chapters & Playable Story

| Chapter | Lead | Core Actions |
| --- | --- | --- |
| **01 · The Forest Shortcut** (`naaz.forest`) | Kabir | Watch blank screen, inspect chipped plate `NB 04 2711`, drive Meera & Raghu past the pharmacy bend to Old Studio, recover Reel Six & clipping, return via **Sadar Bazaar** or **Forest Bridge**, deliver Six, watch the signature match cut |
| **02 · Inside the Dashboard** (`naaz.dash`) | Kabir | Mirror notch detent + wink + two taps opens concealed panel (contact print & brass key 17), drive to **Raghu Motors**, align clipping over print on tracing table, hand key 17 & print to Meera |
| **03 · The Wide Shot** (`naaz.wide`) | Meera | Survey balcony sightline (**UNIT B · POSITION 2**), private audio confession (never played publicly), Locker 17 (**A2 / B1 / B2**), frame-by-frame B2 viewer, hand B2 to Raghu |
| **04 · Two Taps** (`naaz.taps`) | Raghu | Bonnet earth-strap ring-spanner repair, drive B2 back to Naaz, widen projector mask, two-taps cue, full-width B2 screening reveal, archive handoff, credits, free drive & replay |
| **Bonus · The Monsoon Postcard** (`postcard.clock`) | Meera | Unlocks after `naaz.taps` — proves content-driven arc extensibility without touching shared systems |

## Controls

| Action | Desktop | Touch |
| --- | --- | --- |
| Walk / Steer | `WASD` or Arrow keys (`Shift` to jog) | Left/Right buttons |
| Throttle / Brake / Handbrake | `W` / `S` / `Space` | `GAS` / `BRK` |
| Look / Orbit | Mouse drag | Drag clear viewport |
| Cycle Camera | `C` (`chase`, `orbit`, `occupants`, `foot`, `viewfinder`) | `Cam` button |
| Interact / Board / Exit Jeep | `E` | `E` context button |
| Pause & Settings | `Esc` | `Esc` button |
| Optional Firearm (on foot only) | `F` equip/stow · Right Mouse aim · Click fire · `H` holster | Disabled in interiors, scenes & protected bays |

## Architecture & Single Ownership (`PLAN.md` §7)

- `src/contracts/` — Pure types, schemas, validation, and ports (zero Three.js or DOM dependency)
- `src/simulation/` — Fixed-step clock (`1/60s`), math, collision/raycast queries, state snapshot
- `src/systems/actors/` — Movement, RHD jeep seat sockets, breathing poses, **hard child protection enforced before damage is possible**
- `src/systems/vehicles/` — Fixed-step jeep handling (rain grip, speed hump suspension, weight transfer) & left-hand traffic
- `src/systems/world/` — Noorabad district roads, cells, velocity prefetching, wildlife crossings
- `src/systems/response/` — Authoritative pursuit state (police + ranger, 180s deadline, 15s uninterrupted unseen escape, solid-cover raycast, 5-star cap, zero rescue observer)
- `src/systems/interactions/` — Reusable action preset evaluator & idempotent item ownership transfers
- `src/missions/` — Generic route-agnostic mission runner with strict `run`/`step`/`attempt` guards & replay isolation
- `src/platform/` — IndexedDB versioned save storage with migrations & session-only fallback, lease-counted asset cache, adaptive quality manager
- `src/presentation/` — Three.js WebGL2 renderer (ONLY module importing `three`), procedural signage textures, human rigs, vehicle meshes, Web Audio synth, minigame overlays, CSS
- `content/` — Pure validated data for arcs, chapters, presets, manifest, and bilingual Hindi/English scenes

## Development & Verification

```bash
npm install
npm run dev        # Start local dev server
npm run typecheck  # TypeScript strict check
npm test           # Run Vitest unit & integration suites
npm run build      # Typecheck + production Vite build
```

## Measured Production Bundle

Built with Vite 6 (`dist/`):
- `index.html`: ~0.40 kB gzip
- CSS: ~2.30 kB gzip
- Game JS: ~44 kB gzip
- Three.js chunk: ~126 kB gzip
- **Total cold-load transferred payload: ~173 kB gzip** (well under the 15 MB compressed budget in `PLAN.md` §6)

## Real-Device Acceptance Tests (`PLAN.md` §4 & §6)

Before claiming final visual/mobile release readiness:
1. Run the rainy pharmacy approach at **20 km/h** in rear chase view on a mid-range phone (lowest tier) and desktop with 5 fresh viewers describing the sleeping men, women, children, and seated bystanders.
2. Confirm zero child hits, target locks, injuries, or pursuit incidents when attempting forced vehicle overlap or aim at every protected bay.
3. Profile 10-minute rainy loop (including crossings & combined police+ranger pursuit) and record p95 frame time, memory peak, and thermal behavior per device.

## Sound and graphics

Select **Preview sound** to test the rain and latch effect on the menu. Starting a chapter, Free Drive or Quick Chase also starts sound. If the browser interrupts playback, select **Enable sound** or interact with the game again. Press **Esc** to adjust master volume, rain and road noise, dialogue level and story narration. Settings are saved on the current device when browser storage is available.

Kabir, Meera, Raghu, the police radio and the fictional rival Vikram Rawat speak bundled Hindi clips made with free synthetic voices. `src/presentation/voiceDirector.ts` picks each line from what is happening in the game: every event has a priority, a cooldown and an expiry, so a line that would come late is dropped. The pause menu lets you replace any moment with a clip of your own, which stays on your device. Private scenes and silent film captions stay subtitled.

The three leads stream first, followed by two shared street models. Low quality reduces draw distance, reflections and shadows while retaining the same cast. A failed model request falls back to the older rig and then the procedural character. See [asset credits and rebuild instructions](CREDITS.md).
