import {
  BlockType,
  BuildingType,
  getBuildingDef,
  getPlayerSquadDef,
  MAX_PLAYER_SQUADS,
  ResourceType,
  SiegeOutcome,
  SiegePhase,
  SimulationEngine,
  SquadType
} from "@sandtide/core-sim";
import { CSSProperties, useEffect, useRef } from "react";
import { VoxelScene } from "./renderer/VoxelScene";
import { SiegeHud, SquadHud, useGameStore } from "./store/useGameStore";

const TOOLS: { label: string; type: BlockType }[] = [
  { label: "Сухой песок", type: BlockType.DrySand },
  { label: "Влажный песок", type: BlockType.WetSand },
  { label: "Доски", type: BlockType.DriftwoodPlank },
  { label: "Шлюз", type: BlockType.SluiceClosed }
];

const BUILDINGS: { label: string; type: BuildingType }[] = [
  { label: "Лесопилка", type: BuildingType.Sawmill },
  { label: "Винокурня", type: BuildingType.Distillery },
  { label: "Каменоломня", type: BuildingType.Quarry },
  { label: "Фальконет", type: BuildingType.FalconetTurret }
];

const RESOURCES: { label: string; costLabel: string; type: ResourceType }[] = [
  { label: "Доски", costLabel: "Досок", type: ResourceType.Planks },
  { label: "Ром", costLabel: "Рома", type: ResourceType.Rum },
  { label: "Ядра", costLabel: "Ядер", type: ResourceType.Cannonballs }
];

const SQUAD_TYPES: { label: string; note: string; type: SquadType }[] = [
  { label: "Абордажники", note: "6 · павезы", type: SquadType.Shieldbearers },
  { label: "Крабы-сапёры", note: "4 · подкоп", type: SquadType.Sappers }
];

function squadLabel(type: SquadType): string {
  for (const squad of SQUAD_TYPES) {
    if (squad.type === type) return squad.label;
  }
  return "Отряд";
}

function squadCost(type: SquadType): string {
  const def = getPlayerSquadDef(type);
  const parts: string[] = [];
  for (const resource of RESOURCES) {
    const amount = def.recruitCost[resource.type];
    if (amount > 0) parts.push(`${amount} ${resource.costLabel}`);
  }
  return parts.join(" + ");
}

function squadAffordable(type: SquadType, stock: number[]): boolean {
  const def = getPlayerSquadDef(type);
  for (const resource of RESOURCES) {
    if ((stock[resource.type] ?? 0) < def.recruitCost[resource.type]) return false;
  }
  return true;
}

// The HUD mirrors the warehouse this often; the 3D scene reads the sim every frame.
const HUD_SYNC_MS = 250;

const panelStyle: CSSProperties = {
  position: "absolute", top: 16, left: 16, display: "flex", flexDirection: "column", gap: 8
};
const toolbarStyle: CSSProperties = {
  display: "flex", gap: 8, alignItems: "stretch", background: "rgba(15, 23, 42, 0.85)",
  padding: 12, borderRadius: 10, color: "#fff"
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

function formatTimer(ms: number): string {
  const totalSeconds = Math.max(0, Math.ceil(ms / 1000));
  const minutes = Math.floor(totalSeconds / 60).toString().padStart(2, "0");
  const seconds = (totalSeconds % 60).toString().padStart(2, "0");
  return `${minutes}:${seconds}`;
}

function SiegeBanner({ siege, onStartAssault }: { siege: SiegeHud; onStartAssault: () => void }) {
  const ended = siege.outcome !== SiegeOutcome.Ongoing;
  const isBuild = siege.phase === SiegePhase.Build;
  const headline = ended
    ? siege.outcome === SiegeOutcome.Victory
      ? "Победа! Все волны отбиты"
      : "Поражение: штандарт пал"
    : isBuild
      ? `Волна ${siege.waveNumber}/${siege.waveCount} — подготовка: ${formatTimer(siege.phaseTimeLeftMs)}`
      : `Волна ${siege.waveNumber}/${siege.waveCount}: Идет бой`;
  const flagShare = siege.flagMaxHp > 0 ? Math.max(0, Math.min(1, siege.flagHp / siege.flagMaxHp)) : 0;

  return (
    <div style={{
      position: "absolute", top: 16, left: "50%", transform: "translateX(-50%)",
      minWidth: 300, maxWidth: 380, padding: "10px 14px", borderRadius: 10,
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
          style={{
            padding: "6px 14px", borderRadius: 6, border: "none", cursor: "pointer",
            background: "#f59e0b", color: "#0f172a", fontWeight: 800, fontSize: 13
          }}
        >
          Начать штурм сейчас
        </button>
      )}
      <div style={{ width: "100%", display: "flex", alignItems: "center", gap: 6, fontSize: 11, color: "#cbd5e1" }}>
        <span>Штандарт {siege.flagHp}/{siege.flagMaxHp}</span>
        <div style={{ flex: 1, height: 5, borderRadius: 3, background: "rgba(148, 163, 184, 0.35)", overflow: "hidden" }}>
          <div style={{
            width: `${flagShare * 100}%`, height: "100%",
            background: flagShare > 0.35 ? "#4ade80" : "#f87171"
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
  const {
    selectedBlock, selectedBuilding, selectedSquadId, squads, stock, carriers, siege, sluiceTriggerCounter,
    setSelectedBlock, setSelectedBuilding, selectSquad, syncSquads, setEconomy, syncSiege, triggerSluices
  } = useGameStore();

  useEffect(() => {
    if (!mountRef.current) return;
    const sim = new SimulationEngine(42);
    simRef.current = sim;
    const scene = new VoxelScene(
      mountRef.current,
      sim,
      () => useGameStore.getState().selectedBlock,
      () => useGameStore.getState().selectedBuilding,
      () => useGameStore.getState().setSelectedBuilding(null),
      () => useGameStore.getState().selectedSquadId,
      (id) => useGameStore.getState().selectSquad(id)
    );

    const syncHud = (): void => {
      setEconomy(RESOURCES.map((r) => sim.buildings.getStock(r.type)), sim.logistics.carriers.length);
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
        phaseTimeLeftMs: sim.siege.phaseTimeLeftMs,
        flagHp: sim.flag.hp,
        flagMaxHp: sim.flag.maxHp,
        enemyCount: sim.enemyManager.count
      });
    };

    let last = performance.now();
    let lastHud = 0;
    let rafId = 0;
    const loop = (now: number): void => {
      const realDelta = now - last;
      last = now;
      sim.update(realDelta * scene.getSimulationTimeScale());
      if (now - lastHud >= HUD_SYNC_MS) {
        lastHud = now;
        syncHud();
      }
      scene.syncAndRender();
      rafId = requestAnimationFrame(loop);
    };
    rafId = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(rafId);
      scene.dispose();
      simRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (sluiceTriggerCounter > 0) {
      simRef.current?.executeCommand({ type: "TOGGLE_SLUICES" });
    }
  }, [sluiceTriggerCounter]);

  const recruit = (squadType: SquadType): void => {
    simRef.current?.executeCommand({ type: "RECRUIT_SQUAD", squadType });
  };

  const startAssault = (): void => {
    simRef.current?.executeCommand({ type: "START_ASSAULT" });
  };

  const commandMode = selectedSquadId !== null;
  const armyFull = squads.length >= MAX_PLAYER_SQUADS;

  return (
    <div style={{ width: "100vw", height: "100vh", position: "relative" }} onContextMenu={(e) => e.preventDefault()}>
      <div ref={mountRef} style={{ width: "100%", height: "100%" }} />
      <div style={panelStyle}>
        <div style={toolbarStyle}>
          {TOOLS.map((t) => (
            <button
              key={t.type}
              onClick={() => setSelectedBlock(t.type)}
              style={buttonStyle(!commandMode && selectedBuilding === null && selectedBlock === t.type)}
            >
              {t.label}
            </button>
          ))}
          <button
            onClick={triggerSluices}
            title="Открыть или закрыть шлюзы"
            style={{
              padding: "8px 14px", borderRadius: 6, border: "none", cursor: "pointer",
              background: "#ef4444", color: "#fff", fontWeight: 700, marginLeft: 12
            }}
          >
            Шлюзы
          </button>
        </div>
        <div style={toolbarStyle}>
          {BUILDINGS.map((b) => {
            const cost = getBuildingDef(b.type).cost[ResourceType.Planks];
            const affordable = (stock[ResourceType.Planks] ?? 0) >= cost;
            return (
              <button
                key={b.type}
                disabled={!affordable}
                onClick={() => setSelectedBuilding(selectedBuilding === b.type ? null : b.type)}
                style={buttonStyle(selectedBuilding === b.type, !affordable)}
              >
                <span>{b.label}</span>
                <small style={{ fontWeight: 400, opacity: 0.8 }}>{cost} досок</small>
              </button>
            );
          })}
        </div>
        <div style={toolbarStyle}>
          <span style={sectionLabelStyle}>Армия {squads.length}/{MAX_PLAYER_SQUADS}</span>
          {SQUAD_TYPES.map((s) => {
            const canPay = squadAffordable(s.type, stock);
            const disabled = armyFull || !canPay;
            const reason = armyFull ? "Достигнут лимит отрядов" : !canPay ? "Не хватает ресурсов" : "Нанять отряд у Склада";
            return (
              <button
                key={s.type}
                disabled={disabled}
                title={reason}
                onClick={() => recruit(s.type)}
                style={buttonStyle(false, disabled)}
              >
                <span>{s.label}</span>
                <small style={{ fontWeight: 400, opacity: 0.82 }}>{s.note}</small>
                <small style={{ fontWeight: 400, opacity: 0.82 }}>{squadCost(s.type)}</small>
              </button>
            );
          })}
        </div>
      </div>
      <SiegeBanner siege={siege} onStartAssault={startAssault} />
      <div style={{
        position: "absolute", top: 16, right: 16, display: "flex", flexWrap: "wrap", gap: "4px 14px",
        maxWidth: 520, justifyContent: "flex-end",
        background: "rgba(15, 23, 42, 0.85)", padding: "10px 14px", borderRadius: 10, color: "#fff", fontSize: 13
      }}>
        {RESOURCES.map((r) => (
          <span key={r.type}>{r.label} <b>{stock[r.type] ?? 0}</b></span>
        ))}
        <span>Носильщики <b>{carriers}</b></span>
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
        position: "absolute", bottom: 16, left: 16, maxWidth: 250, color: "#0f172a",
        background: "rgba(255,255,255,0.85)", padding: "8px 12px", borderRadius: 8,
        fontSize: 11, lineHeight: 1.4
      }}>
        <div>ЛКМ — поставить блок / здание | ПКМ — убрать блок / отложить здание | СКМ / Shift+ЛКМ — отправить носильщика</div>
        <div>Отряд: 1/2 или клик — выбрать | ЛКМ по клетке — идти | зажать ЛКМ и потянуть — разворот | Space — замедление 20% | Esc — снять выбор</div>
        <div>Красное кольцо — пути нет или строить нельзя</div>
      </div>
    </div>
  );
}
