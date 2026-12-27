# Asset Credits & Licenses

## Rigged 3D Human Characters

The hero cast and standing/walking adult characters use locally stored, textured, rigged GLB models created by **Vinish (vinish.dev)** under the **Creative Commons Attribution 4.0 International (CC BY 4.0)** license:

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
