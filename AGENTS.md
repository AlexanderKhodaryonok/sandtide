# AGENTS.md — Sandtide

## 1. Monorepo Architecture (STRICT)
```text
packages/
├── shared-data/   # Pure JSON configs (buildings, units, materials, recipes). No TS code.
├── core-sim/      # Headless deterministic simulation. Zero DOM/Web/Three/React imports.
└── client-web/    # Web Worker + pure Three.js renderer + React/Tailwind HUD.
```

## 2. `core-sim` Rules (C# / Unity Portable)
Write all `packages/core-sim` code for 1:1 translation to C#:
- **Forbidden:** `any`, dynamic dictionaries (`{ [k: string]: any }`), `Proxy`, `Reflect`, `window`, `document`, `THREE`, `setTimeout`, `setInterval`, `Date.now()`, `Math.random()`.
- **Required:** Strict `class`/`interface`, numeric `enum`, `TypedArrays` (`Uint8Array`, `Int16Array`, `Float32Array`), `Map<number, T>`, `Set<number>`.
- **Determinism:** Use `SeededRandom` only. Advance state strictly via `SimulationEngine.step(fixedDeltaMs)` (10 Hz economy/water, 20 Hz combat).
- **Voxel Grid:** Flat 1D TypedArrays (`index = x + z * width + y * width * depth`). Default MVP `24 × 24 × 6`, scalable for large islands (`48 × 48 × 8`).
- **I/O Contract:** Accept only typed command objects (`PlaceBlockCmd`, `BuildCmd`, `MoveSquadCmd`, `TriggerSluiceCmd`). Output state buffers and typed events (`BlockCollapsedEvent`, `WaveEvent`, `DeliveryEvent`).
- **Data-Driven:** Zero magic numbers in logic; load all stats/recipes from `packages/shared-data/*.json`.
- **Modularity:** Keep files under 250 lines inside `grid/`, `water/`, `economy/`, `combat/`.

## 3. Domain Mechanics
- **Island Micro-Biomes (Coast to Interior):**
  1. **Beach Shore (`Y=0..1`, `DrySand`/`WetSand`):** Landing zone, piers, fishing, salt, sand quarrying. Dry sand erodes in `2s` on water contact.
  2. **Tropical Grove (`Y=1..2`, `GrassSoil`):** Dense forest (`ForestTree`), sugarcane/algae farms, crab farms. Resists normal water flow.
  3. **Rocky Plateau (`Y=2..5`, `Rock`):** Indestructible/high-HP stone, coal/ore mines, quarries, citadel placement with narrow chokepoints.
- **Props Layer:** `propType: Uint8Array` (`0=None`, `1=PalmTree`, `2=ForestTree`, `3=Boulder`). Blocks pathfinding (`A*`) until harvested by workers.
- **Gravity:** Solid blocks at `Y > 0` require a solid block at `Y - 1`; unsupported columns collapse immediately.
- **Hydraulics:** Cell water level `0..4`, ticks every `200ms`. Sluices opened from `Y >= 2` spawn a Wave (erodes dry sand, knocks squads back 2 tiles, deals fall/drowning damage).
- **Logistics:** Buildings push requests to `LogisticsManager`; free carriers pathfind (8-directional A* without corner-cutting) to transport crates. Turrets hold max `10` ammo and require physical carrier resupply in combat.
- **Combat:** `3m` raid timer, `20%` slow-mo while aiming squad orders, `1×1` grid-snapped squads with facing direction.

## 4. `client-web` Rules
- **Renderer:** Pure Three.js (NO `@react-three/fiber`). Render terrain/water via smoothed surface mesh / `InstancedMesh` with vertex-color transitions (sand → grass → rock) and jittered props. Interpolate entity transforms between ticks.
- **Threading:** Run `SimulationEngine` in a Web Worker; pass buffers via `Transferable`.
- **UI:** React + Tailwind + Zustand for 2D HUD only. Throttle state sync to `250ms` (4 Hz).

## 5. Testing Policy (Minimal & High-Value Only)
- **Write tests ONLY for critical `core-sim` algorithms:** 8-dir A* pathfinding, gravity collapse, water erosion/waves, and production/logistics math.
- **FORBIDDEN:** Do NOT write tests for `client-web` (Three.js, React UI, Zustand), trivial getters/setters, or repetitive edge cases.
- **Conciseness:** Max 3–5 focused assertions per module.

## 6. DRY & Code Reuse Policy
- **No Code Duplication:** Never duplicate existing functions, math helpers, noise generators, or grid formulas. Write new logic ONLY when no suitable implementation exists in the codebase.
- **Extract to `utils/`:** Before implementing a helper, search existing files. If a reusable function already exists inside a specific module (e.g., noise, clamping, coordinate conversion, mesh helpers), extract it into a shared `utils/` folder (`packages/core-sim/src/utils/` for pure logic, `packages/client-web/src/utils/` for rendering/DOM helpers) and import it everywhere.
- **Respect Package Boundaries:** Keep `core-sim/src/utils/` 100% pure TypeScript (C#-portable) with zero imports from `client-web` or browser APIs.

