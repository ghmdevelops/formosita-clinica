import { ImageResponse } from "next/og";
import { BRAND } from "@/lib/brand";

/** Imagem que aparece ao compartilhar o link do site (WhatsApp, Instagram, Facebook, LinkedIn, Telegram...). */
export const alt = `${BRAND.name}: ${BRAND.tagline}`;
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const CHIPS = ["Horários livres em tempo real", "Histórico e chat com a clínica", "Confirmação direto com a clínica"];

export default function OpengraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: 72,
          color: "white",
          position: "relative",
          background: "linear-gradient(135deg, #c93c7c 0%, #8f1f55 55%, #4a1030 100%)",
        }}
      >
        <div style={{ position: "absolute", top: -160, right: -120, width: 520, height: 520, borderRadius: 9999, background: "rgba(255,255,255,0.10)", display: "flex" }} />
        <div style={{ position: "absolute", bottom: -220, left: -140, width: 560, height: 560, borderRadius: 9999, background: "rgba(255,160,205,0.18)", display: "flex" }} />

        <div style={{ display: "flex", alignItems: "center", gap: 20 }}>
          <svg width="84" height="84" viewBox="0 0 512 512">
            <defs>
              <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0" stopColor="#ffffff" stopOpacity="0.28" />
                <stop offset="1" stopColor="#ffffff" stopOpacity="0.12" />
              </linearGradient>
            </defs>
            <rect width="512" height="512" rx="112" fill="url(#g)" />
            <g transform="translate(256 256)" fill="#fff">
              {[0, 60, 120, 180, 240, 300].map((angle) => (
                <ellipse key={angle} cx="0" cy="-92" rx="46" ry="84" opacity="0.92" transform={`rotate(${angle})`} />
              ))}
              <circle r="40" fill="#b02a68" />
              <circle r="22" fill="#fff" />
            </g>
          </svg>
          <div style={{ display: "flex", flexDirection: "column" }}>
            <span style={{ fontSize: 44, fontWeight: 700, lineHeight: 1.1 }}>Formosita</span>
            <span style={{ fontSize: 26, opacity: 0.85 }}>Centro de Estética</span>
          </div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 24 }}>
          <div
            style={{
              display: "flex",
              alignSelf: "flex-start",
              padding: "10px 22px",
              borderRadius: 9999,
              background: "rgba(255,255,255,0.18)",
              fontSize: 24,
              letterSpacing: 4,
              fontWeight: 600,
            }}
          >
            AGENDAMENTO ONLINE
          </div>
          <div style={{ display: "flex", fontSize: 88, fontWeight: 800, lineHeight: 1.04, maxWidth: 980 }}>{BRAND.tagline}</div>
          <div style={{ display: "flex", fontSize: 34, opacity: 0.92, maxWidth: 940, lineHeight: 1.3 }}>
            Escolha o procedimento, o dia e um horário livre. Sem ligação e sem fila.
          </div>
        </div>

        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <div style={{ display: "flex", gap: 14 }}>
            {CHIPS.map((chip) => (
              <div key={chip} style={{ display: "flex", padding: "10px 20px", borderRadius: 9999, border: "2px solid rgba(255,255,255,0.45)", fontSize: 22 }}>
                {chip}
              </div>
            ))}
          </div>
          <div style={{ display: "flex", padding: "16px 30px", borderRadius: 9999, background: "#ffffff", color: "#8f1f55", fontSize: 28, fontWeight: 700 }}>
            Agende em minutos
          </div>
        </div>
      </div>
    ),
    { ...size },
  );
}
