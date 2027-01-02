# AGENTS.md — Sandtide

## 1. Monorepo Architecture (STRICT)
```text
packages/
├── shared-data/   # Pure JSON configs (buildings, units, materials, recipes). No TS code.
├── core-sim/      # Headless deterministic simulation. Zero DOM/Web/Three/React imports.
└── client-web/    # Pure Three.js renderer + React/Zustand HUD (inline styles); simulation runs on the main thread.
```
- **Entry points:** `core-sim/src/SimulationEngine.ts` (`executeCommand`, `update`, `step`, `drainEvents`), `core-sim/src/index.ts` (public API), `client-web/src/main.tsx`.
- **Adding a building:** entry in `shared-data/economy.json` + name in `BUILDING_NAMES` (`core-sim/src/economy/buildings/BuildingDefFields.ts`) + `BuildingType` member in `core-sim/src/economy/buildings/BuildingEnums.ts` + a case in `createBuilding` (`core-sim/src/economy/buildings/BuildingFactory.ts`; `BuildingManager.create` delegates to it) + model in `client-web/src/renderer/buildings/` wired in `client-web/src/renderer/BuildingRenderer.ts` and described in `documents/BUILDING_STYLE_GUIDE.md`. Plain timed workshops need no class file: `new Workshop(id, BuildingType.X, …)`.

## 2. `core-sim` Rules (C# / Unity Portable)
Write all `packages/core-sim` code for 1:1 translation to C#:
- **Forbidden:** `any`, dynamic dictionaries (`{ [k: string]: any }`), `Proxy`, `Reflect`, `window`, `document`, `THREE`, `setTimeout`, `setInterval`, `Date.now()`, `Math.random()`.
- **Required:** Strict `class`/`interface`, numeric `enum`, `TypedArrays` (`Uint8Array`, `Int16Array`, `Float32Array`), `Map<number, T>`, `Set<number>`.
- **Determinism:** `SeededRandom` only. State advances only through `SimulationEngine`: `step()` runs exactly one economy tick (10 Hz) including its two combat ticks (20 Hz); `update(deltaMs)` accumulates real time and drives the same ticks at the rates from `grid.json`.
- **Voxel Grid:** Flat 1D TypedArrays (`index = x + z * width + y * width * depth`). Dimensions come from `shared-data/grid.json` (currently `608 × 608 × 20`).
- **Heightmap World (`core-sim/src/world/`):** 2D layer over `HeightmapGrid`: `WorldState` owns flat `width * depth` occupancy masks, `NaturalObjectManager` holds whole natural objects, `HeightmapPathfinder`/`HeightmapRoadPlanner`/`HeightmapRoadGraph` handle cell A* and roads, `BuildingPlacement`/`BoardwalkPlacement`/`FarmFields` handle placement and reservations. `BuildingManager`, building classes, farms, logistics, carriers and `Walker` run on it; `SimulationEngine`, combat and `client-web` still use the legacy voxel grid and are ported in later stages.
- **I/O:** typed commands in through `executeCommand(SimCommand)` (`PLACE_BLOCK`, `BUILD_ROAD`, `REMOVE_ROAD`, `BUILD`, `MOVE_TEST_UNIT`, `RECRUIT_SQUAD`, `HIRE_CARRIER`, `SET_TRADE_OFFER`, `MOVE_SQUAD`; `START_ASSAULT` is legacy and to be removed with raid waves); state readable from the engine's systems, typed events out through `drainEvents()` (`SimEvent`: `BlockCollapsedEvent`, `DeliveryEvent`, combat events).
- **Data-Driven:** no magic numbers in logic; all stats, costs, recipes, buffer sizes, timings and `nutrition` load from `packages/shared-data/*.json`.
- **Modularity:** files under 250 lines inside `grid/`, `economy/`, `combat/`, `world/`.

## 3. Domain Mechanics
- **Biomes (coast → interior):**
  1. **Beach Shore (`Y=0..1`, `DrySand`/`WetSand`):** landing, piers, fishing; salt works and sand quarrying are planned. Wet sand stays static at the shore; dry sand does not erode.
  2. **Tropical Grove (`Y=1..2`, `GrassSoil`):** forest (`ForestTree`), farms; crab farms are planned.
  3. **Rocky Massifs (interior):** three massifs; flat walkable `SlopeRock` foothill around indestructible `CliffRock` cores, carved mine yards and deposits (details: `documents/ISLAND_BIOMES.md`); citadel planned.
- **Heightmap Objects & Props:** the heightmap world stores natural objects (trees, boulders, ore veins, granite deposits) as whole `NaturalObject` entities in `NaturalObjectManager` with id, footprint, hp, growth and `growSec`; trees and boulders block movement, deposits are non-blocking markers, and forestry/mining interact by object id. The legacy `VoxelGrid` keeps `propType`/`propHp`/`propGrowth` for the still-voxel combat/engine runtime.
- **Living field farms (`CaneFarm`, `WheatFarm`):** a `2×2` farm claims circular fields around it (`fieldCount`/`fieldRadius` from `economy.json`), reserving their cells in flat `fieldMask: Uint8Array` (walkable, closed to buildings, roads and block edits). Crops are internal farm state, not natural objects. The shared `FarmWorker` lives `Inside`, emerges to harvest mature beds (bed resets to `minGrowth`) into the configured output, plants free cells of its own fields when no bed is mature, and returns `Inside` when idle. Harvest/plant timings and crop growth come from `economy.json` / `terrain.json`. Demolition clears fields, crop state and mask; placement rejects with `NotEnoughFieldSpace`.
- **Workshops & heavy industry:** `Windmill`, `Bakery`, `PigFarm`, `Smokehouse`, `Distillery`, `Smeltery`, `PowderMill`, `Mint` use the generic `Workshop`. `CoalMine` on `SlopeRock` (endless rock); `IronMine` on `SlopeRock` next to a finite `OreVein` (`depositDamage` per cycle). Mines and quarry consume `Food`; where `boostInput` is set, `Rum` speeds the cycle. All recipes, costs, sizes, buffers and boosts (including `FalconetTurret` and `Shieldbearers`) live in `economy.json`.
- **Trading Pier (`TradingPier`):** `3×3` over open sea (`waterFootprint: true`). Straight plank boardwalk (max `boardwalkMaxLength`) from the rotated access side to the first `Beach` cell: 1–4 water cells ending in a landing cell cleared of trees; roads/carriers connect at the shore end via `boardwalkAccessLayout` (`getDoorPoint/getLanternPoint`). Offers come from `economy.json → tradingPier.offers` via `TradingPierConfig`; carriers deliver the input and haul the output. Offers switch via `SET_TRADE_OFFER` only while idle, moving unspent input to the output buffer if it fits. `Building.acceptsInput/providesOutput` let dynamic buildings override static `BuildingDef` recipes.
- **Buildings & Gravity:** in the heightmap world buildings occupy `WorldState` masks with a footprint, relief elevation and hit points on the `Building` entity; construction/removal never depends on removing blocks or support below. The legacy `VoxelGrid` keeps gravity collapse for blocks at `Y > 0` requiring a solid block at `Y - 1`.
- **Static sea:** `HeightmapGrid.seaMask` marks sea columns; water is not simulated (no flow, erosion, level changes or internal reservoirs). The static sea still counts for fishing, Trading Pier placement/boardwalk, shore rendering and no-build rules. The legacy voxel generator fills `waterLevel` once at `Y=0`.
- **Logistics:** `LogisticsManager` polls buildings every economy tick and builds requests in three phases (producer → consumer, hub → consumer, producer → hub). Free carriers route over `HeightmapRoadGraph` cell paths to move crates; `Walker` and `FarmWorker` use `HeightmapPathfinder` A* on x/z with derived relief height. Turrets hold up to `inputBufferMax` ammo (currently `5`) and need physical carrier resupply in combat; squads and enemies still use the legacy voxel `Pathfinder`.
- **Combat:** waves start only via `START_ASSAULT` (no raid timer), `20%` slow-mo in `VoxelScene` while aiming squad orders or holding Space, `1×1` grid-snapped squads with facing direction. **Legacy code note:** waves, wave rewards and `START_ASSAULT` remain and are to be removed. Target design «Smell of Gold» — `documents/BALANCE.md` §5.
- **Territory (planned):** settlement claim from TownHall and watch posts; construction restrictions, perimeter breaches and idle buildings — `documents/BALANCE.md` §6.
- **Growth & soft population (planned):** contracts, lopsided recipes, soft population, `Infamy` and buyout — `documents/BALANCE.md` §7.
- **Building visuals:** `documents/BUILDING_STYLE_GUIDE.md` is the single source for models, buffer-driven visuals and previews — other documents link to it instead of copying; do not duplicate visual specs here.

## 4. `client-web` Rules
- **Renderer:** pure Three.js (NO `@react-three/fiber`). Terrain/water via smoothed surface mesh / `InstancedMesh` with vertex-color transitions (sand → grass → rock) and jittered props; static rock layer in `MountainTerrainBuilder` (see `documents/stack-and-arch.md`). Interpolate entity transforms between ticks.
- **Threading:** `SimulationEngine` runs on the main thread today (`App.tsx`); moving it into a Web Worker with `Transferable` buffers is planned (`FPS_ANALYSIS.md` §15).
- **UI:** React + Zustand (inline styles; Tailwind is not wired) for 2D HUD only. Throttle state sync to `250ms` (4 Hz).

## 5. Testing Policy (Minimal & High-Value Only)
- Tests ONLY for critical `core-sim` algorithms: heightmap A* pathfinding, road-cell routing, natural objects, production/logistics math, placement rules (terrain, deposits, rotation, boardwalk, farm fields), unit movement and the economy rules of buildings without a timed recipe (tavern hiring, trading offers). Max 3–5 focused assertions per test case (`it`); scenario preconditions fail fast through `tests/testSetup.ts` (`ensure`) and `tests/worldSetup.ts` instead of asserting.
- FORBIDDEN: tests for `client-web` (Three.js, React UI, Zustand), trivial getters/setters, repetitive edge cases.

## 6. DRY & Code Reuse Policy
- Never duplicate existing functions, math helpers, noise generators or grid formulas; write new logic only when nothing suitable exists.
- Before adding a helper, search existing files; extract reusable helpers to `packages/core-sim/src/utils/` (pure logic) or `packages/client-web/src/utils/` (rendering/DOM) and import them everywhere.
- `core-sim/src/utils/` stays 100% pure, C#-portable TypeScript with zero `client-web` or browser imports.

## 7. Documentation Rules
- Documentation describes the current state only. When behavior is removed or changed, update or delete the affected text directly.
- Never add history-preservation notes to documentation (for example "removed in this version", "previously...", "kept as historical specification", or old behavior archived in place). Only current behavior and explicitly marked planned work belong in docs.
