# TECH STACK & ARCHITECTURE (TDD): Sandtide

## 1. Стратегический подход: «C#-Ready TypeScript»

Вся разработка разделена на два этапа:

1. **Фаза 1 (прототип на Web/TS):** играбельный прототип на TypeScript/Three.js.
2. **Фаза 2 (масштабирование и релиз — Unity C#):** перенос отлаженного ядра симуляции на C# и создание финальной 3D-сцены.

**Главный архитектурный принцип:** полная изоляция игровой логики от браузерного API и рендеринга (**Headless Deterministic Simulation**). Ядро пишется в стиле, максимально близком к строгому C#.

---

## 2. Технологический стек (текущий прототип)

| Слой системы | Технология | Фактическое состояние |
| --- | --- | --- |
| **Язык и сборка** | `TypeScript 5.x` (strict), `Vite`, `npm workspaces` | Корневой `package.json` объединяет `packages/*`; lock-файл — `package-lock.json`. |
| **Ядро симуляции (`core-sim`)** | Чистый TypeScript без DOM/Web/Three/React | Тесты запускаются через `Vitest` (`npm test`). |
| **Поиск пути** | Собственный A* по клеткам heightmap | Экономика, здания, фермы, логистика и юниты ходят по `HeightmapPathfinder`/`HeightmapRoadGraph` (`core-sim/src/world/`). Бой и `SimulationEngine` пока используют legacy `Pathfinder`/`RoadGraph` поверх `VoxelGrid` (`packages/shared-data/grid.json`, `608 × 608 × 20`). |
| **Симуляция и рендер** | Один поток браузера | `SimulationEngine` создаётся в `client-web/src/App.tsx`, `VoxelScene` читает его состояние напрямую. Вынос симуляции в `Web Worker` пока не реализован и остаётся плановой оптимизацией. |
| **3D-рендеринг** | Чистый `Three.js` (без `@react-three/fiber`) + `InstancedMesh` | Террейн, статическое море, пропсы, здания, юниты и эффекты — процедурные модели и батчи. |
| **HUD** | `React 19` + `Zustand` + inline-стили | HUD синхронизируется с симуляцией раз в `250 мс` (`HUD_SYNC_MS`). Tailwind в текущем прототипе не подключён. |

---

## 3. Структура монорепозитория

```text
packages/
├── shared-data/   # Чистые JSON-конфиги: economy, terrain, grid, materials,
│                  # pathfinding, roads, siege, units
├── core-sim/      # Детерминированная симуляция без браузерных API
│   ├── src/grid/    # Legacy VoxelGrid, Pathfinder, RoadGraph, PropType, PropGrowthSystem,
│   │                # MountainGenerator/MountainField/MountainBays/MountainAccess/MountainLayout
│   ├── src/economy/ # BuildingManager, Workshop, FieldFarm/FarmField, CaneFarm, WheatFarm,
│   │                # логистика на HeightmapRoadGraph
│   ├── src/combat/  # Отряды, враги, артиллерия (legacy-волны до перехода на «Запах золота»)
│   ├── src/terrain/ # HeightmapGrid, TerrainQuery, TerrainGenerator, TerrainSpecs
│   ├── src/world/   # WorldState, NaturalObjectManager, HeightmapPathfinder/RoadGraph,
│   │                # BuildingPlacement, BoardwalkPlacement, FarmFields, RoadPoint
│   ├── src/math/    # SeededRandom
│   ├── src/utils/   # IntegerHash, CoastDistance, TerrainMath, TerrainNoise
│   ├── src/units/   # Walker, TestUnit
│   └── tests/       # Vitest-тесты критичных алгоритмов
└── client-web/    # Vite + React + Zustand + Three.js
    └── src/
        ├── renderer/ # VoxelScene, PropRenderer, BuildingRenderer, FarmFieldView, CaneFarmRenderer, WheatFarmRenderer, WindmillModel и модели;
        │             # SandTerrainBuilder, MountainTerrainBuilder, MountainRockMaterial
        ├── store/    # useGameStore (Zustand)
        ├── ui/       # React-оверлеи
        └── utils/    # Вспомогательные функции HUD, поворотов зданий и общая математика (math.ts, angles.ts)
```

Никакой файл внутри `packages/core-sim` не импортирует код из `packages/client-web`; `packages/shared-data` содержит только JSON и метаданные пакета.

### 3.1. Генерация и рендер гор

* `IslandGenerator.generate(grid, rng)` возвращает `MountainMassifLayout` (`kind`, `top`, `sites`) и вызывает `MountainGenerator.generate(ctx, seed)` после базовых биомов, до расстановки руды, гранита, леса и валунов.
* `MountainField` строит ядро `CliffRock` из перекрывающихся куполов (`terrain.json → mountain.massifs[].lobes`) и плоское предгорье `SlopeRock` на высоте рощи (BFS-кайма с шумовым расширением); `MountainBays` вырезает дворы `7×5` и резервирует заезды (`MountainAccess`), `MountainGenerator` записывает блоки, гарантированные `OreVein`/`GraniteDeposit` и `mountainBuffer`.
* Логические гарантии: все клетки предгорья имеют `top = 1` (без ступеней), до трёх дворов на массив с хотя бы одним допустимым размещением `CoalMine`/`IronMine`/`Quarry`, все заезды достижимы от центральной рощи; `CliffRock` и `SlopeRock` не повреждаются `BlockEditor`.
* Клиентский `MountainTerrainBuilder` строит статичный скальный меш по сетке (чанки `32×32`, один раз при инициализации): вершины `SlopeRock` плоские на точной логической высоте, высота `CliffRock` зависит от глубины внутри ядра (низкий каменный край → крутой пояс → гребни) с 2×2 подразбиением вершин, материал — общий `MeshStandardMaterial` с двумя тайловыми текстурами `512×512` (`MountainRockMaterial`), без LOD и процедурного шума в шейдере.
* `SandTerrainBuilder` включает низкие колонки `SlopeRock` в общий heightfield (чтобы трава у подножия не проседала и не открывала воду), а внешние клетки скального меша получают плавное окрашивание в цвет травы (`greenFade`); `VoxelScene` опрашивает `MountainTerrainBuilder.sampleSurface` раньше `SandTerrainBuilder`.

### 3.2. Фундамент 2.5D-рельефа

* В `core-sim/src/terrain/` находятся `HeightmapGrid` (`width`, `depth`, `seaMask`, фиксированный `seaLevel`, `elevation: Uint8Array`, `surface: Uint8Array` с `SurfaceType` `Seabed`/`WetSand`/`DrySand`/`Grass`/`Rock`), `TerrainQuery` (границы, высота, поверхность, суша/море, максимальный перепад и ровность footprint) и `TerrainGenerator.generate(seed)`.
* Генератор строит остров детерминированно по `terrain.json`, `grid.json` и `units.json` (высоты и пороги — в `terrain.json → heightmap`, размеры footprint — в `props.<Name>.footprintWidth/footprintDepth`) и возвращает `TerrainGenerationResult`: неизменяемый `heightmap`, спецификации природных объектов (`NaturalObjectType`, якорь, footprint, высота, `maxHp`, `growth`), горные дворы и стартовые площадки.
* В `core-sim/src/world/` поверх heightmap построен исполняемый слой: `WorldState` с плоскими 2D-масками занятости (здания, поля, дороги, доступы, настилы, природные объекты), `NaturalObjectManager` с целыми природными объектами и id, A* и дорожный граф по клеткам x/z, правила размещения зданий (`BuildingPlacement`, `BoardwalkPlacement`) и API ферм/полей (`FarmFields`). На нём работают `BuildingManager` и классы зданий (позиция `x/z` + высота рельефа, прочность на сущности), фермы с внутренним состоянием культур, `LogisticsManager`/носильщики на `HeightmapRoadGraph`, `Walker`/`TestUnit` и `FarmWorker` на `HeightmapPathfinder` без вертикальной координаты в клетке. `SimulationEngine`, бой и `client-web` ещё используют legacy `VoxelGrid`; их перенос — следующие стадии. Покрытие — `TerrainHeightmap.test.ts`, `NaturalObjects.test.ts`, `HeightmapNavigation.test.ts`, `HeightmapRoads.test.ts`, `HeightmapPlacement.test.ts`, `Economy.test.ts`, `Logistics.test.ts`, `ResourceCycle.test.ts`, `RoadGraph.test.ts`, `Units.test.ts`, `Buildings.test.ts`.

---

## 4. Жёсткие правила кода для переноса на Unity (C#)

### Правило 1: запрет специфичных конструкций JavaScript

- **Запрещено:** `any`, динамические словари `{ [key: string]: any }`, `Proxy`, `Reflect`, `window`, `document`, `THREE`, `setTimeout`, `setInterval`, `Date.now()`, `Math.random()`.
- **Разрешено:** строгие `class`/`interface`, числовые `enum`, типизированные массивы (`Uint8Array`, `Int16Array`, `Int32Array`, `Float32Array`), `Map<number, T>`, `Set<number>`.

### Правило 2: data-oriented сетка на плоских массивах

Размеры задаются в `packages/shared-data/grid.json` (`width: 608`, `depth: 608`, `height: 20`). Клетки хранятся не как `Cell[][][]`, а в плоских типизированных массивах:

```ts
index = x + z * width + y * width * depth;
```

Основные массивы `VoxelGrid`:

- `blockType: Uint8Array` — `0=Air`, `1=DrySand`, `2=WetSand`, `3=DriftwoodPlank`, `5=SlopeRock`, `6=GrassSoil`, `7=CliffRock`.
- `blockHp: Uint8Array`, `waterLevel: Uint8Array` (`0..4`; статическое море на `Y=0`, заполняется один раз в `IslandGenerator` и не симулируется).
- `seaMask: Uint8Array` по колонкам `x/z`.
- `buildingId: Int16Array` (`-1` — здания нет).
- `propType: Uint8Array`, `propHp: Uint8Array`, `propGrowth: Uint8Array` (`0=None`, `1=PalmTree`, `2=ForestTree`, `3=Boulder`, `4=OreVein`, `5=SugarCaneCrop`, `6=GraniteDeposit`, `7=WheatCrop`).
- `fieldMask: Uint8Array` — клетки, зарезервированные круглыми полями `CaneFarm` и `WheatFarm`; проходимы для рабочих, но закрыты для строительства, дорог и правки блоков.

### Правило 3: фиксированный шаг симуляции

Симуляция не зависит от FPS экрана:

- `SimulationEngine.update(deltaMs)` накапливает реальное время и вызывает боевые тики каждые `50 мс` (`combatTickMs`), а экономические — каждые `100 мс` (`economyTickMs`).
- `SimulationEngine.step()` продвигает ровно один экономический тик (`100 мс`), включая два боевых тика по `50 мс`.
- Рендер интерполирует положение между тиками через `tickProgress` / `combatTickProgress`.

### Правило 4: типизированный ввод-вывод

`core-sim` не знает, как рисуются объекты. Внешний мир работает через типизированные команды и события:

- **Команды:** `SimCommand` в `SimulationEngine.ts` (`PLACE_BLOCK`, `BUILD_ROAD`, `REMOVE_ROAD`, `BUILD`, `START_ASSAULT` — legacy-команда волн, запланирована к удалению, `MOVE_TEST_UNIT`, `RECRUIT_SQUAD`, `HIRE_CARRIER`, `SET_TRADE_OFFER`, `MOVE_SQUAD`).
- **События:** `SimEvent` (`BUILDING_PLACED`, `BUILD_REJECTED`, `DeliveryEvent`, боевые события и события изменения блоков), забираются через `drainEvents()`.
- **Состояние:** `BuildingManager`, `LogisticsManager`, `SquadManager` и другие системы доступны рендереру для чтения; экономика и логистика хранят мир в `WorldState`/`NaturalObjectManager`, а бой и `SimulationEngine` пока читают legacy `VoxelGrid`.

### Правило 5: баланс и конфиги только в JSON

Все параметры лежат в `packages/shared-data/*.json` (`economy.json`, `terrain.json`, `grid.json`, `materials.json`, `pathfinding.json`, `roads.json`, `siege.json`, `units.json`). При переносе в Unity эти файлы копируются в `Assets/Resources/Data/` и парсятся через `System.Text.Json` или `Newtonsoft.Json`.

Экономика собрана в `packages/shared-data/economy.json`:

- ресурсы, подписи, категория `Food` и `nutrition` у `Fish`/`Bread`/`CrabMeat`/`Hardtack` (`nutrition: 2`)/`SaltPork` (`nutrition: 4`); `Grain`, `Pig` и `Flour` — обычные складские ресурсы;
- `startStock` / `devStartStock`, `logistics.carrier`, `priorityOrder`, `recruitment`;
- цены и рецепты зданий (`buildCost`, `inputs`, `inputCategories`, `outputs`, `cycleSec`, `allowedTerrains`, `inputBufferMax`, `outputBufferMax`, `boostInput`);
- параметры живых ферм `CaneFarm`/`WheatFarm`: `fieldCount`, `fieldRadius`, `fieldSearchRadius`, `harvestSec`, `plantSec`, `workerWalkSpeedCellsPerSec`; логика вынесена в общие `FieldFarm`/`FarmField`/`FarmWorker`/`FarmHome`;
- параметры культур `SugarCaneCrop` и `WheatCrop` (`maxHp`, `minGrowth`, `matureGrowth`, `growSec`) находятся в `terrain.json → props`.
- `WheatFarm`: `2×2`, `8 Досок`, `Grove`, буфер `0 / 8`, `2 Grain` за жатву — тот же цикл `FieldFarm`, что и `CaneFarm`. Модель — `WheatFarmModel` (общий `Scarecrow`); рендерер `WheatFarmRenderer` ставит пугало между двумя полями и ведёт только жнеца (`renderer/units/WheatReaperModel.ts`); пшеница рисуется плотно (`WHEAT_CLUMPS_PER_CELL = 5` в `cropGeometry.ts`). Носильщики имеют два варианта внешности (`CarrierVariant.Classic`, `CarrierVariant.Driver`) с общей анимацией `PirateCarrierAnimator`.
- `Windmill`: `3×3`, `14 Досок + 6 Гранита`, `Grove`/`Rock`, цикл `6 сек`, `1 Grain → 1 Flour`, буферы `4 / 8`, общий `Workshop`; `Flour` — 16-й складской ресурс с цветом, грузом носильщика и местом на складе. Модель — `WindmillModel` + `WindmillSails` + `WindmillMechanism` + `WindmillMiller`.
- `Bakery`: `3×3`, `12 Досок + 6 Гранита`, `Grove`/`Rock`, цикл `8 сек`, `1 Flour → 2 Hardtack`, буферы `4 / 8`, общий `Workshop`; `Hardtack` («Морские галеты») — 17-й складской ресурс, `Food` с `nutrition: 2`, с цветом, грузом носильщика и местом на складе. Модель — `BakeryModel` + `BakeryBaker`.
- `Smokehouse`: `3×3`, `12 Досок + 4 Гранита`, `Grove`/`Rock`, цикл `8 сек`, `1 Pig → 2 SaltPork`, буферы `4 / 8`, общий `Workshop`; `SaltPork` («Солонина») — 19-й складской ресурс, `Food` с `nutrition: 4`, с цветом, грузом носильщика и местом на складе. Модель — `SmokehouseModel` + `SmokehousePirate` + `SmokehouseSmoke`.

Строгие интерфейсы и валидация структуры — в `packages/core-sim/src/economy/EconomyConfig.ts` и `BuildingDef.ts`; `client-web` получает данные через `core-sim` и не дублирует подписи, цены и рецепты. Внешний вид и поведение 3D-моделей зданий, страницы превью — только в `documents/BUILDING_STYLE_GUIDE.md`; рабочие и носильщики — `documents/UNIT_STYLE_GUIDE.md`.

---

## 5. План миграции на Unity

1. **Перенос данных:** копирование `shared-data/*.json` в Unity и генерация C# DTO-классов.
2. **Конвертация ядра:** перенос `math/`, `grid/`, `economy/`, `combat/`, `units/` в `Assets/Scripts/CoreSim/`; плоские массивы и фиксированный шаг упрощают построчный перенос.
3. **3D-сцена:** префабы вокселей, зданий, фермеров, полей и крабов; URP для стилизованного освещения и воды; подписка `MonoBehaviour`-контроллеров на события `SimulationEngine`.
4. **UI и интеграция:** HUD на Unity UI / UI Toolkit, подключение `Steamworks.NET`.
