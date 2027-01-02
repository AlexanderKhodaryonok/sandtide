# Задача: `BLOCK_COLLAPSED` при копке игроком и при эрозии

> **Историческая задача (не актуальна).** Относится к удалённой воксельной/водной механике (`VoxelGrid`, `BlockType`, `WaterSystem`, обрушению блоков и эрозии). В текущей heightmap-версии рельеф неизменяем, блоков и гидравлики нет; документ сохранён только как история для явно помеченного архивного контекста и не входит в текущий план.

## Статус
Не начато. Выделено из аудита соответствия кода документации (ветка `Add-new-buildings`, 2027-01-01), пункт «тихие обрушения». Меняет поток событий симуляции, поэтому выполнено отдельно от синхронизации документации.

## Проблема
`AGENTS.md` §1 описывает типизированный вывод событий, в том числе `BlockCollapsedEvent`. Сейчас событие `BLOCK_COLLAPSED` генерирует только `BlockEditor.collectChanges()` (`packages/core-sim/src/grid/BlockEditor.ts`) — то есть для обрушений, вызванных волнами шлюзов и взрывами сапёров. Два других пути обрушают колонки молча:

- **копка игроком:** `SimulationEngine.executeCommand` (ветка `PLACE_BLOCK`) вызывает `grid.setBlock(x, y, z, Air)`;
- **размыв сухого песка:** `WaterSystem.step()` вызывает `this.grid.setBlock(x, y, z, BlockType.Air)` при `erosionProgress[idx] >= erosionLimit`.

В обоих случаях `VoxelGrid.setBlock` при установке `Air` вызывает `applyColumnGravity(x, y + 1, z)`, который возвращает число обрушившихся блоков, но результат никем не читается. Рендерер узнаёт об изменении только по `terrainVersion`; событие наружу не приходит.

## Что сделать
1. `VoxelGrid.applyColumnGravity`: помимо счётчика, возвращать координаты обрушившихся блоков — в переиспользуемом `Int32Array`-буфере (без аллокаций в тике), детерминированно, в порядке обхода колонки снизу вверх.
2. `BlockEditor.ts`: добавить значения в `BlockDamageCause` (`Dig = 2`, `Erosion = 3`) и метод `removeBlock(x, y, z, cause)` с теми же проверками, что у `grid.setBlock`, но со снимком колонки до/после — так `collectChanges` включит обрушившиеся блоки в `BLOCK_COLLAPSED`, а `BLOCK_DESTROYED` получит только выкопанный/размытый блок.
3. `SimulationEngine.executeCommand` (`PLACE_BLOCK` с `Air`): идти через `blockEditor.removeBlock(..., Dig)` вместо `grid.setBlock`; событие попадёт в `drainEvents()` через существующий `flushBlockEvents()`.
4. `WaterSystem`: не вводить зависимость `water → BlockEditor` напрямую (иначе цикл `water ↔ grid`). Варианты: `WaterSystem.step()` возвращает список разрушенных им клеток, и `SimulationEngine.stepWorld` прокручивает их через `BlockEditor`; либо `WaterSystem` принимает в конструктор узкий интерфейс `BlockRemover`. Выбрать вариант без замыканий в горячем пути (правило C#-переноса, `stack-and-arch.md` Правило 1).
5. Проверить потребителей события: `client-web` (`VoxelScene`, `GridChangeTracker`) перестраивает меши по `terrainVersion` — убедиться, что новые события не дают дубля визуальных эффектов; HUD-подсказки, если они различают `cause`, должны корректно принимать новые значения.

## Проверка
- Тест в `packages/core-sim/tests/Gravity.test.ts` (тема «gravity collapse» разрешена политикой `AGENTS.md` §5): выкопать опору под колонкой из двух блоков командой `executeCommand({ type: "PLACE_BLOCK", …, block: BlockType.Air })` → в `drainEvents()` по одному `BLOCK_COLLAPSED` на каждый обрушившийся блок с `cause = Dig`.
- Тест в `tests/Water.test.ts`: размыв опоры сухого песка за 10 водных тиков → `BLOCK_COLLAPSED` с `cause = Erosion`.
- Лимит §5: по одному сфокусированному кейсу с ≤ 5 утверждениями, существующие кейсы не раздувать.
- `npm test` в `packages/core-sim`, `npx tsc --noEmit -p packages/core-sim`, `npx tsc --noEmit -p packages/client-web` — зелёные.
- Детерминизм: два прогона с одинаковым seed дают идентичный поток `SimEvent`.

## Риски
- `SimEvent` получает новые события в фазе стройки — любой код, считавший `BLOCK_COLLAPSED` исключительно боевым, нужно проверить.
- `BlockEditor.damageBlock` уже защищает блоки под зданиями (`protectsBlock`); новый `removeBlock` должен сохранять ту же защиту и запрет на `SlopeRock`/`CliffRock`.
