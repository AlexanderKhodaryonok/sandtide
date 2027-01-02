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
| **Мир и поиск пути** | Неизменяемый heightmap + плоские 2D-маски | `WorldState`, `NaturalObjectManager`, `GridPathSearch`, `HeightmapPathfinder`, `HeightmapRoadPlanner`, `HeightmapRoadGraph` (`core-sim/src/world/`) работают по клеткам `x/z` (`shared-data/grid.json`, `608 × 608`). |
| **Симуляция и рендер** | Один поток браузера | `SimulationEngine` создаётся в `client-web/src/App.tsx`, `WorldScene` читает его состояние напрямую. Вынос симуляции в `Web Worker` пока не реализован и остаётся плановой оптимизацией. |
| **3D-рендеринг** | Чистый `Three.js` (без `@react-three/fiber`) + `InstancedMesh` | Статический chunked-террейн, статическое море, инстансы целых природных объектов и посевов, модели зданий на фундаментах, юниты и эффекты. |
| **HUD** | `React 19` + `Zustand` + inline-стили | HUD синхронизируется с симуляцией раз в `250 мс` (`HUD_SYNC_MS`). Tailwind в текущем прототипе не подключён. |

---

## 3. Структура монорепозитория

```text
packages/
├── shared-data/   # Чистые JSON-конфиги: economy, terrain, grid, combat,
│                  # pathfinding, roads, units
├── core-sim/      # Детерминированная симуляция без браузерных API
│   ├── src/terrain/ # HeightmapGrid, TerrainQuery, TerrainConfig, TerrainGenerator,
│   │                # TerrainIsland, MountainField/Layout/Generator/Bays/Access,
│   │                # TerrainObjectFactory/Placer, GraniteDepositPlacer, TerrainSpecs
│   ├── src/world/   # WorldState, NaturalObject/NaturalObjectManager, GridPathSearch,
│   │                # HeightmapPathfinder, HeightmapRoadPlanner/RoadGraph, WorldRules,
│   │                # BuildingPlacement, BoardwalkPlacement, FarmFields, FootprintMath,
│   │                # PlacementTypes, RoadPoint, WorldEvents, DamageCause
│   ├── src/economy/ # EconomyConfig, Tavern/TradingPierConfig, buildings/*,
│   │                # logistics/*, resources/*
│   ├── src/combat/  # Отряды, враги, цели, урон, артиллерия, AI
│   ├── src/units/   # Walker, TestUnit
│   ├── src/math/    # SeededRandom
│   ├── src/utils/   # IntegerHash, CoastDistance, TerrainMath, TerrainNoise, EventLog
│   └── tests/       # Vitest-тесты критичных алгоритмов
└── client-web/    # Vite + React + Zustand + Three.js
    └── src/
        ├── renderer/ # WorldScene, BuildingRenderer, TownHallRenderer, FalconetRenderer,
        │             # модели зданий, юнитов и эффектов; world/ — TerrainMesh,
        │             # RockTerrain/RockMaterial, WorldSampler, NaturalObjectRenderer,
        │             # FieldFarmRenderer, RoadRenderer
        ├── store/    # useGameStore (Zustand)
        ├── utils/    # HUD, повороты зданий, общая математика
        ├── App.tsx   # HUD и игровой цикл
        └── main.tsx  # Точка входа
```

Никакой файл внутри `packages/core-sim` не импортирует код из `packages/client-web`; `packages/shared-data` содержит только JSON и метаданные пакета.

### 3.1. Heightmap-модель данных

- `HeightmapGrid` (`core-sim/src/terrain/HeightmapGrid.ts`) — неизменяемый снимок 2.5D-рельефа: `width`, `depth`, `totalCells`, фиксированный `seaLevel` (`terrain.json → heightmap.seaLevel`, сейчас `0.5`) и три плоских массива `width × depth` по индексу `x + z * width`:
  - `elevation: Uint8Array` — целочисленный ярус высоты клетки (море/дно `0`, пляж `1`, роща и предгорья `2`, скальные вершины до `16`);
  - `surface: Uint8Array` — `SurfaceType`: `Seabed=0`, `WetSand=1`, `DrySand=2`, `Grass=3`, `Rock=4`; отдельного типа для скал нет — крутизна определяется разницей `elevation`;
  - `seaMask: Uint8Array` — `1` для моря, `0` для суши; статическая маска, не меняется в рантайме.
- `TerrainQuery` (`core-sim/src/terrain/TerrainQuery.ts`) — read-only запросы: границы, `elevationAt`, `surfaceAt`, `isSea`/`isLand`, максимальный перепад и ровность прямоугольного footprint (`footprintMaxDelta`, `isFootprintFlat`, `isFootprintLand`).
- `core-sim/src/world/WorldState.ts` хранит поверх неизменяемого heightmap плоские 2D-маски занятости (все той же длины `width × depth`):
  - `Int32Array` владельцев клеток (`-1` — владельца нет): `buildingId`, `objectId`, `fieldOwner`, `accessOwner`, `boardwalkOwner`;
  - `Uint8Array`-маски: `fieldMask`, `roadMask`;
  - `version` увеличивается при изменении масок; никакие клеточные структуры не хранят вертикальную координату `Y`.
- В логике мира клетка задаётся только `(x,z)`; высота всегда производна от рельефа: `elevationFlat(flat)` / `Walker.elevation` / `WorldSampler.groundAt` на клиенте. Координаты `Y` появляются только в рендере и визуальных смещениях.

### 3.2. Генератор острова и гор

- `TerrainGenerator.generate(seed)` (`core-sim/src/terrain/TerrainGenerator.ts`) создаёт `TerrainGenerationResult`: `heightmap`, спецификации природных объектов (`NaturalObjectSpec`), горные дворы (`MountainYard`) и стартовые площадки (`StartPad`). Порядок: `shapeIsland → markSpawnClearings → fillBiomes → generateMountains → placeYardDeposits → placeOreVeins → placeGraniteDeposits → placeForestTrees → placeBeachProps → placeBoulders`.
- `shapeIsland` формирует `seaMask` по эллипсу острова и шуму из `terrain.json → island`; `fillBiomes` заполняет `surface`/`elevation`: море `Seabed/0`, берег `WetSand`/`DrySand` на ярусе `1`, роща `Grass` на ярусе `2`. `markSpawnClearings` оставляет ровные стартовые площадки в роще.
- `MountainField` строит ядра массивов и `MountainKind.Cliff` по `terrain.json → mountain.massifs[].lobes`; `Slope` — плоское проходимое предгорье на `elevation = 2`; `MountainBays` вырезает дворы `7×5` и гарантирует залежи, `MountainAccess` резервирует трёхклеточные заезды в рощу. `MountainGenerator` записывает поверхность `SurfaceType.Rock` и высоты, помечает `mountainBuffer`; `TerrainObjectFactory` создаёт гарантированные `OreVein`/`GraniteDeposit` дворов, после чего размещаются остальные руды, гранит, лес, пальмы и валуны.
- Природные объекты создаются как целые `NaturalObjectSpec` с `type` (`NaturalObjectType`: `PalmTree`, `ForestTree`, `Boulder`, `OreVein`, `GraniteDeposit`), якорем, footprint, высотой, `maxHp` и начальным `growth`; культуры ферм в этот слой не входят.
- `NaturalObjectManager` (`core-sim/src/world/NaturalObjectManager.ts`) превращает спецификации в целые сущности `NaturalObject` с id, footprint, `hp`, `maxHp`, `growth`, `growSec`; объект занимает все клетки своего footprint в `WorldState.objectId`. Деревья и валуны блокируют движение, залежи — нет; рубка/добыча/повреждение работают по id объекта и выпускают `OBJECT_ADDED/DAMAGED/REMOVED`.

### 3.3. Правила размещения, поля и навигация

- `BuildingPlacement` (`core-sim/src/world/BuildingPlacement.ts`) проверяет размещение без изменения мира: границы, `SurfaceType` и ровность footprint (`UnevenGround`), залежи, доступ, берег/воду, поля. Для `waterFootprint` (`TradingPier`) footprint должен целиком лежать в море (`NotInWater`), а `BoardwalkPlacement` строит прямой настил от повёрнутой стороны входа до первой клетки `Beach` (`boardwalkMaxLength = 5`: 1–4 водные клетки + клетка приземления; деревья на приземлении очищаются, прочие объекты и занятые клетки запрещены).
- `FarmFields` ищет круги полей радиуса `fieldRadius` на ровной траве того же яруса; клетки должны быть свободны от зданий, дорог, полей, accesses, настилов и **любых природных объектов** (автоматической расчистки нет). `reserveHeightmapFarmFields`/`releaseHeightmapFarmFields` ведут `fieldMask`/`fieldOwner`; клетки полей проходимы, но закрыты для зданий и дорог.
- `GridPathSearch` — детерминированный A* по 4 соседям на плоских индексах клеток с переиспользуемыми буферами и generation stamps; порядок разрешения равенства: `f`, `h`, плоский индекс. `HeightmapPathfinder` использует `WorldRules.isWalkerCell` (суша, не здание, не блокирующий природный объект) и `canStepElevation` (`|Δelevation| ≤ maxWalkableStep = 1`); стоимость шага `walkStepCost`/`climbStepCost` из `pathfinding.json`. `Walker`, `FarmWorker`, отряды и враги работают с `x/z`-путями и выводят высоту из рельефа.
- `HeightmapRoadPlanner` планирует дороги по клеткам суши (деревья допустимы и очищаются при постройке, здания/поля/прочие объекты запрещены), `HeightmapRoadGraph` хранит рёбра дорог и access-спуры зданий, выдаёт маршруты `findRoute` и проверяет актуальность `revalidate()`. `RoadPoint` — точка в десятых долях клетки (`deciPerCell = 10`).
- `TradingPier` использует береговой конец настила как дверь/фонарь для дорожного графа (`boardwalkAccessLayout`).

### 3.4. Статическое море

- `HeightmapGrid.seaMask` и `seaLevel` задаются один раз при генерации; вода не течёт, не размывает берег, не имеет резервуаров, течений и водного тика. `WetSand` у берега статичен; `Seabed` лежит на ярусе `0`.
- Статическое море используется правилами: `FishermanHut` требует воду в радиусе `2` клеток, `TradingPier` ставится только на море и строит настил к `Beach`, `WaterFootprint`-здания занимают морские клетки, а рендер рисует плоскость моря на `seaLevel`.
- Никаких систем симуляции воды и гидравлики в коде нет.

### 3.5. Рендер и связь с миром

- `WorldScene` (`client-web/src/renderer/WorldScene.ts`) создаёт `WorldSampler` по `HeightmapGrid`, статические `TerrainMesh` и `RockTerrain`, плоскость моря на `grid.seaLevel`, рендереры зданий/объектов/полей/дорог/юнитов и обрабатывает ввод.
- `TerrainMesh` строит один раз статические чанки `32×32` по всему `608×608` для `Seabed`, `WetSand`, `DrySand` и `Grass`: высоты вершин — `WorldSampler.baseCornerHeight` (усреднение соседних не-скальных клеток), цвета — из `SurfaceType` с вариацией. Клетки `Rock` из базового меша исключены.
- `RockTerrain` строит отдельные статические чанки `32×32` по клеткам `SurfaceType.Rock` и перепадам высот: ровные предгорья и дворы остаются на точной логической высоте, высокие недоступные ядра получают слоистую скульптуру с гребнями и стенами. `RockMaterial` даёт процедурные tiling-текстуры albedo/normal (`512×512`, трещины, зерно, слоистость) и вершинную окраску со слоями, мхом у подножия, зелёным переходом к траве и снежными шапками выше линии снега. Рельеф в рантайме не перестраивается.
- `WorldSampler` — единое соответствие `x/z`-клеток, высот и уровня моря для террейна, зданий, юнитов, дорог и превью: центры клеток лежат в целых `x/z`, `groundAt` билинейно интерполирует углы.
- `NaturalObjectRenderer` рисует целые природные объекты инстансами по типам (ствол/крона, валун, руда, гранит); рост деревьев масштабирует модель, HP — оттенок/размер. `FieldFarmRenderer` рисует круглые поля и посевы по `FieldFarm.fields`/`getCropGrowth` и маскам `WorldState`. `RoadRenderer` строит единый меш клеток дорог и access-спуров по событиям/`roadMask`/`accessOwner`. `BuildingRenderer` создаёт модели по `BuildingType`, ставит их на `buildingBaseY` с визуальным цоколем; `TownHallRenderer` и `FalconetRenderer` ведут свои модели. Юниты, носильщики и враги интерполируются между тиками (`stepProgress`/`combatTickProgress`) и стоят на `groundAt`.

### 3.6. Версии, события и шаг симуляции

- `WorldState.version` инкрементируется при резервировании/освобождении клеток. `SimulationEngine.syncRoads()` при смене версии вызывает `HeightmapRoadGraph.revalidate()`, чтобы дороги становились `broken` при перекрытии/изменении доступа.
- События доменов накапливаются в `EventLog` (`utils/EventLog.ts`) и собираются `SimulationEngine` в общий `SimEvent[]`; рендерер и HUD забирают их через `drainEvents()`.
- `SimulationEngine.update(deltaMs)` накапливает реальное время отдельно для боевого (`combatTickMs = 50`) и экономического (`economyTickMs = 100`) аккумуляторов; `step()` продвигает ровно один экономический тик и два боевых. Водного тика нет.

---

## 4. Жёсткие правила кода для переноса на Unity (C#)

### Правило 1: запрет специфичных конструкций JavaScript

- **Запрещено:** `any`, динамические словари `{ [key: string]: any }`, `Proxy`, `Reflect`, `window`, `document`, `THREE`, `setTimeout`, `setInterval`, `Date.now()`, `Math.random()`.
- **Разрешено:** строгие `class`/`interface`, числовые `enum`, типизированные массивы (`Uint8Array`, `Int16Array`, `Int32Array`, `Float32Array`), `Map<number, T>`, `Set<number>`.

### Правило 2: data-oriented сетка на плоских массивах

Размеры задаются в `packages/shared-data/grid.json` (`width: 608`, `depth: 608`). Клетки heightmap и мира хранятся в плоских типизированных массивах по индексу `x + z * width`:

- `elevation: Uint8Array`, `surface: Uint8Array`, `seaMask: Uint8Array` в `HeightmapGrid`; высота клетки всегда производна от рельефа, вертикальной координаты в клетке нет.
- `buildingId`, `objectId`, `fieldOwner`, `accessOwner`, `boardwalkOwner` — `Int32Array` владельцев клеток (`-1` — владельца нет).
- `fieldMask`, `roadMask` — `Uint8Array` занятости полями и дорогами.
- Природные объекты (`NaturalObjectManager`) — целые сущности с id, footprint, `hp`, ростом и `growSec`, а не клеточные массивы пропсов.
- Рельеф неизменяем: нет команд редактирования клеток, гравитации, обрушений, эрозии и воды-симуляции.

### Правило 3: фиксированный шаг симуляции

Симуляция не зависит от FPS экрана:

- `SimulationEngine.update(deltaMs)` накапливает реальное время и вызывает боевые тики каждые `50 мс` (`combatTickMs`), а экономические — каждые `100 мс` (`economyTickMs`).
- `SimulationEngine.step()` продвигает ровно один экономический тик (`100 мс`), включая два боевых тика по `50 мс`.
- Рендер интерполирует положение между тиками через `tickProgress` / `combatTickProgress`.
- Отдельного водного тика или водной системы нет.

### Правило 4: типизированный ввод-вывод

`core-sim` не знает, как рисуются объекты. Внешний мир работает через типизированные команды и события:

- **Команды:** `SimCommand` в `SimulationEngine.ts` (`BUILD_ROAD`, `REMOVE_ROAD`, `BUILD`, `MOVE_TEST_UNIT`, `RECRUIT_SQUAD`, `HIRE_CARRIER`, `SET_TRADE_OFFER`, `MOVE_SQUAD`) адресуют клетки `x/z` и id сущностей.
- **События:** `SimEvent` (тестовый юнит, отказ/успех постройки, доставка, найм носильщика, сделка пирса, отряды, бой, здания, природные объекты, дороги), забираются через `drainEvents()`.
- **Состояние:** `BuildingManager`, `LogisticsManager`, `SquadManager`, `EnemyManager` и другие системы доступны рендереру для чтения; весь мир хранится в `WorldState`/`NaturalObjectManager`.

### Правило 5: баланс и конфиги только в JSON

Все параметры лежат в `packages/shared-data/*.json` (`economy.json`, `terrain.json`, `grid.json`, `combat.json`, `pathfinding.json`, `roads.json`, `units.json`). При переносе в Unity эти файлы копируются в `Assets/Resources/Data/` и парсятся через `System.Text.Json` или `Newtonsoft.Json`.

Экономика собрана в `packages/shared-data/economy.json`:

- 19 ресурсов с подписями, категорией `Food` и `nutrition` у `Fish`/`Bread`/`CrabMeat`/`Hardtack` (`nutrition: 2`)/`SaltPork` (`nutrition: 4`); `Grain`, `Pig` и `Flour` — обычные складские ресурсы;
- `startStock` / `devStartStock`, `logistics.carrier`, `priorityOrder`, `recruitment`, `tavern`, `tradingPier`;
- цены и рецепты зданий (`buildCost`, `inputs`, `inputCategories`, `outputs`, `cycleSec`, `allowedTerrains`, `inputBufferMax`, `outputBufferMax`, `boostInput`);
- параметры живых ферм `CaneFarm`/`WheatFarm`: `fieldCount`, `fieldRadius`, `fieldSearchRadius`, `harvestSec`, `plantSec`, `workerWalkSpeedCellsPerSec`; логика вынесена в общие `FieldFarm`/`FarmField`/`FarmWorker`/`FarmHome`;
- параметры культур `SugarCaneCrop` и `WheatCrop` (`maxHp`, `minGrowth`, `matureGrowth`, `growSec`) находятся в `terrain.json → props`.
- `WheatFarm`: `2×2`, `8 Досок`, `Grove`, буфер `0 / 8`, `2 Grain` за жатву — тот же цикл `FieldFarm`, что и `CaneFarm`. Модель — `WheatFarmModel` (общий `Scarecrow`), поля и посевы рисует `FieldFarmRenderer`; пшеница в превью плотнее (`WHEAT_CLUMPS_PER_CELL = 5` в `cropGeometry.ts`). Носильщики имеют два варианта внешности (`CarrierVariant.Classic`, `CarrierVariant.Driver`) с общей анимацией `PirateCarrierAnimator`.
- `Windmill`: `3×3`, `14 Досок + 6 Гранита`, `Grove`/`Rock`, цикл `6 сек`, `1 Grain → 1 Flour`, буферы `4 / 8`, общий `Workshop`; `Flour` — 16-й складской ресурс с цветом, грузом носильщика и местом на складе. Модель — `WindmillModel` + `WindmillSails` + `WindmillMechanism` + `WindmillMiller`.
- `Bakery`: `3×3`, `12 Досок + 6 Гранита`, `Grove`/`Rock`, цикл `8 сек`, `1 Flour → 2 Hardtack`, буферы `4 / 8`, общий `Workshop`; `Hardtack` («Морские галеты») — 17-й складской ресурс, `Food` с `nutrition: 2`, с цветом, грузом носильщика и местом на складе. Модель — `BakeryModel` + `BakeryBaker`.
- `Smokehouse`: `3×3`, `12 Досок + 4 Гранита`, `Grove`/`Rock`, цикл `8 сек`, `1 Pig → 2 SaltPork`, буферы `4 / 8`, общий `Workshop`; `SaltPork` («Солонина») — 19-й складской ресурс, `Food` с `nutrition: 4`, с цветом, грузом носильщика и местом на складе. Модель — `SmokehouseModel` + `SmokehousePirate` + `SmokehouseSmoke`.
- `PigFarm`: `4×4`, `10 Досок + 4 Гранита`, `Grove`, `2 Grain → 1 Pig` за `7 сек`, буферы `6 / 4`; `Pig` («Свинья») — не-`Food` ресурс.

Строгие интерфейсы и валидация структуры — в `packages/core-sim/src/economy/EconomyConfig.ts` и `BuildingDef.ts`; `client-web` получает данные через `core-sim` и не дублирует подписи, цены и рецепты. Внешний вид и поведение 3D-моделей зданий, посадка на рельеф, цоколь и превью — только в `documents/BUILDING_STYLE_GUIDE.md`; рабочие и носильщики — `documents/UNIT_STYLE_GUIDE.md`.

---

## 5. План миграции на Unity

1. **Перенос данных:** копирование `shared-data/*.json` в Unity и генерация C# DTO-классов.
2. **Конвертация ядра:** перенос `terrain/`, `world/`, `economy/`, `combat/`, `units/`, `utils/`, `math/` в `Assets/Scripts/CoreSim/`; плоские массивы, отсутствие `Y` в клеточной логике и фиксированный шаг упрощают построчный перенос.
3. **3D-сцена:** построение heightmap-меша по чанкам (или террейна) из `HeightmapGrid`/`WorldSampler`, статическое море на `seaLevel`, целые модели зданий на цоколях, инстансинг природных объектов и культур, префабы юнитов и отрядов, URP для стилизованного освещения и воды; подписка `MonoBehaviour`-контроллеров на события `SimulationEngine`.
4. **UI и интеграция:** HUD на Unity UI / UI Toolkit, подключение `Steamworks.NET`.
