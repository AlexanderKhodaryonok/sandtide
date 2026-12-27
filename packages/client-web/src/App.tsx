import { BlockType, SimulationEngine } from "@sandtide/core-sim";
import { useEffect, useRef } from "react";
import { VoxelScene } from "./renderer/VoxelScene";
import { useGameStore } from "./store/useGameStore";

const TOOLS: { label: string; type: BlockType }[] = [
  { label: "Сухой песок", type: BlockType.DrySand },
  { label: "Влажный песок", type: BlockType.WetSand },
  { label: "Доски", type: BlockType.DriftwoodPlank },
  { label: "Шлюз", type: BlockType.SluiceClosed }
];

export function App() {
  const mountRef = useRef<HTMLDivElement>(null);
  const simRef = useRef<SimulationEngine | null>(null);
  const { selectedBlock, setSelectedBlock, sluiceTriggerCounter, triggerSluices } = useGameStore();

  useEffect(() => {
    if (!mountRef.current) return;
    const sim = new SimulationEngine(42);
    simRef.current = sim;
    const scene = new VoxelScene(mountRef.current, sim, () => useGameStore.getState().selectedBlock);

    let last = performance.now();
    let rafId = 0;
    const loop = (now: number) => {
      sim.update(now - last);
      last = now;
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
      simRef.current?.enqueueCommand({ type: "TOGGLE_SLUICES" });
    }
  }, [sluiceTriggerCounter]);

  return (
    <div style={{ width: "100vw", height: "100vh", position: "relative" }} onContextMenu={(e) => e.preventDefault()}>
      <div ref={mountRef} style={{ width: "100%", height: "100%" }} />
      <div style={{
        position: "absolute", top: 16, left: 16, display: "flex", gap: 8,
        background: "rgba(15, 23, 42, 0.85)", padding: 12, borderRadius: 10, color: "#fff"
      }}>
        {TOOLS.map((t) => (
          <button
            key={t.type}
            onClick={() => setSelectedBlock(t.type)}
            style={{
              padding: "8px 12px", borderRadius: 6, border: "none", cursor: "pointer",
              background: selectedBlock === t.type ? "#f59e0b" : "#334155", color: "#fff", fontWeight: 600
            }}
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
      <div style={{
        position: "absolute", bottom: 16, left: 16, color: "#0f172a",
        background: "rgba(255,255,255,0.85)", padding: "8px 12px", borderRadius: 8, fontSize: 13
      }}>
        ЛКМ — поставить блок | ПКМ — убрать блок | СКМ / Shift+ЛКМ — отправить носильщика (красное кольцо — пути нет) | Зажать ЛКМ и тянуть — вращать камеру
      </div>
    </div>
  );
}
