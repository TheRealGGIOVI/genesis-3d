# Genesis 3D — Living Neuroevolution Observatory

> **Real-time 3D artificial-life & NEAT neuroevolution world** built with **TypeScript, Three.js, Custom GLSL Shaders, Web Workers, React, and Vitest**.

Currently at **Milestone 3** (Realistic Diverse Dinosaurs + Click-to-Inspect 3D NEAT Brain + Species Cladogram): autonomous herbivores and predators across **6 anatomical dinosaur archetypes** evolve in real time inside a dedicated Web Worker while you click any creature to follow it and watch its 3D neural network fire live.

---

## Architecture (Milestone 3)

```text
src/
├── sim/                     # Pure deterministic simulation (0 DOM/Three.js coupling)
│   ├── prng.ts              # Mulberry32 PRNG & 2D seeded fBM / ridged multifractal noise
│   ├── terrain.ts           # Procedural 160x160 biome island, fertility field & flora spawns
│   ├── spatialHash.ts       # Uniform O(1) 2D spatial hash grid for neighbor radius queries
│   ├── neat.ts              # Full NEAT (DAG eval + zero-allocation compiled network, crossover, speciate)
│   ├── ecosystemTypes.ts    # Transferable Float32Array strides, brain snapshots, lineage & Worker protocol
│   ├── ecosystem.ts         # Calmer NEAT ecological engine (6 dinosaur morphs, lineage, live brain export)
│   └── ecosystem.worker.ts  # Off-thread 30Hz physics, neural inference & creature inspection host
│
├── render/                  # High-performance Three.js renderer (<= 15 draw calls)
│   ├── skyShader.ts         # Custom Rayleigh/Mie GLSL twilight/day/night sky dome + starfield
│   ├── terrainMesh.ts       # Displaced biome vertex-colored mesh + height DataTexture export
│   ├── waterShader.ts       # Custom GLSL ocean (Beer-Lambert depth, shoreline foam, Fresnel)
│   ├── floraRenderer.ts     # Instanced conifer forest & coastal boulders (2 draw calls)
│   ├── ecosystemRenderer.ts # 6 anatomical dinosaur InstancedMeshes, prehistoric cycads & selection ring
│   └── WorldScene.ts        # WebGLRenderer, Raycaster click picking, Follow Cam, OrbitControls & Timer
│
├── components/
│   ├── NeuralBrain3D.tsx    # Interactive 3D NEAT topology & live synapse activation visualizer
│   └── SpeciesCladogram.tsx # Interactive SVG phylogenetic tree with clickable clade leader selection
│
└── App.tsx                  # Oceanic Field Observatory HUD + left Neural Inspector drawer
```

---

## Dinosaur Archetypes & Neuroevolution

- **Herbivores:** Sauropod, Stegosaur (staggered dorsal plates + thagomizer), Ceratopsian (cranial frill + brow/nasal horns)
- **Predators:** Velociraptor (feathered tail-fan + sickle posture), Allosaur (heavy theropod skull + jaw), Spinosaur (curved neural sail)
- **NEAT Brains:** 10 sensory inputs (`Energy`, `Speed`, `Altitude`, `Water fwd/L/R`, `Target prox/sin/cos`, `Threat/Rival`) + `Bias` -> evolving hidden layers -> 3 motor outputs (`Turn`, `Throttle`, `Repro`)

---

## Verified Test Suite (`Vitest`)

Built following **Test-Driven Development** (`tests/`):
- `tests/terrain.test.ts` — deterministic heightfields, ocean rim invariance, bilinear height sampling & biome classification, grounded flora bounds.
- `tests/spatialHash.test.ts` — validates O(1) spatial hash radius queries against brute-force reference across 320 entities.
- `tests/neat.test.ts` — innovation deduplication, cycle-free feed-forward evaluation, zero-allocation `compileGenome`/`evaluateCompiled` parity, split-edge `mutateAddNode`, weight/topology mutations, fitter-biased crossover & speciation.
- `tests/ecosystem.test.ts` — deterministic land spawns, herbivore foraging, predator captures, NEAT generation & topological growth, morphological diversity & role-valid scaling, persistent phylogenetic lineage tracking, and live NEAT brain inspection + deceased fallback.

```bash
npm install
npm test      # 18/18 passing
npm run dev   # Launch local 3D observatory
npm run build # Production tsc + Vite bundle
```

---

## Roadmap
- **Milestone 1 (Complete):** Pure NEAT core, procedural biome island, custom GLSL ocean & solar sky dome, instanced flora, observatory controls.
- **Milestone 2 (Complete):** Autonomous Herbivore & Predator creatures powered by Web Worker NEAT brains (`InstancedMesh` locomotion, foraging, speciation & live census HUD).
- **Milestone 3 (Complete):** 6 anatomical dinosaur archetypes, raycast click-to-inspect + Follow Cam, live 3D NEAT Brain Visualizer & interactive Species Cladogram.
- **Milestone 4 (Next):** Environmental Catastrophes (Glaciation, Meteor Impact, Drought) + Reproducible Evolution Benchmarks + Vercel deployment.

---

## License & Copyright

Copyright (c) 2026 **Giovanni Giove (TheRealGGIOVI)**. All Rights Reserved.  
Published strictly for academic evaluation, technical portfolio review, and educational inspection. See [LICENSE](LICENSE).
