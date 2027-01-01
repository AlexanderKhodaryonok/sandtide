# Задача: конфиги JSON без строковых словарей в `core-sim`

## Статус
Не начато. Выделено из аудита соответствия кода документации (ветка `Add-new-buildings`, 2027-01-01), пункт «`Record<string,…>` / `Map<string,…>` в конфиг-лоадерах». Меняет формат `packages/shared-data/*.json`, поэтому выполнено отдельно.

## Проблема
`AGENTS.md` §2: запрещены динамические словари (`{ [k: string]: any }`), разрешены `Map<number, T>` и `Set<number>`. Лоадеры конфигов читают JSON-объекты «ключ → значение» и потому используют строковые ключи:

- `economy/resources/Resources.ts`: `RESOURCE_TYPE_BY_NAME`/`CATEGORY_TYPE_BY_NAME` типа `Map<string, …>`, `Object.keys(resourceTable)`, `source[name]`;
- `economy/buildings/BuildingDef.ts` и его разбор (`BuildingDefReader`/`BuildingDefFields`): `BUILDING_TYPE_BY_NAME`, `PROP_TYPE_BY_NAME`, `rows[name]`, `Object.keys(rows)`;
- `economy/RecruitmentConfig.ts`, `economy/TradingPierConfig.ts`, `combat/SquadTypes.ts`, `combat/EnemySquadTypes.ts`: `Record<string, …>`, `Map<string, …>`, `Object.keys`;
- `grid/VoxelGrid*.ts`: `materialsConfig[String(type)]?.maxHp`; `water/WaterSystem.ts`: `materialsConfig["1"].erosionTicks`;
- `combat/SiegeConfig.ts`: `SpawnSide[name as keyof typeof SpawnSide]`.

Значения типизированы (не `any`), поэтому это серая зона правила. Но при переносе на C# (`stack-and-arch.md` Правило 5: `System.Text.Json` / `Newtonsoft.Json`) каждый такой разбор превращается в `Dictionary<string, T>` со строковым ключом и рантайм-проверками имён.

## Что сделать
1. Перевести таблицы в JSON на массивы объектов с явным ключом:
   - `economy.json`: `resources` → `[{ "name": "Planks", … }]`, `categories` → массив, `buildings` → `[{ "name": "Warehouse", … }]`, `tradingPier.offers`, `recruitment.squads` — аналогично;
   - `units.json`: `playerSquads`, `enemySquads` → массивы с полем `"name"`;
   - `materials.json`: объект `"0".."9"` → массив `[{ "id": 0, … }]` (или `{ "blocks": [...] }`);
   - `terrain.json`: `props` → массив `[{ "name": "OreVein", … }]`.
   - По желанию (отдельное решение): объекты количества `startStock`/`devStartStock`/`buildCost`/`inputs`/`outputs`/`inputCategories` → массивы `{ "resource": "Planks", "amount": 25 }`, чтобы убрать `Object.keys` из `copyAmounts`/`copyCategoryAmounts`.
2. Лоадеры: убрать `Map<string, T>` / `Record<string, T>` / `Object.keys`; складывать значения в `Uint8Array`/классы по числовому индексу enum'а; имена использовать только для валидации (сравнение с членами enum'а) и подписей в HUD.
3. Обновить типы в `economy/EconomyConfig.ts` (`ResourceTableJson`, `BuildingsJson`, `AmountsJson`, …) и функции вида `resourceTypeByName` / `terrainFromName` / `spawnSideOf` — заменить разбором по индексу массива.
4. Проверить потребителей вне `core-sim`: `client-web/src/renderer/MountainHeightField.ts` импортирует `terrain.json` напрямую; `documents/*.md` и `documents/RESOURCE_GRAPH.html` ссылаются на пути ключей (например, `economy.json → tradingPier.offers`) — обновить.

## Проверка
- `grep -rn "Record<string\|Map<string\|Object.keys\|as keyof typeof" packages/core-sim/src` — пусто (допустимо одно место валидации имён, если оно без словаря).
- `npm test` в `packages/core-sim`; `npx tsc --noEmit` для `core-sim` и `client-web`; `npm run build` в `client-web`.
- Баланс не меняется: сверить `BALANCE.md` §1–§2.5 и `RESOURCE_GRAPH.md` §4–§5 с новым `economy.json` (22 здания, 19 ресурсов, 5 сделок, 2 отряда).
- `RESOURCE_ORDER` и `BUILDING_ORDER` (порядок для HUD) при переходе на массивы задаются порядком элементов — убедиться, что порядок совпадает с прежним порядком ключей.

## Риски
- Широкое изменение формата данных: делать отдельной веткой после завершения работы с `BuildingDef*`, `ResourceTypes`/`ResourceAmounts` (разбиение больших файлов), чтобы не конфликтовать.
- Ошибки валидации при старте (`throw new Error("Unknown building …")`) должны остаться понятными: в сообщениях сохранять имя ключа.
