# Genesis 3D — Living Neuroevolution Observatory

> **Real-time 3D artificial-life & NEAT neuroevolution world** built with **TypeScript, Three.js, Custom GLSL Shaders, Web Workers, Web Audio, React, and Vitest**.

All **5 Milestones Complete**: an interactive artificial-life island where 6 anatomical dinosaur archetypes controlled by evolving NEAT neural networks forage, hunt, sleep under moonlight, adapt to Ice Age / Meteor / Drought catastrophes, react in real time to your **Field Lab** god tools, and let you expand any creature's live **3D Neural Studio**.

---

## Architecture

```text
src/
├── sim/                     # Pure deterministic simulation (0 DOM/Three.js coupling)
│   ├── prng.ts              # Mulberry32 PRNG & 2D seeded fBM / ridged multifractal noise
│   ├── terrain.ts           # Procedural 160x160 biome island + live terrain sculpting & oasis fertility
│   ├── spatialHash.ts       # Uniform O(1) 2D spatial hash grid for neighbor radius queries
│   ├── neat.ts              # Full NEAT (DAG eval + zero-allocation compiled network, crossover, speciate)
│   ├── ecosystemTypes.ts    # Transferable Float32Array strides, beacons, sensors, FieldTool & Worker API
│   ├── ecosystem.ts         # NEAT engine (6 morphs, sleep, catastrophes, beacons, cloning, lab sliders)
│   ├── benchmark.ts         # Deterministic CSV/JSON evolution telemetry & headless benchmarks
│   └── ecosystem.worker.ts  # Off-thread 30Hz physics, neural inference & live sandbox command host
│
├── render/                  # High-performance Three.js renderer (12 draw calls default at 60 FPS)
│   ├── skyShader.ts         # Custom Rayleigh/Mie GLSL twilight/day/moonlit sky dome + starfield
│   ├── terrainMesh.ts       # Biome vertex-colored mesh + live sculpting sync & climate morphing
│   ├── waterShader.ts       # Custom GLSL ocean (Beer-Lambert depth, moonlight glint, Arctic frost)
│   ├── floraRenderer.ts     # Instanced conifer forest & boulders with live regrounding on sculpt
│   ├── ecosystemRenderer.ts # 6 dinosaur InstancedMeshes, prehistoric cycads, sleep pose & selection ring
│   ├── fieldLabRenderer.ts  # 3D brush reticle, lure/hazard beacons, vision rays & migration trails
│   ├── catastropheVfx.ts    # Snowfall particles, fiery meteor bolide & shockwave ring VFX
│   └── WorldScene.ts        # WebGLRenderer, Raycaster picking, painting, Follow Cam & Timer
│
├── audio/
│   └── soundscape.ts        # Lazy procedural Web Audio (ocean surf, glacial wind, night chorus, boom)
│
├── components/
│   ├── NeuralBrain3D.tsx        # Interactive 3D NEAT graph with hover tooltips & disabled-gene view
│   ├── BrainInspectorPanel.tsx  # Compact left drawer with Follow, Clone x3 & collapsible accordions
│   ├── BrainModal.tsx           # Expanded 3D Neural Studio modal with full live synapse weight matrix
│   ├── FieldLabDrawer.tsx       # Collapsible bottom-left Field Lab & Evolution Lab (+30s fast-forward)
│   └── SpeciesCladogram.tsx     # Interactive SVG phylogenetic tree with clickable clade leaders
│
└── App.tsx                  # Uncluttered Oceanic Field Observatory HUD
```

---

## Key Highlights

- **Field Lab God Tools (collapsed by default):** Sculpt mountains or dig ocean channels in real time (`Raise` / `Lower`), paint lush emerald oasis fertility (`Oasis`), drop mature cycads (`Drop food`), spawn any of the 6 dinosaur archetypes, place `Lure` / `Hazard` beacons, or fast-forward `+30s` with tunable `Mutation rate`, `Metabolism`, and `Flora abundance`.
- **3D Neural Studio & Live Sensory Rays:** Click any dinosaur to inspect its NEAT network (`Follow`, `Clone ×3`, collapsible sensory/synapse accordions, and full `Neural Studio` modal with node hover tooltips, disabled gene history, and sorted synapse weight matrix) while live 3D vision rays display what it perceives on the island.
- **Moonlit Night & Climate Catastrophes:** Overhead moonlight with circadian dinosaur sleep poses, glowing cycads, **Ice Age**, **Meteor Strike**, **Severe Drought**, **Migration Trails**, optional procedural **Web Audio**, and **CSV/JSON** export.

---

## Verified Test Suite (`Vitest`)

Built following **Test-Driven Development** (`tests/`):
- `tests/terrain.test.ts` — deterministic heightfields, ocean rim invariance, bilinear sampling, grounded flora, and live sculpting/oasis/channel invariants.
- `tests/spatialHash.test.ts` — O(1) spatial hash radius queries validated against brute-force reference.
- `tests/neat.test.ts` — innovation deduplication, DAG eval, compiled parity, mutations, crossover & speciation.
- `tests/ecosystem.test.ts` — foraging, predation, NEAT generations, morph diversity, lineage, brain inspection, sleep, catastrophes, CSV/JSON export, food drops, exact spawning, cloning, beacons, live sculpt sync, Evolution Lab parameters, fast-forward & 3D sensor rays.

```bash
npm install
npm test      # 26/26 passing
npm run dev   # Launch local 3D observatory
npm run build # Production tsc + Vite bundle (Vercel ready)
```

---

## License & Copyright

Copyright (c) 2026 **Giovanni Giove (TheRealGGIOVI)**. All Rights Reserved.  
Published strictly for academic evaluation, technical portfolio review, and educational inspection. See [LICENSE](LICENSE).
