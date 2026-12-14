# Genesis 3D — Living Neuroevolution Observatory

> **Real-time 3D artificial-life & NEAT neuroevolution world** built with **TypeScript, Three.js, Custom GLSL Shaders, Web Workers, React, and Vitest**.

Currently at **Milestone 2** (Living Ecosystem Simulation + Web Worker + Instanced 3D Wildlife): hundreds of autonomous NEAT-controlled herbivores and predators roam, forage, hunt, reproduce, and speciate across a procedural biome island in real time at **60 FPS** in just **8 draw calls**.

---

## Architecture (Milestone 2)

```text
src/
├── sim/                     # Pure deterministic simulation (0 DOM/Three.js coupling)
│   ├── prng.ts              # Mulberry32 PRNG & 2D seeded fBM / ridged multifractal noise
│   ├── terrain.ts           # Procedural 160x160 biome island, fertility field & flora spawns
│   ├── spatialHash.ts       # Uniform O(1) 2D spatial hash grid for neighbor radius queries
│   ├── neat.ts              # Full NEAT (DAG eval + zero-allocation compiled network, crossover, speciate)
│   ├── ecosystemTypes.ts    # Transferable Float32Array strides & Web Worker message contract
│   ├── ecosystem.ts         # NEAT ecological engine (foraging, predation, speciation, homeostasis)
│   └── ecosystem.worker.ts  # Off-thread 30Hz physics & neural inference loop (1x / 2x / 4x speeds)
│
├── render/                  # High-performance Three.js renderer (8 draw calls total)
│   ├── skyShader.ts         # Custom Rayleigh/Mie GLSL twilight/day/night sky dome + starfield
│   ├── terrainMesh.ts       # Displaced biome vertex-colored mesh + height DataTexture export
│   ├── waterShader.ts       # Custom GLSL ocean (Beer-Lambert depth, shoreline foam, Fresnel)
│   ├── floraRenderer.ts     # Instanced conifer forest & coastal boulders (2 draw calls)
│   ├── ecosystemRenderer.ts # Smoothly interpolated 3D Herbivores, Predators & Nutrient Blooms (3 draw calls)
│   └── WorldScene.ts        # WebGLRenderer, OrbitControls, Three.js Timer, Worker host & GPU cleanup
│
└── App.tsx                  # Oceanic Field Observatory HUD (census, population sparkline, 1x/2x/4x & solar controls)
```

---

## Verified Test Suite (`Vitest`)

Built following **Test-Driven Development** (`tests/`):
- `tests/terrain.test.ts` — deterministic heightfields, ocean rim invariance, bilinear height sampling & biome classification, grounded flora bounds.
- `tests/spatialHash.test.ts` — validates O(1) spatial hash radius queries against brute-force reference across 320 entities.
- `tests/neat.test.ts` — innovation deduplication, cycle-free feed-forward evaluation, zero-allocation `compileGenome`/`evaluateCompiled` parity, split-edge `mutateAddNode`, weight/topology mutations, fitter-biased crossover & speciation.
- `tests/ecosystem.test.ts` — deterministic land spawns, herbivore foraging, predator captures, NEAT generation & topological growth without NaNs, speciation & homeostasis floor safeguards.

```bash
npm install
npm test      # 15/15 passing
npm run dev   # Launch local 3D observatory
npm run build # Production tsc + Vite bundle
```

---

## Roadmap
- **Milestone 1 (Complete):** Pure NEAT core, procedural biome island, custom GLSL ocean & solar sky dome, instanced flora, observatory controls.
- **Milestone 2 (Complete):** Autonomous Herbivore & Predator creatures powered by Web Worker NEAT brains (`InstancedMesh` locomotion, foraging, speciation & live census HUD).
- **Milestone 3 (Next):** Interactive 3D Neural Brain Visualizer on click + real-time Species Cladogram & Fitness telemetry.
- **Milestone 4:** Environmental Catastrophes (Glaciation, Meteor Impact, Drought) & Natural Selection stress tools.

---

## License & Copyright

Copyright (c) 2026 **Giovanni Giove (TheRealGGIOVI)**. All Rights Reserved.  
Published strictly for academic evaluation, technical portfolio review, and educational inspection. See [LICENSE](LICENSE).
