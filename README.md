# Genesis 3D — Living Neuroevolution Observatory

> **Real-time 3D artificial-life & NEAT neuroevolution world** built with **TypeScript, Three.js, Custom GLSL Shaders, Web Workers, React, and Vitest**.

All **4 Milestones Complete**: an interactive artificial-life island where 6 anatomical dinosaur archetypes controlled by evolving NEAT neural networks forage, hunt, sleep under moonlight, adapt to Ice Age / Meteor / Drought catastrophes, and let you inspect any creature's live 3D brain or export reproducible CSV/JSON benchmarks.

---

## Architecture

```text
src/
├── sim/                     # Pure deterministic simulation (0 DOM/Three.js coupling)
│   ├── prng.ts              # Mulberry32 PRNG & 2D seeded fBM / ridged multifractal noise
│   ├── terrain.ts           # Procedural 160x160 biome island, fertility field & flora spawns
│   ├── spatialHash.ts       # Uniform O(1) 2D spatial hash grid for neighbor radius queries
│   ├── neat.ts              # Full NEAT (DAG eval + zero-allocation compiled network, crossover, speciate)
│   ├── ecosystemTypes.ts    # Transferable Float32Array strides, climate state & Worker protocol
│   ├── ecosystem.ts         # NEAT ecological engine (6 morphs, circadian sleep, catastrophes, lineage)
│   ├── benchmark.ts         # Deterministic CSV/JSON evolution telemetry & headless benchmarks
│   └── ecosystem.worker.ts  # Off-thread 30Hz physics, neural inference & climate simulation host
│
├── render/                  # High-performance Three.js renderer (12–14 draw calls at 60 FPS)
│   ├── skyShader.ts         # Custom Rayleigh/Mie GLSL twilight/day/moonlit sky dome + starfield
│   ├── terrainMesh.ts       # Biome vertex-colored mesh + live Ice Age / Drought / Crater morphing
│   ├── waterShader.ts       # Custom GLSL ocean (Beer-Lambert depth, moonlight glint, Arctic frost)
│   ├── floraRenderer.ts     # Instanced conifer forest & coastal boulders (2 draw calls)
│   ├── ecosystemRenderer.ts # 6 dinosaur InstancedMeshes, prehistoric cycads, sleep pose & selection ring
│   ├── catastropheVfx.ts    # Snowfall particles, fiery meteor bolide & shockwave ring VFX
│   └── WorldScene.ts        # WebGLRenderer, Raycaster click picking, Follow Cam, OrbitControls & Timer
│
├── components/
│   ├── NeuralBrain3D.tsx    # Interactive 3D NEAT topology & live synapse activation visualizer
│   └── SpeciesCladogram.tsx # Interactive SVG phylogenetic tree with clickable clade leader selection
│
└── App.tsx                  # Oceanic Field Observatory HUD (Census, Cladogram, Climate & CSV/JSON export)
```

---

## Features & NEAT Neuroevolution

- **6 Anatomical Dinosaur Archetypes:** *Sauropod*, *Stegosaur*, *Ceratopsian*, *Velociraptor*, *Allosaur*, and *Spinosaur* with countershaded skin, genetic proportions, articulated stride gaits, and curled breathing sleep poses at night.
- **Circadian Moonlight & Sleep:** Luminous overhead moonlight illuminates nocturnal coastlines and sleeping dinosaurs while cutting metabolic drain during night rest; bioluminescent cycad buds glow softly across meadows.
- **Interactive 3D Brain Inspector & Follow Cam:** Click any dinosaur (or `?inspect=champion`) to orbit its live NEAT network (`10` sensory inputs + `Bias` -> hidden layers -> `Turn / Throttle / Repro` outputs) and follow it across the island.
- **Climate Catastrophes & Telemetry Export:** Trigger **Ice Age Glaciation**, **Meteor Strike**, or **Severe Drought**, explore species branching in the **Cladogram**, and download reproducible **JSON / CSV** telemetry reports.

---

## Verified Test Suite (`Vitest`)

Built following **Test-Driven Development** (`tests/`):
- `tests/terrain.test.ts` — deterministic heightfields, ocean rim invariance, bilinear height sampling & biome classification, grounded flora bounds.
- `tests/spatialHash.test.ts` — O(1) spatial hash radius queries validated against brute-force reference.
- `tests/neat.test.ts` — innovation deduplication, cycle-free feed-forward evaluation, zero-allocation `compileGenome`/`evaluateCompiled` parity, split-edge `mutateAddNode`, crossover & speciation.
- `tests/ecosystem.test.ts` — deterministic spawns, foraging, predation, NEAT generations, morphological diversity, phylogenetic lineage, live brain inspection, nocturnal circadian sleep, Ice Age/Drought/Meteor catastrophes, and CSV/JSON benchmark export.

```bash
npm install
npm test      # 22/22 passing
npm run dev   # Launch local 3D observatory
npm run build # Production tsc + Vite bundle (Vercel ready)
```

---

## License & Copyright

Copyright (c) 2026 **Giovanni Giove (TheRealGGIOVI)**. All Rights Reserved.  
Published strictly for academic evaluation, technical portfolio review, and educational inspection. See [LICENSE](LICENSE).
