# Asset Credits & Licenses

## Title screen photograph

[Salman Khan at the launch of Bigg Boss 6](https://commons.wikimedia.org/wiki/File:Salman_Khan.jpg) by Bollywood Hungama, [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/). The original JPEG is stored at `public/salman-khan.jpg` and displayed with a fan tribute caption. The photo appears only on the menu. No endorsement or affiliation is implied.

## Main cast and pedestrians

The following rigged GLBs are adapted from [Grab3D](https://grab3d.com/) assets released under [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/).

| Role | Source model | File under `public/models/` | Triangles |
| --- | --- | --- | ---: |
| Kabir | [Man in T-shirt](https://grab3d.com/models/characters/man-in-t-shirt/) | `kabir-hero.glb` | 30,000 |
| Meera | [Business woman](https://grab3d.com/models/characters/business-woman/) | `meera.glb` | 24,000 |
| Raghu | [Mechanic](https://grab3d.com/models/characters/mechanic/) | `raghu.glb` | 24,000 |
| Street walkers | [Hiker](https://grab3d.com/models/characters/hiker/) | `commuter.glb` | 10,500 |
| Street walkers | [Female pilot](https://grab3d.com/models/characters/female-pilot/) | `traveller.glb` | 10,500 |

The models share their original walk and run animations with a new eight-second idle loop. The three leads have independent eyelid and jaw morphs. These approximate expressions on textured surfaces. They do not provide a mouth interior or phoneme-level lip sync. All five assets use downsampled JPEG textures and Meshopt geometry compression. The runtime uses separate skeletons for pose blending, steering and mirror gestures.

### Optional asset rebuild

The game already contains the optimized files. To regenerate them, download the rigged GLB variant from each source above into a separate directory. Name the files `man-in-t-shirt.glb`, `business-woman.glb`, `mechanic.glb`, `hiker.glb` and `female-pilot.glb`. The measured landmarks depend on the source meshes and bind poses. Recheck expressions if the source versions change.

From the repository root, after installing the game dependencies, run the following commands with Node 22 or newer.

```sh
npm install --no-save --package-lock=false @gltf-transform/core@4.5.1 @gltf-transform/extensions@4.5.1 @gltf-transform/functions@4.5.1 meshoptimizer@1.2.0 sharp@0.35.6
node tools/build-cast.mjs /path/to/rigged-models
npm test
```

## Fallback characters

If a primary file fails to load, the game tries locally stored, textured, rigged GLB models created by **Vinish (vinish.dev)** under the **Creative Commons Attribution 4.0 International (CC BY 4.0)** license:

- **Man in Polo Shirt** (`public/models/man-in-polo-shirt.glb`) — Kabir & adult male extras
- **Woman in Denim Jacket** (`public/models/woman-in-denim-jacket.glb`) — Meera & projectionist
- **Older Man in Cardigan** (`public/models/older-man-in-cardigan.glb`) — Raghu

**Source:** https://vinish.dev/free-3d-models/casual-people  
**License:** Creative Commons Attribution 4.0 International (CC BY 4.0) — https://creativecommons.org/licenses/by/4.0/  
**Author:** Vinish Kapoor (`vinish.dev`)

### Modifications Made
- Downloaded locally into `public/models/` for offline reliability.
- Loaded via Three.js `GLTFLoader` and cloned per character using `SkeletonUtils.clone`.
- Scaled to Noorabad character heights and grounded with soles at `y = 0`.
- Blended built-in `Idle`, `Walk`, and `Run` skeletal clips with `AnimationMixer`.
- Added procedural bone overrides for seated driving (hands gripping steering wheel, knees bent), relaxed passenger poses, head gaze into turns, and the signature mirror-reach / two-taps gesture sequence.
- Kept custom procedural fallback rigs for offline loading errors, headless unit tests, and grounded sleeping figures / protected children on mats & razai quilts.

## Voices
All character voices are synthetic. They were generated locally with the stock Hindi voices of [Kokoro-82M](https://huggingface.co/hexgrad/Kokoro-82M) (Apache License 2.0) through [kokoro-onnx](https://github.com/thewh1teagle/kokoro-onnx) (MIT), then pitch-shifted and filtered with FFmpeg. No real person's voice was recorded, cloned or imitated. The lines are original and are spoken by fictional characters. Rebuild with `tools/build-voices.py`; check with `tools/check-voices.py`.

## Sound effects
Trimmed, looped, resampled to 32 kHz mono and compressed for this game. Files are in `public/audio/sfx/`.

| Files | Source | Author | Licence |
| --- | --- | --- | --- |
| `engine`, `start`, `horn`, `door` | [Car sound effects pack](https://opengameart.org/content/car-sound-effects-pack-low-quality) | GGBotNet | CC0 |
| `crash_*`, `glass`, `wood_*`, `tin` | [75 CC0 breaking / falling / hit SFX](https://opengameart.org/content/75-cc0-breaking-falling-hit-sfx) | rubberduck | CC0 |
| `siren` | [Sirens and alarm noise](https://opengameart.org/content/sirens-and-alarm-noise) | aquinn | CC0 |
| `rain` | [Amb rain loop 1](https://opengameart.org/content/amb-rain-loop-1) | Kresiek The Furry | CC0 |
| `skid` | [Car tire squeal skid loop](https://opengameart.org/content/car-tire-squeal-skid-loop), from a CC0 recording by audible-edge | qubodup | [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/) |
