import { CSSProperties } from "react";

const overlayStyle: CSSProperties = {
  position: "absolute",
  inset: 0,
  zIndex: 30,
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  background: "rgba(2, 6, 23, 0.74)",
  backdropFilter: "blur(3px)"
};

const cardStyle: CSSProperties = {
  minWidth: 320,
  maxWidth: 440,
  padding: "26px 30px",
  borderRadius: 14,
  border: "1px solid rgba(248, 113, 113, 0.45)",
  background: "rgba(15, 23, 42, 0.96)",
  color: "#fff",
  display: "flex",
  flexDirection: "column",
  alignItems: "center",
  gap: 10,
  textAlign: "center",
  boxShadow: "0 18px 48px rgba(2, 6, 23, 0.55)"
};

const buttonStyle: CSSProperties = {
  marginTop: 8,
  padding: "10px 26px",
  borderRadius: 8,
  border: "none",
  cursor: "pointer",
  background: "#f59e0b",
  color: "#0f172a",
  fontWeight: 800,
  fontSize: 15
};

/** Full-screen defeat screen shown when the enemies take the Pirate Flag Standard. */
export function DefeatOverlay({
  waveNumber, waveCount, onRestart
}: {
  waveNumber: number;
  waveCount: number;
  onRestart: () => void;
}) {
  return (
    <div style={overlayStyle} role="dialog" aria-modal="true" aria-label="Поражение">
      <div style={cardStyle}>
        <div style={{
          fontSize: 12, letterSpacing: "0.16em", textTransform: "uppercase", color: "#fca5a5",
          fontWeight: 700
        }}>
          Поражение
        </div>
        <div style={{ fontSize: 28, fontWeight: 800, lineHeight: 1.15 }}>
          Штандарт захвачен
        </div>
        <div style={{ fontSize: 13, color: "#cbd5e1", lineHeight: 1.45 }}>
          Флот Короны прорвался к Штандарту на волне {waveNumber}/{waveCount}.
          Соберите новый форт и попробуйте снова.
        </div>
        <button onClick={onRestart} style={buttonStyle}>Рестарт</button>
      </div>
    </div>
  );
}
