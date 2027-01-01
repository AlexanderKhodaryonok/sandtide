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
- **Props Layer:** `propType: Uint8Array` (`0=None`, `1=PalmTree`, `2=ForestTree`, `3=Boulder`, `4=OreVein`, `5=SugarCaneCrop`, `6=GraniteDeposit`, `7=WheatCrop`) and `propGrowth: Uint8Array` (`1..100`). Trees and boulders block pathfinding (`A*`) until harvested; `SugarCaneCrop`/`WheatCrop` are walkable but block new buildings and roads; ore veins and granite deposits are non-blocking markers.
- **Living field farms (`CaneFarm`, `WheatFarm`):** A `2×2` farm claims `fieldCount: 3` circular fields of `fieldRadius: 2` cells around it, reserving their cells in the flat `fieldMask: Uint8Array` (walkable, but closed to buildings, roads and block edits). The shared `FarmWorker` lives in the farm (`Inside`), emerges to harvest mature beds (`propGrowth >= 100`) for the configured output (`2 SugarCane` or `2 Grain`, bed resets to `10`), plants free cells of its own fields when no bed is mature, and returns `Inside` when idle. Crops grow `10 → 100` in `20s`; harvesting/planting takes `1.5s`; demolition clears fields, crops and the mask. Field placement rejects with `NotEnoughFieldSpace` when there is no room. Worker stats come from `economy.json`, crop growth from `terrain.json`. `WheatFarm` (`Grove`, `8 Planks`, buffer `0 / 8`) uses the same `FieldFarm` cycle as `CaneFarm`: its reaper harvests, carries each sheaf straight to the barn and adds `2 Grain` (bed resets to `10`). Visually it lives in an inflated-cone barn with a roomy annex, a static handcart with sacks parked at the gate and a scarecrow placed between two fields; wheat beds render five overlapping clumps per cell for dense fields. The former cart driver is not a separate worker: he is a second visual variant of `Carrier`, selected deterministically by `carrier.id` (`CarrierVariant.Classic` / `CarrierVariant.Driver`) and driven by the standard carrier animation. `Grain` and `Flour` are stored/logistics resources. `Windmill` (`3×3`, `14 Planks + 6 Granite`, `Grove`/`Rock`, cycle `6s`, `1 Grain → 1 Flour`, input `4` / output `8`) uses the generic `Workshop`; its `WindmillModel` is a crooked stone tower with four torn sails, an exposed painted cogwheel → pinion → vertical-shaft drive, a skull weathervane and one flour-dusted pirate miller who works through `isWorking`; shoulders, hopper, raised spout and sack-pile visuals follow buffer fills, with clearances kept between the sails, roof, mill drive and miller's route. Preview: `packages/client-web/windmill-preview.html`. `Bakery` (`3×3`, `12 Planks + 6 Granite`, `Grove`/`Rock`, cycle `8s`, `1 Flour → 2 Hardtack`, input `4` / output `8`) also uses the generic `Workshop`; `Hardtack` is a `Food` resource (`nutrition: 2`) accepted by mines, the quarry and the tavern. Its `BakeryModel` keeps the pot-bellied brick oven and crooked chimney, paired with a taller, wider patched timber annex with a round loft window, wall-hung flour hopper (level gauge + working gate/stream) and a swaying biscuit sign; one flour-dusted pirate baker with a giant peel emerges through the door while `isWorking`. The oven is cold and smokeless in idle (no glow, fire light or chimney puffs), and input flour sacks, hopper gauge and the output hardtack pile follow the buffers. Preview: `packages/client-web/bakery-preview.html`. `PigFarm`/`Smokehouse` remain planned.
- **Heavy Industry:** `Distillery` (`SugarCane: 2 → Rum: 1`, `5s`), `CoalMine` on `SlopeRock` (`1 Food → 3 Coal`, `10s`, `Rum` boost `×1.5`, rock is endless), `IronMine` on `SlopeRock` next to a finite `OreVein` (`1 Food → 2 IronOre + 1 Gold`, `9s`, `Rum` boost `×1.5`, vein loses `10 HP` per cycle), `Smeltery` (`IronOre: 1 + Coal: 1 → Iron: 1`, `8s`), `PowderMill` (`Iron: 1 + Coal: 1 → Cannonballs: 3`, `7s`), `Mint` (`Gold: 1 + Coal: 1 → Doubloons: 5`, `9s`). All recipes, costs and `boostInput` values load from `packages/shared-data/economy.json`; `FalconetTurret` and `Shieldbearers` also use its costs.
- **Trading Pier (`TradingPier`):** `3×3` footprint over open sea (`waterFootprint: true`), `12 Planks + 4 Granite`, buffers `12 / 12`. A straight plank boardwalk (`boardwalkMaxLength: 5`) runs from the rotated access side to the first `Beach` cell: at least 1 and at most 4 water cells, ending with a landing cell; trees on the landing cell are cleared, and roads/carriers connect at the shore end via `boardwalkAccessLayout` (`getDoorPoint/getLanternPoint`). Active offer comes from `economy.json → tradingPier.offers` via `TradingPierConfig`: BuyCoal `2 Doubloons → 3 Coal` (`4s`), BuyIron `3 → 1` (`5s`), BuyGranite `2 → 2` (`4s`), SellRum `2 Rum → 3 Doubloons` (`4s`), SellIron `1 Iron → 2 Doubloons` (`4s`). Carriers physically deliver the given resource and haul the result; offers switch via `SET_TRADE_OFFER` only while idle, with unspent input moved to the output buffer for return if it fits. `Building.acceptsInput/providesOutput` let dynamic buildings override static `BuildingDef` recipes.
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

