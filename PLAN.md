# Reel Run — Aakhri Show

**Game and implementation plan · Arc 1 · Noorabad**

At 11:30 PM the last screening at Naaz Cinema goes blank on a shot of a forest bridge. The final reel is missing. The red open-top jeep in the picture has Kabir's number plate. By the time the audience sees the end, three friends will have driven the same roads and changed what their city remembers about a stunt driver.

Build a compact, freely traversable 3D city for the browser. The first playable goal is one convincing rainy drive with two believable passengers, a choice of roads and a film cut that makes the player want to open the dashboard. This document proposes a future implementation. No game, source tree, asset downloads or setup are part of this delivery.

## 1. The playable arc

| Chapter and story | Player | What the player does | What carries forward |
| --- | --- | --- | --- |
| [01 · The Forest Shortcut](stories/01-the-forest-shortcut.md) | Kabir, stunt driver Dev's son | Check the plate, drive Meera and Raghu to the studio, recover Six, choose market or forest bridge, deliver it | Clipping, Dev's gesture on film, a seam in the dash |
| [02 · Inside the Dashboard](stories/02-inside-the-dashboard.md) | Kabir | Repeat the gesture, drive to the garage, align two pictures, identify the overlook | Meera takes key 17 and the contact print. Raghu admits he hid Six |
| [03 · The Wide Shot](stories/03-the-wide-shot.md) | Meera, camera operator | Match the bridge sightline, record with permission, open locker 17, inspect the B2 print frame by frame | Raghu takes the print and chooses to speak in person |
| [04 · Two Taps](stories/04-two-taps.md) | Raghu, mechanic | Fix the jeep, drive the print back, set the projector mask and cue the screening | Dev's choice is visible to everyone. Credits, free drive and chapter replay unlock |

**Story continuity.** *Raat Ki Daak* is an original film within the game. Reel Six contains the released ending. B2 is a separate, silent, full-width viewing print. Dev deliberately swerved into a fruit stall to miss young Raghu, who was caught in a cable outside the released frame. Raghu withheld Six that afternoon out of shame. The key was hidden in the jeep's working letter compartment. The last few feet of B2 reveal why two taps matter. Preserve that reveal even if players take the market route twice.

**Direction.** Use cinematic Hindi performances, timed Hindi subtitles and a selectable English subtitle track. English dialogue in the story files gives meaning and timing for the Hindi script. Keep local signage in the environment. Give the three leads distinct rhythms. Kabir acts before he speaks, Meera asks before recording, and Raghu fills silences with small repairs. Hold faces long enough to catch a change of mind. Meera's private audio never plays to the crowd.

**Time.** The blank screen occurs at 11:30 PM. Tea and crew photographs keep the audience in the house. Story beats advance the night. Exploration has no delivery countdown. Only an active pursuit imposes the three-minute deadline.

## 2. One city the player can learn

Noorabad is a fictional north Indian river city. Start with one connected district, roughly a kilometre across, dense enough for walking and long enough for a wet braking decision. Keep the street network open between objectives. Use the same physical bridge, jeep, stall corner and balcony in the present and in the film, with period dressing and different lenses.

| Place | Readable landmark and sound | Function |
| --- | --- | --- |
| Naaz and the auto stand | Red **नाज़ सिनेमा · Naaz Cinema** letters on cream plaster, ticket grille, poster paste, tea glasses, projector clatter | Rear bay, open sightline down the stalls, booth, low-speed first turn |
| Pharmacy bend and depot | Cool tube over a recessed footpath, chipped kerb, brick depot wall, painted speed hump, bus air brakes | Shared approach to Naaz, night visibility test, junction to garage and studio |
| Raghu Motors | Hand-painted **रघु मोटर्स**, blue rolling shutter, cement floor, ceiling fan, tool shadows | Lighting and image comparison, repair props |
| Sadar Bazaar | Bilingual direction boards, small sweet shops, patched asphalt, drain covers, scooter bays, fabric awnings, distant wedding brass | Slower, well-lit market route with a delivery lane around the procession |
| River Ghat and forest | Stone steps, limewashed pump house, peacock vane, survey balcony, iron truss, wet leaves, insects and tyres on expansion joints | Narrow riverside route, wildlife, sightline puzzle, bridge stunt |
| Old studio | Faded painted station set, tin canopy, cutting room, numbered vault and inspection table | Same exterior and interior visited for two different purposes |

Keep traffic on the **left**. Model give-way behaviour, safe gaps, rickshaw pickups, bicycles, scooters, handcarts, a late city bus and a milk van. Oncoming vehicles pass on the right. Use working indicators, occasional short horns, locally painted route boards and legible Devanagari with consistent English transliteration. Cluster activity around tea stalls and the cinema. Most shutters are down this late. Let water run to the gutters. Alternate warm shop spill with cool tubes and dim stretches rather than lighting every street equally.

**Road layout.** Naaz → pharmacy bend → depot → studio service road is the easy outbound drive. The studio fork leads back via Sadar Bazaar or the riverside forest bridge. A connecting lane lets players change their minds. Both rejoin at the auto stand before the pharmacy approach to Naaz. Give each a legal passing or waiting space, a clear walking path and at least two ways to break sight during a pursuit. Never require mounting a footpath, hitting an animal or forcing a checkpoint. Keep the jeep recoverable at a signed parking bay if abandoned outside pursuit.

## 3. Character, driving and camera

- **On foot** walk, jog, turn, inspect, carry a case, interact and enter or leave a stopped jeep. Mark door positions and seat sockets on the vehicle. Reserve seats before entry. Blend feet, hands and gaze into the door, wheel, case and passenger poses. Wait for the party before marking a departure. Recover a stuck companion at a safe door off camera.
- **Driving** use a fixed-step vehicle model with steering return, weight transfer, tyre grip, braking distance and suspension over Indian speed humps. Rain lengthens stops. Give early warnings and usable brakes. Passengers look into turns, brace under braking and exchange glances. One jeep instance owns the plate **NB 04 2711**, the chipped corner, mirror, concealed latch and dry case for the entire arc.
- **Cameras** default to a slightly raised rear chase view with a clear near kerb. Allow bounded orbit, a front-facing view of occupants, on-foot follow and Meera's viewfinder. Avoid wall clipping, recenter smoothly and preserve the previous view after scenes. Keep controls usable one-handed during assisted interactions. Offer reduced shake.
- **Signature shot** animate Kabir straightening the rearview mirror with two fingers, winking and tapping the steering wheel twice. Match his eyeline, lens, hand position and second tap to Dev performing the same sequence on film. Only the film panel opens in chapter 1. In chapter 2 reuse the animation with player cues and open the real panel. Use a mechanical mirror detent and latch. The wink is a human cue. A single assisted action plays the whole sequence.

| Action | Desktop default | Touch default |
| --- | --- | --- |
| Walk or steer | WASD or arrows, Shift to jog | Left stick on foot, steering pad in jeep |
| Drive and stop | W throttle, S brake then reverse, Space handbrake | Separate throttle, brake/reverse and handbrake |
| Look and switch view | Mouse drag, C cycles views | Drag clear screen area, camera button |
| Use, board, exit, gesture | E and prompted taps | Context button and large tap zones |
| Inspect or film | Hold right mouse to frame, wheel zoom, click to capture | Viewfinder, pinch or slider, shutter |
| Pause and help | Esc | Pause button inside safe area |

**HUD.** Show the current action, destination and distance, a small route diagram with both branches, speed when driving, contextual controls and optional subtitles with speaker names. In pursuit show stars, police and ranger badges, time remaining and an unseen meter labelled in seconds. Pair colour with icons and text. Respect display cutouts and keep touch controls off faces, dialogue and road hazards. Offer remapping, subtitle size, hold/toggle, alignment aids and repeatable instructions.

## 4. People must read clearly at night

Aim for **ultra-realistic people at ordinary gameplay distance**. A driver passing the pharmacy should recognize distinct sleeping men, women and children without stopping, zooming or reading a label. Let the clothing, body, posture and setting work together. Use the same care for a person on the pavement as for someone waiting for a bus.

1. Build varied adult and age-appropriate child meshes and rigs. Match skull size, limb lengths, joint placement, hands, shoulder width and how each body compresses bedding. Give individuals different faces, ages, builds, skin tones, hair and everyday clothing. Use cotton shirts, trousers, saris, salwar kameez, children's sweaters and loose sleepwear. Avoid relying on colour or costume alone for age or gender.
2. Stage distinct poses on woven mats and quilts. A man rests his cheek on a folded towel, another sleeps on his back. A woman curls around a pillow, a second lies with one knee bent. A child nestles beside a caregiver, another tucks both knees up. Show supported heads, relaxed fingers, closed lids, fabric folds, footwear set aside and small belongings within reach. Leave silhouettes separate. Avoid identical rows, spectacle and intrusive close-ups.
3. Animate ribcage and quilt together with slow, offset breathing, occasional settling and rare pose changes between visits. Pin contact points to the ground. Leads also need eye focus, blinks, Hindi lip sync, cheek and brow motion, head turns and independent hand gestures. Use restrained skin highlights and natural eye moisture under mixed light.
4. At the pharmacy, bake soft reflected shop light into the pavement, add contact shadows under bodies and bedding, and use a broad fill under the awning. Preserve dark fabric detail and skin tones as headlights pass. Limit bloom, rain streaks and exposure pumping. Check from both directions through the actual chase camera.
5. Start with full face, fingers and cloth motion within 8 m, simplified joints and baked breathing loops at 8–25 m, then stable posed silhouettes with cheap quilt motion. Tune by projected size. Preserve head, shoulder, knee and blanket outlines across transitions. Hold the higher tier through a close pass, stagger updates in the distance and reduce reflections and distant traffic before dropping readable near figures.

**Protection is a simulation rule.** Children are ambient only. Place them with caregivers behind continuous rails, bollards or inside recessed sheltered bays, away from moving lanes. Give them no damage, targeting, aim assist, mission selection, panic chase or victim logic. Exclude them from vehicle and projectile injury paths even if a barrier fails. Intercept unsafe movement at the shelter boundary and block fire through occupied bays. Keep adult pedestrians elsewhere subject to the normal collision rules. Give no points for harming or photographing people.

**Night acceptance test.** On a real mid-range phone at its default landscape resolution and lowest supported quality, then on desktop, drive the rainy pharmacy approach at 20 km/h in the normal rear view. Include the story group and a second sheltered group along the same approach. Test both directions at roughly 5–12 m from the kerb. Without zoom, HUD hints or pausing, have five fresh viewers independently describe who they saw and what each was doing. Pass when at least four of five on each device identify the sleeping men, women and children, distinguish them from seated or awake bystanders and recall at least two distinct poses. Check a stationary pass for breathing, clipping, light flicker and LOD popping. Repeat after quality drops. Also test a forced vehicle overlap and attempted aim at every protected bay. Require zero child hits, target locks, injuries or incident events.


## 5. Consequences and pursuit

A clean run is the baseline for every chapter. People have right of way. Give pedestrians time to step aside and wildlife space to move off the road. Deer and peacocks may cross near the river. No objective requires a weapon. An optional firearm is stowed by default, explicitly equipped on foot, with separate aim, fire and holster controls on both input layouts. Keep effects non-graphic. Disable firing in interiors, story scenes and protected areas. Never grant loot, score, achievements or faster progression for harm.

| Confirmed incident | Immediate response |
| --- | --- |
| A collision injures an adult pedestrian, including an unprotected adult sleeper, or an adult is injured by gunfire | Stop local traffic around the person, dispatch assistance and start a police jeep pursuit |
| A deer is shot | Trigger wildlife rescue and a ranger pursuit. Send rescuers to the deer and rangers after the player |
| Either incident while the other service is active | Keep both services pursuing across forest and city boundaries. Share one star count, deadline and visibility test |

**One authoritative pursuit state** holds the start tick, stable victim IDs, active services, stars, observer sightings and continuous unseen time. Deduplicate impacts on the same victim for the entire pursuit, including across streamed cells. The first new victim sets one star and a single **180-second** deadline. Each further distinct victim adds one star up to five. Dispatch a newly implicated service even at the cap. Repeat contacts, crossing a boundary, changing vehicles or walking away never extend the deadline.

| Stars | Cumulative response |
| --- | --- |
| 1 | Nearest appropriate jeep responds, nearby units alerted |
| 2 | Extra patrols approach likely exits |
| 3 | Staffed checkpoints on major junctions |
| 4 | Visible temporary barriers narrow selected roads with room to turn or bypass |
| 5 | A mobile searchlight sweeps open stretches and coordinates patrols |

Only confirmed sight by any active police or ranger observer, staffed checkpoint or unoccluded searchlight counts. Test range, direction and solid cover. Rescue crews are not observers. Preserve pursuing units and sight tests across cell handoffs. Never treat unloaded geometry as proof of concealment.

- On each active simulation tick, resolve capture or expiry first. A pursuing unit can detain a stopped, blocked jeep or intercept the player on foot within its marked arrest range after a short visible hold. If caught or elapsed time reaches 180 seconds, restore the latest safe checkpoint.
- While any observer sees the player, set unseen time to zero. When all lose sight, accumulate continuous unseen time. Escape at **15 uninterrupted seconds unseen before expiry**. Clear pursuit state and resume the objective. New incidents do not refill either timer. Discovery resets only the unseen count.
- Example at elapsed 40 s, police lose sight. At 54 s a ranger spots the jeep and clears 14 s of progress. Both lose sight at 55 s. Escape occurs at 70 s. Hiding from 165 s exactly would finish at expiry and fails.
- Use monotonic active play time. Pause the whole simulation and audio together on pause or tab suspension. Prevent mission handoffs, fast travel, scripted rides, new checkpoints and chapter completion during a pursuit. Keep the current objective visible. Restore a clean start snapshot on failure, including people, vehicle, inventory, party and weather. Free drive uses its last safe parking snapshot.

## 6. Browser rendering and delivery

Use TypeScript with Three.js on WebGL2. Run vehicle, movement and rules at a fixed simulation step, interpolate presentation and keep DOM controls independent of rendering. Show a useful compatibility message on unsupported devices. No installed client or server simulation is required.

| Budget to validate | Measurement and response |
| --- | --- |
| Under **15 MB compressed** for first control | Cold browser cache. Sum transferred HTML, JavaScript, decoder files, fonts, audio and first playable cell through the first controllable frame. Begin with a provisional 2 MB runtime, 5 MB street/interior, 5 MB characters/jeep, 2 MB sound/UI allocation. Stream later content separately |
| **30 fps** mid-range mobile, **60 fps** capable desktop | Test on named real devices. Log frame times, 95th percentile, memory peaks, long stalls and thermal behaviour over a ten-minute rainy loop including crossings and a combined pursuit. Aim for 33.3 ms and 16.7 ms frame budgets respectively |
| Convincing close detail | Compare daytime-neutral reference renders and rainy gameplay captures for scale, skin, cloth, lettering, wheel contact and matching film geometry. Run the night test in section 4 on each candidate tier |

These are targets to test. Record measured results with device, browser, resolution and quality tier before making performance claims.

- **Stream by location.** Load the cinema, jeep, party and near street first. Prefetch the next cells using velocity and road connections, including both branches at the fork. Load collision, traffic lanes and navigation before scenery. Keep low-detail distant blocks and critical collision resident. If streaming falls behind, hold at a safe boundary with a loading indication and freeze the entire simulation. Test on a throttled network.
- **Spend detail near the camera.** Use physically based materials, baked indirect light, light probes for faces, a small shadow budget, wet-road roughness masks, local reflections and short-range rain. Instance repeated shutters, lamps, trees and parked scooters. Cull interiors. Use mesh and texture levels of detail (LOD), compressed GLB meshes, KTX2 textures and compressed voice clips loaded per scene.
- **Adapt gradually.** Watch rolling frame times and apply hysteresis. Lower render scale within a readability floor, reflection quality, distant shadows, rain density and distant animation frequency first. Preserve near sleepers, faces, hands, typography and collision fidelity. Release unused GPU buffers, decoded audio and textures when references reach zero.
- **Reuse the set.** Author the old bridge shot, the crop, the contact print and B2 from one staged take and recorded camera transforms. Reuse the jeep rig and gesture clip for Dev and Kabir. Stream the film inserts ahead of the relevant scene, retaining the last frame for a seamless cut. Keep Hindi audio, subtitles and visual cues on a common timeline.

## 7. Proposed source layout and ownership

This is a map of the future codebase. The story Markdown is an authoring reference. Runtime content will be validated data.

```text
src/
  app/           bootstrap, game loop, adapters, chapter registry and transitions
  contracts/     IDs, events, commands, content schemas, save DTOs and ports
  simulation/    clock, entities, transforms, collision queries and snapshots
  systems/
    actors/      movement, seats, companions, civilian poses and protection
    vehicles/    handling, road traffic and jeep component state
    world/       cells, weather, navigation, wildlife and population
    response/    incidents, rescue dispatch, pursuit, visibility and capture
    interactions/ inspect, align, operate, repair, carry and camera tasks
  missions/      generic objective runner, predicates, checkpoints and unlocks
  presentation/  Three.js scene, rigs, cameras, cinematics, sound, HUD and input
  platform/      browser storage, network asset cache, device quality and focus
content/
  shared/        Noorabad cells, cast, rigs, props, clips, vehicle and action presets
  arcs/naaz/     ordered chapter registry and arc-wide starting facts
    01-forest/   definition, scenes, dialogue keys and asset references
    02-dash/     definition, scenes, dialogue keys and asset references
    03-wide/     definition, scenes, dialogue keys and asset references
    04-taps/     definition, scenes, dialogue keys and asset references
  locales/       Hindi voice map and Hindi/English subtitle tracks
tests/           rules, content validation, replay fixtures and browser scenarios
```

**Dependency direction.** The app wires modules together. Contracts are pure types and schema validation with no engine dependency. Simulation depends on contracts. Systems use simulation and contracts. Missions consume typed events and issue commands through contracts. Presentation and platform implement ports and read snapshots. Only presentation knows Three.js, only platform knows browser storage. Systems never import a chapter, the mission runner or a UI component. Chapter data references IDs and cannot run arbitrary code.

**Single owners.** The vehicle system owns actual seat and latch state. Actors enforce protected status before damage is possible. Response alone owns stars, observers and deadlines. Missions own current objective, facts and unlocks. World owns loaded cells and entity identity. Presentation owns rendered objects and never awards progress. The chapter loader requests assets by stable names from a shared manifest. The cache resolves versioned URLs, deduplicates requests, counts leases and frees unreferenced resources. An asset change updates the manifest once.



## 8. Chapter contract and worked example

Use stable strings for saved IDs. Export types from contracts and validate actual references against the content registry at build time and on load. Each objective activates one reusable action preset. A preset names the world targets, interaction settings, completion conditions, localized prompt and optional scene. For example, a drive preset requires a specified driver, passengers, cargo and stopped vehicle in the arrival zone. The runner has no route-specific branches.

```ts
type Lead = "kabir" | "meera" | "raghu"
type Action = "scene" | "inspect" | "drive" | "carry" | "operate" | "frame"
type Step = {
  id: string
  action: Action
  preset: string
  checkpointAfter?: boolean
}
type Chapter = {
  id: string
  revision: number
  lead: Lead
  party: readonly Lead[]      // companions only
  start: string              // spawn, weather, inventory and seat preset
  bundle: string             // manifest of shared and scene-specific asset IDs
  steps: readonly Step[]
  unlock?: string
}
type GameEvent =
  | { type: "ActionDone", run: number, step: string, attempt: number }
  | { type: "Injury", victim: string, kind: "adult" | "deer" }
  | { type: "PursuitEnded", result: "escaped" | "caught" | "timeout" }

type MissionCommand =
  | { type: "BeginAction", run: number, step: Step, attempt: number }
  | { type: "RestoreSafePoint", run: number }
  | { type: "FinishChapter", run: number, chapter: string }

const forestShortcut = {
  id: "naaz.forest", revision: 1, lead: "kabir",
  party: ["meera", "raghu"], start: "naaz.stalls.2330",
  bundle: "naaz.forest.v1",
  steps: [
    { id: "blank", action: "scene", preset: "film.blankAtBridge" },
    { id: "plate", action: "inspect", preset: "jeep.comparePlate" },
    { id: "out", action: "drive", preset: "party.toStudio" },
    { id: "six", action: "inspect", preset: "bench.findSixAndClipping" },
    { id: "strap", action: "carry", preset: "jeep.secureSixAndBoard",
      checkpointAfter: true },
    { id: "back", action: "drive", preset: "party.toNaazWithSix" },
    { id: "deliver", action: "carry", preset: "bay.giveSix" },
    { id: "cut", action: "scene", preset: "film.matchAndRepeatLine" }
  ],
  unlock: "naaz.dash"
} as const satisfies Chapter
```

**How a step runs.** After `strap` the saved next step is `back`. The app sends `BeginAction` with the active run and attempt. Both routes use the same Naaz arrival zone. The drive system verifies Kabir, the party, the stopped jeep and Six. A pursuit blocks completion. Recheck the conditions after escape, even if the jeep is already parked. On a matching `ActionDone` the runner advances once and starts `deliver`. An event from a previous run, attempt or step has no effect. The scene action reports completion only after Meera's line or a skip that applies the same final state. The runner issues `FinishChapter` once. The chapter registry resolves `naaz.dash`.

**Other chapters use the same vocabulary.** The mirror and spanner are `operate` presets. The clipping, balcony and projector mask are `frame` presets with different anchors. A passenger ride is a skippable `scene` with a defined arrival state. A handoff is a `carry` action that transfers ownership. Store item changes with the completed step so retries cannot duplicate keys or prints.

| Chapter ID | Safe mid-chapter state | Completion gate |
| --- | --- | --- |
| `naaz.forest` | All aboard, Six strapped in at studio | Match cut and request to repeat |
| `naaz.dash` | Garage lit, comparison materials on table | Meera accepts key and print |
| `naaz.wide` | Vault open, B2 identified | Raghu accepts rewound B2 |
| `naaz.taps` | Raghu in booth with B2 | Screening, archive handoff and final line |

## 9. Lifecycle, saves and replay

1. **Load.** Resolve the unlocked ID, validate revision, presets, scene endings, locale keys and manifest. Acquire the entry cell and critical assets. Create a run with scoped subscriptions. Restore the safe snapshot or materialize the chapter's canonical start and save it. Start the current action only when required collision and actors are ready.
2. **Play.** Process input, simulation, injuries and pursuit before mission events each tick. Commit one step at a time. Retry resets the active attempt and cancels pending callbacks. On capture or timeout invalidate the run, restore its last safe snapshot and begin the saved next step. Reloading the page during pursuit returns to that same checkpoint without retaining intervening gains.
3. **Complete.** Persist completion, any next unlock, story facts and the next entry point in one transaction. A final chapter with no successor sets arc completion and opens free drive. If the next bundle cannot load, leave the unlock intact and offer retry.
4. **Unload.** Cancel outstanding actions, pending fetch consumers, listeners, camera overrides, timers and audio. Release chapter-only entities and asset leases. Transfer shared leases before releasing the old run. Reject late completions. A repeated load/unload test should leave one jeep, one active HUD and no growth in listeners.
5. **Replay.** Use a separate temporary slot with the chapter's canonical starting state. Never overwrite campaign progress or lock a previously completed chapter. Restore the campaign slot on exit.

**Local storage.** Use IndexedDB for a small versioned save. Keep `schemaVersion` separate from `chapterRevision` and asset cache versions. Persist arc and chapter IDs, next stable step ID, completed and unlocked IDs, story facts, checkpoint ID, actor/party poses, item owners, jeep state and location, time, weather and world seed. Store settings separately. Reconstruct meshes, paths and observers at load. No live renderer handles belong in a save.

Keep the previous valid snapshot. Migrate schema versions in order and map renamed steps explicitly per chapter revision. Validate before replacing the old record. For example, a split of `back` into two actions maps old `back` to the first safe action with Six still aboard. If a step is unavailable, offer recovery at the chapter start while preserving unlocks. Preserve an unknown newer save untouched. If storage is blocked or full, warn that progress is session-only and retain in-memory retries.

## 10. Adding another installment

**Worked example for a later release · The Monsoon Postcard.** Meera receives a postcard showing the old depot clock before its hands disappeared. She needs a matching photograph for a neighbourhood exhibition. Register `postcard.clock` as the entry of a separate arc available when `naaz.taps` is complete. The registry can evaluate this condition against an existing save. Leave the four Naaz definitions and their ending alone.

| New step | Existing action | New data |
| --- | --- | --- |
| `collect` | inspect | Postcard on the garage table, two reference anchors |
| `reach` | drive | Meera driving, Kabir riding, depot bay destination, checkpoint after parking |
| `compose` | frame | Align clock arch and water tank using the balcony framing tool |
| `share` | scene | New Hindi lines, subtitles and still image for the exhibition |

Reuse the garage, depot, streets, jeep, traffic, camera, pursuit rules and storage. Stream just the new postcard, clock detail and scene materials. Test by loading an old completed save, losing a pursuit after parking and resuming at `compose` with one postcard. If a future story needs an entirely new verb, add a typed reusable action with its own tests and presets. Avoid chapter-ID checks inside shared systems.

**Author checklist**

- [ ] Write the story, lead, party, carried objects, ending and safe retry points.
- [ ] Allocate stable arc, chapter and step IDs. Register prerequisites and completion behaviour.
- [ ] Select existing action presets or supply new parameters. Declare spawn and post-skip state.
- [ ] Reference shared assets, add only new bundles and supply Hindi audio and both subtitle tracks.
- [ ] Validate references, unique IDs, reachable endings, checkpoint restoration, localization and any save migration.
- [ ] Play clean and pursued paths on touch and desktop. Replay, skip, retry, reload and check memory after unload.

## 11. Build sequence and acceptance gates

| Phase | Deliverable | Gate before moving on |
| --- | --- | --- |
| 1 · Prove the street | Browser loop, one block from Naaz to the pharmacy, representative humans, traffic, jeep and cameras | Walk, board, drive left, brake, orbit and see expressions on both input types. Run the night and child-protection tests before expanding the map |
| 2 · Complete chapter 1 | Shared runner, streamed fork, studio, Six, companions, weather and matched film insert | Complete both routes cleanly. Switch roads halfway. Verify plate, two fingers, wink, two taps, closed real panel and exactly one unlock after normal play and skip |
| 3 · Implement consequences | Adult collisions, optional firearm, deer rescue, two services, retries and HUD | Test duplicate victims, five-star cap, roadblocks, crossing both boundaries and hiding from only one service. Check 14.9 s unseen, 15 s unseen, detection reset, expiry tie and capture. Confirm no timer extension or harm rewards |
| 4 · Finish the story | Dashboard, garage, framing, vault, repair, projection, credits and replay | Finish as all three leads with no harm. Retry every checkpoint. Verify private audio, correct item owners, assisted actions and the full-width reveal on either final route |
| 5 · Validate release and reuse | Device profiling, save migrations, streaming failure recovery and future chapter fixture | Measure cold bytes and sustained frame times, repeat the night test under load, interrupt storage and network, reload old saves, cycle chapters ten times and run the postcard example without changing shared systems |

