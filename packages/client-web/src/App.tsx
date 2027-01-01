import {
  BUILDING_ORDER,
  BlockType,
  BuildingType,
  RESOURCE_ORDER,
  RESOURCE_TYPES,
  SIEGE_CONFIG,
  SQUAD_ORDER,
  SiegeOutcome,
  SiegePhase,
  SimulationEngine,
  SquadType,
  getBuildingDef,
  getPlayerSquadDef,
  getResourceDef,
  getSquadRecruitDef,
  MAX_PLAYER_SQUADS,
  MAX_CARRIERS_PER_BUILDING,
  TAVERN_HIRE_COST,
  TRADE_OFFER_ORDER,
  TradeOffer,
  TradingPier,
  getTradeOfferDef
} from "@sandtide/core-sim";
import { CSSProperties, useEffect, useRef, useState } from "react";
import { VoxelScene } from "./renderer/VoxelScene";
import { SiegeHud, SquadHud, useGameStore } from "./store/useGameStore";
import { DefeatOverlay } from "./ui/DefeatOverlay";
import {
  canAfford, formatBuildCost, formatRecipe, formatResourceCost, formatTradeOffer, hasBuildCost
} from "./utils/economyText";
import { resourceColorCss } from "./utils/resourceColors";

const DOUBLOON_COST = SIEGE_CONFIG.doubloon.costPlanks;
const TAVERN_HIRE_TEXT = formatResourceCost(TAVERN_HIRE_COST);
const TAVERN_QUEUE_MAX = getBuildingDef(BuildingType.Tavern).outputBufferMax;

const TOOLS: { label: string; type: BlockType; note?: string }[] = [
  { label: "Сухой песок", type: BlockType.DrySand },
  { label: "Влажный песок", type: BlockType.WetSand },
  { label: "Доски", type: BlockType.DriftwoodPlank },
  { label: "Шлюз", type: BlockType.SluiceClosed },
  { label: "Дублон", type: BlockType.Doubloon, note: `${DOUBLOON_COST} досок` }
];

function squadLabel(type: SquadType): string {
  return getSquadRecruitDef(type).label;
}

function squadCost(type: SquadType): string {
  return formatResourceCost(getSquadRecruitDef(type).cost);
}

function squadAffordable(type: SquadType, stock: number[]): boolean {
  return canAfford(getSquadRecruitDef(type).cost, stock);
}

// The HUD mirrors the warehouse this often; the 3D scene reads the sim every frame.
const HUD_SYNC_MS = 250;

// Top HUD: the three groups wrap onto extra rows instead of covering each other on narrow windows.
const topBarStyle: CSSProperties = {
  position: "absolute", top: 16, left: 16, right: 16, zIndex: 10,
  display: "flex", flexWrap: "wrap", alignItems: "flex-start",
  justifyContent: "space-between", gap: 12, pointerEvents: "none"
};
const panelStyle: CSSProperties = {
  display: "flex", flexDirection: "column", gap: 8,
  flex: "0 1 500px", maxWidth: 500, minWidth: 0, pointerEvents: "auto"
};
const toolbarStyle: CSSProperties = {
  display: "flex", flexWrap: "wrap", gap: 8, alignItems: "stretch", background: "rgba(15, 23, 42, 0.85)",
  padding: 12, borderRadius: 10, color: "#fff"
};
const bannerSlotStyle: CSSProperties = {
  flex: "0 1 340px", minWidth: 300, display: "flex", flexDirection: "column",
  alignItems: "center", gap: 8, pointerEvents: "none"
};
const compactToolbarStyle: CSSProperties = {
  ...toolbarStyle, padding: 8, gap: 6, fontSize: 12
};
const pierPanelStyle: CSSProperties = {
  width: "100%", maxWidth: 340, boxSizing: "border-box", padding: "10px 12px",
  borderRadius: 10, background: "rgba(15, 23, 42, 0.92)", color: "#fff",
  display: "flex", flexDirection: "column", gap: 6, pointerEvents: "auto",
  border: "1px solid rgba(245, 158, 11, 0.45)", boxShadow: "0 4px 16px rgba(15, 23, 42, 0.25)"
};
const resourcesStyle: CSSProperties = {
  flex: "0 1 340px", display: "flex", flexWrap: "wrap", gap: "4px 14px",
  justifyContent: "flex-end", marginLeft: "auto", boxSizing: "border-box",
  background: "rgba(15, 23, 42, 0.85)", padding: "10px 14px", borderRadius: 10,
  color: "#fff", fontSize: 13, pointerEvents: "auto"
};
const sectionLabelStyle: CSSProperties = {
  alignSelf: "center", color: "#cbd5e1", fontSize: 12, fontWeight: 700,
  letterSpacing: "0.06em", textTransform: "uppercase", marginRight: 2
};

function buttonStyle(active: boolean, disabled = false): CSSProperties {
  return {
    padding: "8px 12px", borderRadius: 6, border: "none", cursor: disabled ? "default" : "pointer",
    background: active ? "#f59e0b" : "#334155", color: "#fff", fontWeight: 600,
    opacity: disabled ? 0.5 : 1,
    display: "flex", flexDirection: "column", alignItems: "flex-start", gap: 2
  };
}

function squadCardStyle(selected: boolean): CSSProperties {
  return {
    minWidth: 176, padding: "9px 12px", borderRadius: 9, textAlign: "left",
    border: selected ? "2px solid #fde047" : "2px solid rgba(148, 163, 184, 0.35)",
    background: selected ? "rgba(51, 65, 85, 0.96)" : "rgba(15, 23, 42, 0.88)",
    color: "#fff", cursor: "pointer", display: "flex", flexDirection: "column", gap: 4
  };
}

function SquadCard({
  squad, index, selected, onSelect
}: {
  squad: SquadHud;
  index: number;
  selected: boolean;
  onSelect: () => void;
}) {
  const def = getPlayerSquadDef(squad.type);
  const hpShare = squad.maxHp > 0 ? Math.max(0, Math.min(1, squad.totalHp / squad.maxHp)) : 0;
  return (
    <button onClick={onSelect} style={squadCardStyle(selected)}>
      <span style={{ fontWeight: 700, fontSize: 13 }}>
        <span style={{
          display: "inline-block", minWidth: 18, marginRight: 6, padding: "1px 5px",
          borderRadius: 4, background: selected ? "#fde047" : "#475569", color: selected ? "#0f172a" : "#fff",
          textAlign: "center", fontSize: 11
        }}>
          {index + 1}
        </span>
        {squadLabel(squad.type)}
      </span>
      <span style={{ fontSize: 11, color: "#cbd5e1" }}>
        {squad.aliveCount}/{def.unitCount} юнитов · HP {squad.totalHp}/{squad.maxHp}
      </span>
      <div style={{ height: 5, borderRadius: 3, background: "rgba(148, 163, 184, 0.3)", overflow: "hidden" }}>
        <div style={{ width: `${hpShare * 100}%`, height: "100%", background: "#4ade80" }} />
      </div>
    </button>
  );
}

function SiegeBanner({
  siege, hasWarehouse, hasTownHall, onStartAssault
}: {
  siege: SiegeHud;
  hasWarehouse: boolean;
  hasTownHall: boolean;
  onStartAssault: () => void;
}) {
  const ended = siege.outcome !== SiegeOutcome.Ongoing;
  const isBuild = siege.phase === SiegePhase.Build;
  const headline = ended
    ? siege.outcome === SiegeOutcome.Victory
      ? "Победа! Все волны отбиты"
      : "Поражение: ратуша разрушена"
    : !hasTownHall
      ? hasWarehouse ? "Постройте Ратушу" : "Разместите Склад и Ратушу"
      : isBuild
        ? `Волна ${siege.waveNumber}/${siege.waveCount} — подготовка`
        : `Волна ${siege.waveNumber}/${siege.waveCount}: Идет бой`;
  const townHallShare = siege.townHallMaxHp > 0
    ? Math.max(0, Math.min(1, siege.townHallHp / siege.townHallMaxHp))
    : 0;

  return (
    <div style={{
      width: "100%", maxWidth: 380, boxSizing: "border-box", padding: "10px 14px", borderRadius: 10,
      pointerEvents: "auto",
      background: ended
        ? siege.outcome === SiegeOutcome.Victory ? "rgba(20, 83, 45, 0.92)" : "rgba(127, 29, 29, 0.92)"
        : "rgba(15, 23, 42, 0.88)",
      color: "#fff", display: "flex", flexDirection: "column", alignItems: "center", gap: 6,
      boxShadow: "0 4px 18px rgba(15, 23, 42, 0.25)"
    }}>
      <div style={{ fontSize: 15, fontWeight: 700 }}>{headline}</div>
      {!ended && isBuild && (
        <button
          onClick={onStartAssault}
          disabled={!hasTownHall}
          title={hasTownHall ? undefined : "Сначала постройте Ратушу"}
          style={{
            padding: "6px 14px", borderRadius: 6, border: "none",
            cursor: hasTownHall ? "pointer" : "default",
            background: "#f59e0b", color: "#0f172a", fontWeight: 800, fontSize: 13,
            opacity: hasTownHall ? 1 : 0.45
          }}
        >
          Начать штурм
        </button>
      )}
      <div style={{ width: "100%", display: "flex", alignItems: "center", gap: 6, fontSize: 11, color: "#cbd5e1" }}>
        <span>Ратуша {siege.townHallHp}/{siege.townHallMaxHp}</span>
        <div style={{ flex: 1, height: 5, borderRadius: 3, background: "rgba(148, 163, 184, 0.35)", overflow: "hidden" }}>
          <div style={{
            width: `${townHallShare * 100}%`, height: "100%",
            background: townHallShare > 0.35 ? "#4ade80" : "#f87171"
          }} />
        </div>
        {!isBuild && !ended && <span>Враги: {siege.enemyCount}</span>}
      </div>
    </div>
  );
}

export function App() {
  const mountRef = useRef<HTMLDivElement>(null);
  const simRef = useRef<SimulationEngine | null>(null);
  // Bumped on restart: recreates the simulation and the 3D scene from scratch.
  const [runId, setRunId] = useState(0);
  const {
    selectedBlock, selectedBuilding, selectedSquadId, squads, stock, carriers, hasWarehouse, hasTownHall,
    hasTavern, tavernHires, buildings, tradingPiers, siege, sluiceTriggerCounter, linkMode, roadTool,
    setSelectedBlock, setSelectedBuilding, selectSquad, rotatePlacement, setRoadTool, syncSquads,
    setEconomy, syncTradingPiers, syncSiege, triggerSluices, setLinkMode, resetGame
  } = useGameStore();
  const [carrierTargetId, setCarrierTargetId] = useState<number | null>(null);
  const [pierTargetId, setPierTargetId] = useState<number | null>(null);

  useEffect(() => {
    if (!mountRef.current) return;
    const sim = new SimulationEngine(42, import.meta.env.DEV);
    simRef.current = sim;
    const scene = new VoxelScene(
      mountRef.current,
      sim,
      () => useGameStore.getState().selectedBlock,
      () => useGameStore.getState().selectedBuilding,
      () => useGameStore.getState().placementRotation,
      (delta) => useGameStore.getState().rotatePlacement(delta),
      () => useGameStore.getState().setSelectedBuilding(null),
      () => useGameStore.getState().selectedSquadId,
      (id) => useGameStore.getState().selectSquad(id),
      () => useGameStore.getState().linkMode,
      (on) => useGameStore.getState().setLinkMode(on),
      () => useGameStore.getState().roadTool
    );

    const syncHud = (): void => {
      const tavern = sim.buildings.tavern;
      setEconomy(
        RESOURCE_TYPES.map((type) => sim.buildings.getStock(type)),
        sim.logistics.carriers.length,
        sim.buildings.hub !== null,
        sim.buildings.townHall !== null,
        tavern !== null,
        tavern?.getAvailableHires() ?? 0,
        sim.buildings.getAll().map((building) => ({
          id: building.id,
          label: getBuildingDef(building.type).label,
          x: building.x,
          z: building.z,
          carriers: sim.logistics.carrierCountFor(building.id),
          hasRoad: sim.roads.getAccess(building.id) !== null
        }))
      );
      const pierDef = getBuildingDef(BuildingType.TradingPier);
      syncTradingPiers(
        sim.buildings.getAll()
          .filter((building): building is TradingPier => building instanceof TradingPier)
          .map((pier) => ({
            id: pier.id,
            x: pier.x,
            z: pier.z,
            offer: pier.offer,
            inputUnits: pierDef.inputBufferMax - pier.getReceiveRoom(),
            inputMax: pierDef.inputBufferMax,
            outputUnits: Math.round(pier.getOutputFill() * pierDef.outputBufferMax),
            outputMax: pierDef.outputBufferMax,
            working: pier.isWorking,
            canChangeOffer: pier.canChangeOffer
          }))
      );
      syncSquads(sim.squadManager.getAll().map((squad) => ({
        id: squad.id,
        type: squad.type,
        aliveCount: squad.aliveCount,
        totalHp: squad.totalHp,
        maxHp: squad.maxTotalHp,
        facing: squad.facing,
        isMoving: squad.isMoving
      })));
      syncSiege({
        phase: sim.siege.phase,
        outcome: sim.siege.outcome,
        waveNumber: sim.siege.waveNumber,
        waveCount: sim.siege.waveCount,
        townHallHp: sim.townHall?.hp ?? 0,
        townHallMaxHp: sim.townHall?.maxHp ?? getBuildingDef(BuildingType.TownHall).maxHp,
        enemyCount: sim.enemyManager.count
      });
    };

    let last = performance.now();
    let lastHud = 0;
    let rafId = 0;
    const loop = (now: number): void => {
      // Schedule the next frame first: a single bad frame must never stop the game loop for good.
      rafId = requestAnimationFrame(loop);
      const frameStart = performance.now();
      const realDelta = now - last;
      last = now;
      sim.update(realDelta * scene.getSimulationTimeScale());
      if (now - lastHud >= HUD_SYNC_MS) {
        lastHud = now;
        syncHud();
      }
      scene.syncAndRender();
      scene.recordFrame(now, realDelta, performance.now() - frameStart);
    };
    rafId = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(rafId);
      scene.dispose();
      simRef.current = null;
    };
  }, [runId]);

  // A unique building leaves the hand as soon as its placed copy stands on the island.
  useEffect(() => {
    if (
      (selectedBuilding === BuildingType.Warehouse && hasWarehouse) ||
      (selectedBuilding === BuildingType.TownHall && hasTownHall)
    ) {
      setSelectedBuilding(null);
    }
  }, [selectedBuilding, hasWarehouse, hasTownHall, setSelectedBuilding]);

  // Linking belongs to the build phase: leave the mode as soon as the assault starts or the siege ends.
  const canLink = siege.phase === SiegePhase.Build && siege.outcome === SiegeOutcome.Ongoing;
  useEffect(() => {
    if (linkMode && !canLink) setLinkMode(false);
  }, [linkMode, canLink, setLinkMode]);

  useEffect(() => {
    if (sluiceTriggerCounter > 0) {
      simRef.current?.executeCommand({ type: "TOGGLE_SLUICES" });
    }
  }, [sluiceTriggerCounter]);

  const recruit = (squadType: SquadType): void => {
    simRef.current?.executeCommand({ type: "RECRUIT_SQUAD", squadType });
  };

  const hireCarrier = (buildingId: number): void => {
    simRef.current?.executeCommand({ type: "HIRE_CARRIER", buildingId });
  };

  const setTradeOffer = (offer: TradeOffer): void => {
    const target = tradingPiers.find((pier) => pier.id === pierTargetId) ?? tradingPiers[0];
    if (target === undefined) return;
    simRef.current?.executeCommand({ type: "SET_TRADE_OFFER", buildingId: target.id, offer });
  };

  const startAssault = (): void => {
    simRef.current?.executeCommand({ type: "START_ASSAULT" });
  };

  const restart = (): void => {
    resetGame();
    setRunId((id) => id + 1);
  };

  const commandMode = selectedSquadId !== null;
  const armyFull = squads.length >= MAX_PLAYER_SQUADS;
  const tavernReady = hasTavern && tavernHires > 0;
  const carrierTargets = buildings.filter(
    (building) => building.hasRoad && building.carriers < MAX_CARRIERS_PER_BUILDING
  );
  const carrierTarget =
    carrierTargets.find((building) => building.id === carrierTargetId) ??
    carrierTargets[0] ??
    null;
  const carrierDisabled = carrierTarget === null || !tavernReady;
  const carrierReason = !hasTavern
    ? "Сначала постройте Таверну"
    : !tavernReady
      ? "В таверне нет 2 рома и 1 рыбы"
      : carrierTarget === null
        ? "Нет зданий с дорогой и свободным местом под носильщика"
        : "Нанять второго носильщика в выбранное здание";
  const pierTarget =
    tradingPiers.find((pier) => pier.id === pierTargetId) ?? tradingPiers[0] ?? null;
  const pierOfferDisabled = pierTarget === null || !pierTarget.canChangeOffer;
  const pierOfferReason = pierTarget === null
    ? "Сначала постройте Торговый пирс"
    : !pierTarget.canChangeOffer
      ? pierTarget.working
        ? "Сделка уже идёт — дождитесь её окончания"
        : "В выходном буфере не хватает места, чтобы вернуть неиспользованный товар"
      : "Выберите, что пирс покупает или продаёт";

  return (
    <div style={{ width: "100vw", height: "100vh", position: "relative" }} onContextMenu={(e) => e.preventDefault()}>
      <div ref={mountRef} style={{ width: "100%", height: "100%" }} />
      <div style={topBarStyle}>
        <div style={panelStyle}>
        <div style={toolbarStyle}>
          {TOOLS.map((t) => (
            <button
              key={t.type}
              onClick={() => setSelectedBlock(t.type)}
              title={t.type === BlockType.Doubloon
                ? `Нажимной дублон: ${DOUBLOON_COST} досок. Враг на плите открывает связанный шлюз.`
                : undefined}
              style={buttonStyle(
                !commandMode && selectedBuilding === null && !linkMode && !roadTool && selectedBlock === t.type
              )}
            >
              <span>{t.label}</span>
              {t.note !== undefined && (
                <small style={{ fontWeight: 400, opacity: 0.82 }}>{t.note}</small>
              )}
            </button>
          ))}
          <button
            onClick={() => setRoadTool(!roadTool)}
            title="Дорога: ЛКМ — протянуть от точки до точки, ПКМ — убрать ближайшее ребро. Дорога сама огибает препятствия и соединяется с фонарями зданий."
            style={buttonStyle(!commandMode && selectedBuilding === null && !linkMode && roadTool)}
          >
            <span>Дорога</span>
            <small style={{ fontWeight: 400, opacity: 0.82 }}>огибает препятствия</small>
          </button>
          <button
            onClick={() => setLinkMode(!linkMode)}
            disabled={!canLink && !linkMode}
            title="Связка триггера: клик по дублону, затем по шлюзу (ПКМ или Esc — отмена)"
            style={{
              padding: "8px 14px", borderRadius: 6, border: "none",
              cursor: !canLink && !linkMode ? "default" : "pointer",
              background: linkMode ? "#fbbf24" : "#334155",
              color: linkMode ? "#0f172a" : "#fff", fontWeight: 700,
              opacity: !canLink && !linkMode ? 0.45 : 1,
              marginLeft: 12
            }}
          >
            Связка
          </button>
          <button
            onClick={triggerSluices}
            title="Открыть или закрыть шлюзы"
            style={{
              padding: "8px 14px", borderRadius: 6, border: "none", cursor: "pointer",
              background: "#ef4444", color: "#fff", fontWeight: 700, marginLeft: 4
            }}
          >
            Шлюзы
          </button>
        </div>
        <div style={compactToolbarStyle}>
          {BUILDING_ORDER.map((type) => {
            const def = getBuildingDef(type);
            const alreadyBuilt =
              (type === BuildingType.Warehouse && hasWarehouse) ||
              (type === BuildingType.TownHall && hasTownHall);
            const affordable = !alreadyBuilt && canAfford(def.buildCost, stock);
            const costNote = hasBuildCost(def.buildCost)
              ? formatBuildCost(def.buildCost)
              : def.note.length > 0 ? def.note : "бесплатно";
            const recipeNote = def.hasRecipe ? formatRecipe(def) : undefined;
            return (
              <button
                key={type}
                disabled={!affordable}
                title={alreadyBuilt ? "Уже построено" : def.note}
                onClick={() => setSelectedBuilding(selectedBuilding === type ? null : type)}
                style={{ ...buttonStyle(selectedBuilding === type, !affordable), padding: "5px 8px" }}
              >
                <span>{def.label}</span>
                <small style={{ fontWeight: 400, opacity: 0.8 }}>{costNote}</small>
                {recipeNote !== undefined && (
                  <small style={{ fontWeight: 400, opacity: 0.7 }}>{recipeNote}</small>
                )}
              </button>
            );
          })}
        </div>
        <div style={toolbarStyle}>
          <span style={sectionLabelStyle}>Армия {squads.length}/{MAX_PLAYER_SQUADS}</span>
          {SQUAD_ORDER.map((type) => {
            const recruitDef = getSquadRecruitDef(type);
            const canPayStock = squadAffordable(type, stock);
            const disabled = armyFull || !tavernReady || !canPayStock;
            const reason = armyFull
              ? "Достигнут лимит отрядов"
              : !hasTavern
                ? "Сначала постройте Таверну"
                : !tavernReady
                  ? "В таверне нет 2 рома и 1 рыбы"
                  : !canPayStock
                    ? "Не хватает железа или досок на складе"
                    : "Нанять отряд в Таверне";
            return (
              <button
                key={type}
                disabled={disabled}
                title={reason}
                onClick={() => recruit(type)}
                style={buttonStyle(false, disabled)}
              >
                <span>{recruitDef.label}</span>
                {recruitDef.note.length > 0 && (
                  <small style={{ fontWeight: 400, opacity: 0.82 }}>{recruitDef.note}</small>
                )}
                <small style={{ fontWeight: 400, opacity: 0.82 }}>
                  Таверна: {TAVERN_HIRE_TEXT}
                </small>
                <small style={{ fontWeight: 400, opacity: 0.82 }}>
                  Склад: {squadCost(type)}
                </small>
              </button>
            );
          })}
          <span style={sectionLabelStyle}>
            Таверна {hasTavern ? `${tavernHires}/${TAVERN_QUEUE_MAX}` : "—"}
          </span>
          <select
            aria-label="Здание для дополнительного носильщика"
            title="Выберите здание, к которому прикрепить второго носильщика"
            value={carrierTarget?.id ?? ""}
            onChange={(event) => setCarrierTargetId(Number(event.target.value))}
            disabled={carrierTargets.length === 0}
            style={{
              padding: "8px 8px", borderRadius: 6, border: "none", background: "#334155",
              color: "#fff", fontSize: 12, fontWeight: 600, maxWidth: 220
            }}
          >
            {carrierTargets.length === 0 && <option value="">нет зданий с местом</option>}
            {carrierTargets.map((building) => (
              <option key={building.id} value={building.id}>
                {building.label} [{building.x},{building.z}] · {building.carriers}/{MAX_CARRIERS_PER_BUILDING}
              </option>
            ))}
          </select>
          <button
            disabled={carrierDisabled}
            title={carrierReason}
            onClick={() => carrierTarget !== null && hireCarrier(carrierTarget.id)}
            style={buttonStyle(false, carrierDisabled)}
          >
            <span>Доп. носильщик</span>
            <small style={{ fontWeight: 400, opacity: 0.82 }}>
              Таверна: {TAVERN_HIRE_TEXT}
            </small>
            <small style={{ fontWeight: 400, opacity: 0.82 }}>
              Макс. {MAX_CARRIERS_PER_BUILDING} на здание
            </small>
          </button>
        </div>
        </div>
        <div style={bannerSlotStyle}>
          <SiegeBanner
            siege={siege}
            hasWarehouse={hasWarehouse}
            hasTownHall={hasTownHall}
            onStartAssault={startAssault}
          />
          {selectedBuilding !== null && (
            <div style={{
              padding: "7px 14px", borderRadius: 12, textAlign: "center",
              background: "rgba(15, 23, 42, 0.9)", border: "1px solid #38bdf8",
              color: "#e0f2fe", fontSize: 12, fontWeight: 700, lineHeight: 1.35,
              boxShadow: "0 4px 16px rgba(15, 23, 42, 0.3)"
            }}>
              {getBuildingDef(selectedBuilding).label}: R — повернуть · Shift+R — в обратную
              сторону · ПКМ — отложить
            </div>
          )}
          {linkMode && (
            <div style={{
              padding: "7px 14px", borderRadius: 12, textAlign: "center",
              background: "rgba(120, 53, 15, 0.94)", border: "1px solid #fbbf24",
              color: "#fef3c7", fontSize: 12, fontWeight: 700, lineHeight: 1.35,
              boxShadow: "0 4px 16px rgba(15, 23, 42, 0.3)"
            }}>
              Связка: клик по дублону, затем по шлюзу · ПКМ / Esc — отмена
            </div>
          )}
          {pierTarget !== null && (
            <div style={pierPanelStyle}>
              <div style={{ display: "flex", justifyContent: "space-between", gap: 8, fontSize: 12 }}>
                <b>Торговый пирс [{pierTarget.x},{pierTarget.z}]</b>
                <span style={{ color: pierTarget.working ? "#fcd34d" : "#cbd5e1" }}>
                  {pierTarget.working ? "сделка идёт" : "ожидает товар"} ·{" "}
                  {pierTarget.inputUnits}/{pierTarget.inputMax} →{" "}
                  {pierTarget.outputUnits}/{pierTarget.outputMax}
                </span>
              </div>
              {tradingPiers.length > 1 && (
                <select
                  aria-label="Торговый пирс"
                  value={pierTarget.id}
                  onChange={(event) => setPierTargetId(Number(event.target.value))}
                  style={{
                    padding: "6px 8px", borderRadius: 6, border: "none", background: "#334155",
                    color: "#fff", fontSize: 12, fontWeight: 600, width: "100%"
                  }}
                >
                  {tradingPiers.map((pier) => (
                    <option key={pier.id} value={pier.id}>
                      Пирс [{pier.x},{pier.z}] · {pier.working ? "сделка идёт" : "ожидает"}
                    </option>
                  ))}
                </select>
              )}
              <select
                aria-label="Сделка торгового пирса"
                title={pierOfferReason}
                value={String(pierTarget.offer)}
                onChange={(event) => setTradeOffer(Number(event.target.value) as TradeOffer)}
                disabled={pierOfferDisabled}
                style={{
                  padding: "7px 8px", borderRadius: 6, border: "none",
                  background: pierOfferDisabled ? "#1e293b" : "#334155",
                  color: "#fff", fontSize: 12, fontWeight: 600, width: "100%",
                  opacity: pierOfferDisabled ? 0.7 : 1
                }}
              >
                {TRADE_OFFER_ORDER.map((offer) => {
                  const offerDef = getTradeOfferDef(offer);
                  return (
                    <option key={offer} value={offer}>
                      {offerDef.label}: {formatTradeOffer(offerDef)}
                    </option>
                  );
                })}
              </select>
              {pierOfferDisabled && (
                <span style={{ fontSize: 11, color: "#fcd34d", lineHeight: 1.3 }}>
                  {pierOfferReason}
                </span>
              )}
            </div>
          )}
        </div>
        <div style={resourcesStyle}>
          {RESOURCE_ORDER.map((type) => (
            <span key={type} style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
              <span style={{
                width: 8, height: 8, borderRadius: 4, display: "inline-block",
                background: resourceColorCss(type)
              }} />
              {getResourceDef(type).label} <b>{stock[type] ?? 0}</b>
            </span>
          ))}
          <span>Носильщики <b>{carriers}</b></span>
        </div>
      </div>
      {squads.length > 0 && (
        <div style={{
          position: "absolute", bottom: 16, left: "50%", transform: "translateX(-50%)",
          display: "flex", gap: 10
        }}>
          {squads.map((squad, index) => (
            <SquadCard
              key={squad.id}
              squad={squad}
              index={index}
              selected={squad.id === selectedSquadId}
              onSelect={() => selectSquad(squad.id === selectedSquadId ? null : squad.id)}
            />
          ))}
        </div>
      )}
      <div style={{
        position: "absolute", bottom: 16, left: 16, maxWidth: 320, color: "#0f172a",
        background: "rgba(255,255,255,0.85)", padding: "8px 12px", borderRadius: 8,
        fontSize: 11, lineHeight: 1.4
      }}>
        <div>Камера: WASD / стрелки или ПКМ-драг — панорамирование | Q / E или СКМ-драг — вращение | колесо — зум | Backspace — сбросить угол</div>
        <div>ЛКМ — поставить блок / здание | R / Shift+R — повернуть здание | ПКМ (клик) — убрать блок / отложить здание | Shift+ЛКМ или СКМ (клик) — отправить носильщика</div>
        <div>Дорога: ЛКМ — протянуть между точками, ПКМ — убрать ближайший участок. Трасса сама огибает препятствия и соединяется с фонарями зданий.</div>
        <div>Отряд: 1/2 или клик — выбрать | ЛКМ по клетке — идти | зажать ЛКМ и потянуть — разворот | Space — замедление 20% | Esc — снять выбор</div>
        <div>Дублон ({DOUBLOON_COST} досок) — клик по плите или «Связка», затем клик по шлюзу. Враг на плите открывает шлюз через 0.5 с, перезарядка 15 с.</div>
        <div>Таверна принимает ром и рыбу; в ней нанимают отряды ({TAVERN_HIRE_TEXT} из буфера таверны + железо и доски со склада) и второго носильщика для любого здания.</div>
        <div>Торговый пирс ставится в воду (R — повернуть настил к пляжу); сделка выбирается в его панели.</div>
        <div>Красное кольцо — пути нет или строить нельзя</div>
      </div>
      {siege.outcome === SiegeOutcome.Defeat && (
        <DefeatOverlay
          waveNumber={siege.waveNumber}
          waveCount={siege.waveCount}
          onRestart={restart}
        />
      )}
    </div>
  );
}
