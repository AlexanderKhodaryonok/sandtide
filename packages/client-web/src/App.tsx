import { BlockType, BuildingType, ResourceType, SimulationEngine, getBuildingDef } from "@sandtide/core-sim";
import { CSSProperties, useEffect, useRef } from "react";
import { VoxelScene } from "./renderer/VoxelScene";
import { useGameStore } from "./store/useGameStore";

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

const RESOURCES: { label: string; type: ResourceType }[] = [
  { label: "Доски", type: ResourceType.Planks },
  { label: "Ром", type: ResourceType.Rum },
  { label: "Ядра", type: ResourceType.Cannonballs }
];

// The HUD mirrors the warehouse this often; the 3D scene reads the sim every frame.
const HUD_SYNC_MS = 250;

const panelStyle: CSSProperties = {
  position: "absolute", top: 16, left: 16, display: "flex", flexDirection: "column", gap: 8
};
const toolbarStyle: CSSProperties = {
  display: "flex", gap: 8, background: "rgba(15, 23, 42, 0.85)", padding: 12, borderRadius: 10, color: "#fff"
};

function buttonStyle(active: boolean, disabled = false): CSSProperties {
  return {
    padding: "8px 12px", borderRadius: 6, border: "none", cursor: disabled ? "default" : "pointer",
    background: active ? "#f59e0b" : "#334155", color: "#fff", fontWeight: 600,
    opacity: disabled ? 0.5 : 1,
    display: "flex", flexDirection: "column", alignItems: "flex-start", gap: 2
  };
}

export function App() {
  const mountRef = useRef<HTMLDivElement>(null);
  const simRef = useRef<SimulationEngine | null>(null);
  const {
    selectedBlock, selectedBuilding, stock, carriers, sluiceTriggerCounter,
    setSelectedBlock, setSelectedBuilding, setEconomy, triggerSluices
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
      () => useGameStore.getState().setSelectedBuilding(null)
    );

    let last = performance.now();
    let lastHud = 0;
    let rafId = 0;
    const loop = (now: number) => {
      sim.update(now - last);
      last = now;
      if (now - lastHud >= HUD_SYNC_MS) {
        lastHud = now;
        setEconomy(RESOURCES.map((r) => sim.buildings.getStock(r.type)), sim.logistics.carriers.length);
      }
      scene.syncAndRender();
      rafId = requestAnimationFrame(loop);
    };
    rafId = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(rafId);
      scene.dispose();
    };
  }, []);

  useEffect(() => {
    if (sluiceTriggerCounter > 0) {
      simRef.current?.executeCommand({ type: "TOGGLE_SLUICES" });
    }
  }, [sluiceTriggerCounter]);

  return (
    <div style={{ width: "100vw", height: "100vh", position: "relative" }} onContextMenu={(e) => e.preventDefault()}>
      <div ref={mountRef} style={{ width: "100%", height: "100%" }} />
      <div style={panelStyle}>
        <div style={toolbarStyle}>
          {TOOLS.map((t) => (
            <button
              key={t.type}
              onClick={() => setSelectedBlock(t.type)}
              style={buttonStyle(selectedBuilding === null && selectedBlock === t.type)}
            >
              {t.label}
            </button>
          ))}
          <button
            onClick={triggerSluices}
            style={{
              padding: "8px 14px", borderRadius: 6, border: "none", cursor: "pointer",
              background: "#ef4444", color: "#fff", fontWeight: 700, marginLeft: 12
            }}
          >
            Открыть / Закрыть шлюзы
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
      </div>
      <div style={{
        position: "absolute", top: 16, right: 16, display: "flex", gap: 14,
        background: "rgba(15, 23, 42, 0.85)", padding: "10px 14px", borderRadius: 10, color: "#fff", fontSize: 14
      }}>
        {RESOURCES.map((r) => (
          <span key={r.type}>{r.label} <b>{stock[r.type] ?? 0}</b></span>
        ))}
        <span>Носильщики <b>{carriers}</b></span>
      </div>
      <div style={{
        position: "absolute", bottom: 16, left: 16, color: "#0f172a",
        background: "rgba(255,255,255,0.85)", padding: "8px 12px", borderRadius: 8, fontSize: 13
      }}>
        ЛКМ — поставить блок / здание | ПКМ — убрать блок / отложить здание | СКМ / Shift+ЛКМ — отправить носильщика | Красное кольцо — пути нет или строить нельзя | Зажать ЛКМ и тянуть — вращать камеру
      </div>
    </div>
  );
}
