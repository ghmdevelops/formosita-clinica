/**
 * Cartao de compartilhamento (1200x630) usado quando um link do site e enviado no WhatsApp, Instagram, Facebook, LinkedIn,
 * Telegram... Na esquerda ficam a marca, a frase e o botao; na direita, um "pedaco" do agendamento (horarios livres ou o valor do
 * procedimento) para o link parecer um anuncio. Quem renderiza e o `ImageResponse` de cada rota (opengraph-image.tsx). Regras do
 * renderizador: toda <div> com mais de um filho precisa de `display: flex` (por isso todas tem) e so existem as fontes passadas em
 * `ogFonts()` (Geist em 3 pesos, em src/assets/fonts; licenca OFL no mesmo lugar).
 */
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { cacheLife } from "next/cache";
import { BRAND, CLINIC } from "./brand";

export const OG_SIZE = { width: 1200, height: 630 };

const CREAM = "#fdfaf1";
const PINE = "#1f4d38";
const GREEN = "#265c40";
const SAND = "#f0eddf";

type OgFont = { name: string; data: ArrayBuffer; weight: 400 | 600 | 700; style: "normal" };

const toFont = (bytes: Buffer, weight: OgFont["weight"]): OgFont => ({ name: "Geist", data: bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer, weight, style: "normal" });

/**
 * Fontes do cartao. Sem elas o renderizador so tem o peso normal, e os titulos ficam finos. O "use cache" e o que deixa as imagens do
 * site e do agendamento serem geradas UMA vez, na hora de compilar (ler arquivo sem ele as tornaria dinamicas: uma imagem de 2 a 4
 * segundos a cada vez que o WhatsApp pedisse). Os tres caminhos estao escritos por extenso de proposito: assim o compilador sabe
 * exatamente quais arquivos levar para o servidor.
 */
export async function ogFonts(): Promise<OgFont[]> {
  "use cache";
  cacheLife("max");
  const [regular, semiBold, bold] = await Promise.all([
    readFile(join(process.cwd(), "src/assets/fonts/Geist-Regular.ttf")),
    readFile(join(process.cwd(), "src/assets/fonts/Geist-SemiBold.ttf")),
    readFile(join(process.cwd(), "src/assets/fonts/Geist-Bold.ttf")),
  ]);
  return [toFont(regular, 400), toFont(semiBold, 600), toFont(bold, 700)];
}

/** Flor de seis petalas da marca (a mesma do icone do app). */
export function OgFlower({ size, petal = CREAM, core = GREEN }: { size: number; petal?: string; core?: string }) {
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

const Check = ({ color }: { color: string }) => (
  <svg width="26" height="26" viewBox="0 0 24 24">
    <path d="M5 12.5l4.5 4.5L19 7.5" stroke={color} strokeWidth="3" fill="none" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

const Arrow = ({ color }: { color: string }) => (
  <svg width="30" height="30" viewBox="0 0 24 24">
    <path d="M5 12h14M13 6l6 6-6 6" stroke={color} strokeWidth="2.6" fill="none" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

/** Moldura branca "de celular" que segura o painel da direita (inclinada, com uma folha translucida atras). */
function Sheet({ children }: { children: React.ReactNode }) {
  return (
    <div style={{ position: "relative", display: "flex", alignItems: "center", justifyContent: "center", width: 500, height: 630 }}>
      <div style={{ position: "absolute", display: "flex", width: 372, height: 430, borderRadius: 40, background: "rgba(255,255,255,0.16)", transform: "rotate(-7deg)" }} />
      <div
        style={{
          position: "relative",
          display: "flex",
          flexDirection: "column",
          width: 372,
          padding: 28,
          gap: 20,
          borderRadius: 38,
          background: "#fffdf6",
          color: PINE,
          transform: "rotate(3deg)",
          boxShadow: "0 44px 80px -26px rgba(0,0,0,0.55)",
        }}
      >
        {children}
      </div>
    </div>
  );
}

const Pill = ({ children }: { children: React.ReactNode }) => (
  <div style={{ display: "flex", padding: "6px 16px", borderRadius: 9999, background: "#e3eee3", color: GREEN, fontSize: 20, fontWeight: 600 }}>{children}</div>
);

const Button = ({ children }: { children: React.ReactNode }) => (
  <div style={{ display: "flex", alignItems: "center", justifyContent: "center", height: 66, borderRadius: 22, background: GREEN, color: "#ffffff", fontSize: 27, fontWeight: 700 }}>{children}</div>
);

/** Painel "horarios livres": seis horarios, um deles escolhido, e o botao de confirmar. */
export function OgSlotsPanel({ heading = "Horários livres", day = "Hoje", slots = ["09:00", "10:30", "11:45", "14:00", "15:30", "17:00"], selected = 3, button = "Confirmar horário" }: { heading?: string; day?: string; slots?: string[]; selected?: number; button?: string }) {
  const rows = [0, 2, 4].map((start) => slots.slice(start, start + 2).map((time, offset) => ({ time, index: start + offset })));
  return (
    <Sheet>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <div style={{ display: "flex", width: 14, height: 14, borderRadius: 9999, background: "#3aa56f" }} />
          <div style={{ display: "flex", fontSize: 26, fontWeight: 700 }}>{heading}</div>
        </div>
        <Pill>{day}</Pill>
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        {rows.map((row, rowIndex) => (
          <div key={rowIndex} style={{ display: "flex", gap: 12 }}>
            {row.map(({ time, index }) => (
              <div
                key={time}
                style={{
                  display: "flex",
                  flex: 1,
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 8,
                  height: 66,
                  borderRadius: 20,
                  background: index === selected ? GREEN : SAND,
                  color: index === selected ? "#ffffff" : PINE,
                  fontSize: 30,
                  fontWeight: 600,
                }}
              >
                {index === selected ? <Check color="#ffffff" /> : null}
                {time}
              </div>
            ))}
          </div>
        ))}
      </div>
      <Button>{button}</Button>
    </Sheet>
  );
}

/** Painel de um procedimento: categoria, valor, duracao e o botao de agendar. */
export function OgServicePanel({ category, price, duration }: { category: string; price: string; duration: string }) {
  return (
    <Sheet>
      <div style={{ display: "flex", alignSelf: "flex-start" }}>
        <Pill>{category}</Pill>
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
        <div style={{ display: "flex", fontSize: 22, color: "#5d6d62" }}>Valor</div>
        <div style={{ display: "flex", fontSize: price.length > 9 ? 56 : 68, fontWeight: 700, letterSpacing: -2, lineHeight: 1.05 }}>{price}</div>
      </div>
      <div style={{ display: "flex", alignItems: "center", gap: 14, padding: "16px 20px", borderRadius: 20, background: SAND, fontSize: 28, fontWeight: 600 }}>
        <svg width="30" height="30" viewBox="0 0 24 24">
          <circle cx="12" cy="12" r="9" stroke={GREEN} strokeWidth="2.4" fill="none" />
          <path d="M12 7v5l3.5 2" stroke={GREEN} strokeWidth="2.4" fill="none" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
        {duration}
      </div>
      <Button>Agendar online</Button>
    </Sheet>
  );
}

/** Esquerda: marca, frase, texto de apoio e botao. `panel` e o que aparece na direita. */
export function OgCard({ title, subtitle, cta = "Agendar agora", note = "Sem ligação · Sem fila", titleSize = 82, panel }: { title: string; subtitle?: string; cta?: string; note?: string; titleSize?: number; panel: React.ReactNode }) {
  return (
    <div style={{ position: "relative", display: "flex", width: "100%", height: "100%", overflow: "hidden", color: CREAM, fontFamily: "Geist", background: "linear-gradient(135deg, #2f7453 0%, #1f4d38 52%, #11301f 100%)" }}>
      <div style={{ position: "absolute", top: -280, right: -140, display: "flex", width: 800, height: 800, borderRadius: 9999, background: "radial-gradient(circle, rgba(196,236,208,0.30) 0%, rgba(196,236,208,0) 68%)" }} />
      <div style={{ position: "absolute", bottom: -360, left: -220, display: "flex", width: 780, height: 780, borderRadius: 9999, background: "radial-gradient(circle, rgba(255,255,255,0.11) 0%, rgba(255,255,255,0) 68%)" }} />
      <div style={{ position: "absolute", right: -190, bottom: -210, display: "flex", opacity: 0.07 }}>
        <OgFlower size={720} />
      </div>

      <div style={{ position: "relative", display: "flex", flexDirection: "column", justifyContent: "space-between", width: 700, height: "100%", padding: "56px 0 56px 72px" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 18 }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "center", width: 68, height: 68, borderRadius: 18, background: "rgba(255,255,255,0.14)", border: "2px solid rgba(255,255,255,0.22)" }}>
            <OgFlower size={46} />
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 3 }}>
            <div style={{ display: "flex", fontSize: 30, fontWeight: 700, letterSpacing: 8 }}>{BRAND.short.toUpperCase()}</div>
            <div style={{ display: "flex", fontSize: 21, opacity: 0.8 }}>{`Centro de Estética · ${CLINIC.city}`}</div>
          </div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 22 }}>
          <div style={{ display: "flex", maxWidth: 610, fontSize: titleSize, fontWeight: 700, lineHeight: 1.03, letterSpacing: -2 }}>{title}</div>
          {subtitle ? <div style={{ display: "flex", maxWidth: 610, fontSize: 30, lineHeight: 1.35, opacity: 0.9 }}>{subtitle}</div> : null}
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 24 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 14, padding: "18px 32px", borderRadius: 9999, background: CREAM, color: PINE, fontSize: 30, fontWeight: 700 }}>
            {cta}
            <Arrow color={PINE} />
          </div>
          <div style={{ display: "flex", fontSize: 24, opacity: 0.85 }}>{note}</div>
        </div>
      </div>

      <div style={{ position: "relative", display: "flex", flex: 1, alignItems: "center", justifyContent: "center" }}>{panel}</div>
    </div>
  );
}
