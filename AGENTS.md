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
- **Voxel Grid:** `24 × 24 × 6` (`3456` cells) stored in flat 1D TypedArrays: `index = x + z * 24 + y * 576` (`x: 0..23`, `z: 0..23`, `y: 0..5`).
- **I/O Contract:** Accept only typed command objects (`PlaceBlockCmd`, `BuildCmd`, `MoveSquadCmd`, `TriggerSluiceCmd`). Output state buffers and typed events (`BlockCollapsedEvent`, `WaveEvent`, `DeliveryEvent`).
- **Data-Driven:** Zero magic numbers in logic; load all stats/recipes from `packages/shared-data/*.json`.
- **Modularity:** Keep files under 250 lines inside `grid/`, `water/`, `economy/`, `combat/`.

## 3. Domain Mechanics
- **Island Shape:** Organic island mask inside `24×24`; outer cells are deep sea (`Y=0` water source).
- **Gravity:** Solid blocks at `Y > 0` require a solid block at `Y - 1`; unsupported columns collapse immediately.
- **Hydraulics:** Cell water level `0..4`, ticks every `200ms`. Dry sand erodes in `2s` on water contact. Sluices opened from `Y >= 2` spawn a Wave (erodes dry sand, knocks squads back 2 tiles, deals fall/drowning damage).
- **Logistics:** Buildings push requests to `LogisticsManager`; free carriers pathfind (A*) to transport crates. Turrets hold max `10` ammo and require physical carrier resupply in combat.
- **Combat:** Player-triggered assault waves (no timer), `20%` slow-mo while aiming squad orders, `1×1` grid-snapped squads with facing direction.

## 4. `client-web` Rules
- **Renderer:** Pure Three.js (NO `@react-three/fiber`). Render sand/terrain using Dual Grid / Marching Squares rounded bevels (Townscaper / Bad North style) via `InstancedMesh` or merged smooth meshes. Interpolate entity transforms between ticks.
- **Threading:** Run `SimulationEngine` in a Web Worker; pass buffers via `Transferable`.
- **UI:** React + Tailwind + Zustand for 2D HUD only. Throttle state sync to `250ms` (4 Hz).

## 5. Testing Policy (Minimal & High-Value Only)
- **Write tests ONLY for critical core-sim algorithms:** A* pathfinding (diagonal corner-cutting, stairs), gravity collapse, water erosion/waves, and production/logistics math.
- **FORBIDDEN:** Do NOT write unit/component tests for client-web (Three.js rendering, React UI, Zustand stores), trivial getters/setters, or repetitive edge-case permutations.
- **Conciseness:** Keep test suites under 3–5 focused assertions per module; do not create mock-heavy test boilerplate unless explicitly asked.
