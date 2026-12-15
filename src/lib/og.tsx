/**
 * Cartao de compartilhamento (1200x630) usado quando o link do site ou de um procedimento e enviado no WhatsApp, Instagram,
 * Facebook, LinkedIn, Telegram... So JSX: quem renderiza e o `ImageResponse` de cada rota. Regra do renderizador: toda <div>
 * com mais de um filho precisa de `display: flex`, entao todas tem.
 */
import { BRAND, CLINIC } from "./brand";

const CREAM = "#fdfaf1";
const PINE = "#1f4d38";

/** Flor de seis petalas da marca (a mesma do icone do app). */
export function OgFlower({ size, petal = CREAM, core = "#265c40" }: { size: number; petal?: string; core?: string }) {
  return (
    <svg width={size} height={size} viewBox="-256 -256 512 512">
      <g fill={petal}>
        {[0, 60, 120, 180, 240, 300].map((angle) => (
          <ellipse key={angle} cx="0" cy="-92" rx="46" ry="84" opacity="0.92" transform={`rotate(${angle})`} />
        ))}
      </g>
      <circle r="40" fill={core} />
      <circle r="22" fill={petal} />
    </svg>
  );
}

export function OgCard({
  eyebrow,
  title,
  subtitle,
  tags,
  cta,
  titleSize = 88,
}: {
  eyebrow: string;
  title: string;
  subtitle?: string;
  tags: string[];
  cta: string;
  titleSize?: number;
}) {
  return (
    <div style={{ width: "100%", height: "100%", display: "flex", position: "relative", color: CREAM, background: "linear-gradient(135deg, #34785a 0%, #1f4d38 55%, #12301f 100%)" }}>
      <div style={{ position: "absolute", top: -190, right: -150, width: 580, height: 580, borderRadius: 9999, background: "rgba(255,255,255,0.08)", display: "flex" }} />
      <div style={{ position: "absolute", bottom: -250, left: -170, width: 620, height: 620, borderRadius: 9999, background: "rgba(190,230,195,0.13)", display: "flex" }} />
      <div style={{ position: "absolute", right: -150, bottom: -150, display: "flex", opacity: 0.1 }}>
        <OgFlower size={620} />
      </div>

      <div style={{ position: "relative", display: "flex", flexDirection: "column", justifyContent: "space-between", width: "100%", height: "100%", padding: "60px 72px" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 18 }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "center", width: 76, height: 76, borderRadius: 20, background: "rgba(255,255,255,0.16)" }}>
            <OgFlower size={52} />
          </div>
          <div style={{ display: "flex", flexDirection: "column" }}>
            <div style={{ display: "flex", fontSize: 40, fontWeight: 700, lineHeight: 1.1 }}>{BRAND.short}</div>
            <div style={{ display: "flex", fontSize: 22, opacity: 0.8 }}>{`Centro de Estética · ${CLINIC.city}`}</div>
          </div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 22 }}>
          <div style={{ display: "flex", alignSelf: "flex-start", padding: "8px 20px", borderRadius: 9999, background: "rgba(255,255,255,0.16)", fontSize: 22, letterSpacing: 4, fontWeight: 600 }}>{eyebrow}</div>
          <div style={{ display: "flex", fontSize: titleSize, fontWeight: 800, lineHeight: 1.04, maxWidth: 940 }}>{title}</div>
          {subtitle ? <div style={{ display: "flex", fontSize: 32, opacity: 0.9, maxWidth: 880, lineHeight: 1.3 }}>{subtitle}</div> : null}
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 22 }}>
          <div style={{ display: "flex", padding: "16px 32px", borderRadius: 9999, background: CREAM, color: PINE, fontSize: 30, fontWeight: 800 }}>{cta}</div>
          <div style={{ display: "flex", gap: 12 }}>
            {tags.map((tag) => (
              <div key={tag} style={{ display: "flex", padding: "9px 18px", borderRadius: 9999, border: "2px solid rgba(255,255,255,0.4)", fontSize: 21 }}>
                {tag}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
