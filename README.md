# Genesis 3D — Living Neuroevolution Observatory

> **Real-time 3D artificial-life & NEAT neuroevolution world** built with **TypeScript, Three.js, Custom GLSL Shaders, React, and Vitest**.

Currently at **Milestone 1** (World Engine + Verified Pure NEAT Core): a deterministic procedural biome island rendered at **60 FPS** in just **5 draw calls**, backed by a pure TypeScript NEAT neuroevolution engine (`src/sim/`) with zero DOM/Three.js coupling.

---

## Architecture (Milestone 1)

```text
src/
├── sim/                     # Pure deterministic simulation (0 DOM/Three.js coupling)
│   ├── prng.ts              # Mulberry32 PRNG & 2D seeded fBM / ridged multifractal noise
│   ├── terrain.ts           # Procedural 160x160 biome island, fertility field & flora spawns
│   ├── spatialHash.ts       # Uniform O(1) 2D spatial hash grid for neighbor radius queries
│   └── neat.ts              # Full NEAT (InnovationTracker, DAG feed-forward eval, crossover, speciate)
│
├── render/                  # High-performance Three.js renderer (5 draw calls total)
│   ├── skyShader.ts         # Custom Rayleigh/Mie GLSL twilight/day/night sky dome + starfield
│   ├── terrainMesh.ts       # Displaced biome vertex-colored mesh + height DataTexture export
│   ├── waterShader.ts       # Custom GLSL ocean (Beer-Lambert depth, shoreline foam, Fresnel)
│   ├── floraRenderer.ts     # Instanced conifer forest & coastal boulders (2 draw calls)
│   └── WorldScene.ts        # WebGLRenderer, ACES Filmic, OrbitControls, Three.js Timer & GPU cleanup
│
└── App.tsx                  # Minimalist Oceanic Field Observatory dock (time scrubber, camera presets)
```

---

## Verified Test Suite (`Vitest`)

Built following **Test-Driven Development** (`tests/`):
- `tests/terrain.test.ts` — deterministic heightfields, ocean rim invariance, bilinear height sampling & biome classification, grounded flora bounds.
- `tests/spatialHash.test.ts` — validates O(1) spatial hash radius queries against brute-force reference across 320 entities.
- `tests/neat.test.ts` — innovation deduplication, cycle-free feed-forward evaluation, split-edge `mutateAddNode`, weight/topology mutations, fitter-biased crossover & speciation.

```bash
npm install
npm test      # 9/9 passing
npm run dev   # Launch local 3D observatory
npm run build # Production tsc + Vite bundle
```

---

## Roadmap
- **Milestone 1 (Complete):** Pure NEAT core, procedural biome island, custom GLSL ocean & solar sky dome, instanced flora, observatory controls.
- **Milestone 2 (Next):** Autonomous Herbivore & Predator creatures powered by Web Worker NEAT brains (`InstancedMesh` locomotion & foraging).
- **Milestone 3:** Interactive 3D Neural Brain Visualizer on click + real-time Species Cladogram & Fitness telemetry.
- **Milestone 4:** Environmental Catastrophes (Glaciation, Meteor Impact, Drought) & Natural Selection stress tools.

---

## License & Copyright

Copyright (c) 2026 **Giovanni Giove (TheRealGGIOVI)**. All Rights Reserved.  
Published strictly for academic evaluation, technical portfolio review, and educational inspection. See [LICENSE](LICENSE).
