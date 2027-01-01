# AGENTS.md — Sandtide

## 1. Monorepo Architecture (STRICT)
```text
packages/
├── shared-data/   # Pure JSON configs (buildings, units, materials, recipes). No TS code.
├── core-sim/      # Headless deterministic simulation. Zero DOM/Web/Three/React imports.
└── client-web/    # Web Worker + pure Three.js renderer + React/Tailwind HUD.
```
- **Entry points:** `core-sim/src/SimulationEngine.ts` (`step`), `core-sim/src/index.ts` (public API), `client-web/src/main.tsx`.
- **Adding a building:** entry in `shared-data/economy.json` + `core-sim/src/economy/buildings/BuildingTypes.ts` + model in `client-web/src/renderer/buildings/`.

## 2. `core-sim` Rules (C# / Unity Portable)
Write all `packages/core-sim` code for 1:1 translation to C#:
- **Forbidden:** `any`, dynamic dictionaries (`{ [k: string]: any }`), `Proxy`, `Reflect`, `window`, `document`, `THREE`, `setTimeout`, `setInterval`, `Date.now()`, `Math.random()`.
- **Required:** Strict `class`/`interface`, numeric `enum`, `TypedArrays` (`Uint8Array`, `Int16Array`, `Float32Array`), `Map<number, T>`, `Set<number>`.
- **Determinism:** `SeededRandom` only. State advances only via `SimulationEngine.step(fixedDeltaMs)` (10 Hz economy/water, 20 Hz combat).
- **Voxel Grid:** Flat 1D TypedArrays (`index = x + z * width + y * width * depth`). Default `24 × 24 × 6`, scalable (`48 × 48 × 8`).
- **I/O:** typed commands in (`PlaceBlockCmd`, `BuildCmd`, `MoveSquadCmd`, `TriggerSluiceCmd`); state buffers and typed events out (`BlockCollapsedEvent`, `WaveEvent`, `DeliveryEvent`).
- **Data-Driven:** no magic numbers in logic; all stats, costs, recipes, buffer sizes, timings and `nutrition` load from `packages/shared-data/*.json`.
- **Modularity:** files under 250 lines inside `grid/`, `water/`, `economy/`, `combat/`.

## 3. Domain Mechanics
- **Biomes (coast → interior):**
  1. **Beach Shore (`Y=0..1`, `DrySand`/`WetSand`):** landing, piers, fishing, salt, sand quarrying. Dry sand erodes in `2s` on water contact.
  2. **Tropical Grove (`Y=1..2`, `GrassSoil`):** forest (`ForestTree`), farms, crab farms. Resists normal water flow.
  3. **Rocky Plateau (`Y=2..5`, `Rock`):** indestructible/high-HP stone, mines, quarries, citadel with narrow chokepoints.
- **Props Layer:** `propType: Uint8Array` (`0=None`, `1=PalmTree`, `2=ForestTree`, `3=Boulder`, `4=OreVein`, `5=SugarCaneCrop`, `6=GraniteDeposit`, `7=WheatCrop`) and `propGrowth: Uint8Array` (`1..100`). Trees and boulders block `A*` until harvested; crops are walkable but block buildings and roads; ore veins and granite deposits are non-blocking markers.
- **Living field farms (`CaneFarm`, `WheatFarm`):** a `2×2` farm claims circular fields around it (`fieldCount`/`fieldRadius` from `economy.json`), reserving their cells in flat `fieldMask: Uint8Array` (walkable, closed to buildings, roads and block edits). The shared `FarmWorker` lives `Inside`, emerges to harvest mature beds (`propGrowth >= 100`, bed resets to `minGrowth`) into the configured output, plants free cells of its own fields when no bed is mature, and returns `Inside` when idle. Harvest/plant timings and crop growth come from `economy.json` / `terrain.json`. Demolition clears fields, crops and mask; placement rejects with `NotEnoughFieldSpace`.
- **Workshops & heavy industry:** `Windmill`, `Bakery`, `PigFarm`, `Smokehouse`, `Distillery`, `Smeltery`, `PowderMill`, `Mint` use the generic `Workshop`. `CoalMine` on `SlopeRock` (endless rock); `IronMine` on `SlopeRock` next to a finite `OreVein` (`depositDamage` per cycle). Mines and quarry consume `Food`; where `boostInput` is set, `Rum` speeds the cycle. All recipes, costs, sizes, buffers and boosts (including `FalconetTurret` and `Shieldbearers`) live in `economy.json`.
- **Trading Pier (`TradingPier`):** `3×3` over open sea (`waterFootprint: true`). Straight plank boardwalk (max `boardwalkMaxLength`) from the rotated access side to the first `Beach` cell: 1–4 water cells ending in a landing cell cleared of trees; roads/carriers connect at the shore end via `boardwalkAccessLayout` (`getDoorPoint/getLanternPoint`). Offers come from `economy.json → tradingPier.offers` via `TradingPierConfig`; carriers deliver the input and haul the output. Offers switch via `SET_TRADE_OFFER` only while idle, moving unspent input to the output buffer if it fits. `Building.acceptsInput/providesOutput` let dynamic buildings override static `BuildingDef` recipes.
- **Gravity:** solid blocks at `Y > 0` require a solid block at `Y - 1`; unsupported columns collapse immediately.
- **Hydraulics:** cell water `0..4`, ticks every `200ms`. Sluices opened at `Y >= 2` spawn a Wave (erodes dry sand, knocks squads back 2 tiles, deals fall/drowning damage).
- **Logistics:** buildings push requests to `LogisticsManager`; free carriers pathfind (8-dir A* without corner-cutting) to move crates. Turrets hold max `10` ammo and need physical carrier resupply in combat.
- **Combat:** `3m` raid timer, `20%` slow-mo while aiming squad orders, `1×1` grid-snapped squads with facing direction.
- **Building visuals:** models, buffer-driven visuals and previews are documented in `documents/BUILDING_STYLE_GUIDE.md`; do not duplicate visual specs here.

## 4. `client-web` Rules
- **Renderer:** pure Three.js (NO `@react-three/fiber`). Terrain/water via smoothed surface mesh / `InstancedMesh` with vertex-color transitions (sand → grass → rock) and jittered props. Interpolate entity transforms between ticks.
- **Threading:** `SimulationEngine` in a Web Worker; buffers passed via `Transferable`.
- **UI:** React + Tailwind + Zustand for 2D HUD only. Throttle state sync to `250ms` (4 Hz).

## 5. Testing Policy (Minimal & High-Value Only)
- Tests ONLY for critical `core-sim` algorithms: 8-dir A* pathfinding, gravity collapse, water erosion/waves, production/logistics math. Max 3–5 focused assertions per module.
- FORBIDDEN: tests for `client-web` (Three.js, React UI, Zustand), trivial getters/setters, repetitive edge cases.

## 6. DRY & Code Reuse Policy
- Never duplicate existing functions, math helpers, noise generators or grid formulas; write new logic only when nothing suitable exists.
- Before adding a helper, search existing files; extract reusable helpers to `packages/core-sim/src/utils/` (pure logic) or `packages/client-web/src/utils/` (rendering/DOM) and import them everywhere.
- `core-sim/src/utils/` stays 100% pure, C#-portable TypeScript with zero `client-web` or browser imports.
