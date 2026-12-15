import { cn } from "@/lib/utils";

/**
 * Flor da marca grande e translucida para decorar o fundo de paineis, cartoes e faixas (o efeito do painel do login). A cor e a
 * opacidade vem da classe: `text-leaf opacity-[0.11] dark:opacity-[0.1]` (verde da folha, muda com o tema claro/escuro) ou
 * `text-white opacity-[0.07]` (sobre fundo verde fixo). Posicione com `-right-*`/`-bottom-*` e `size-*`; o pai precisa ser `relative overflow-hidden`.
 */
export function FlowerWatermark({ className }: { className?: string }) {
  return (
    <svg viewBox="-256 -256 512 512" aria-hidden className={cn("pointer-events-none absolute fill-current", className)}>
      {[0, 60, 120, 180, 240, 300].map((angle) => (
        <ellipse key={angle} cx="0" cy="-92" rx="46" ry="84" transform={`rotate(${angle})`} />
      ))}
      <circle r="30" />
    </svg>
  );
}

/**
 * Marca do sistema: a flor de seis petalas do icone do app, desenhada nas cores do tema (verde e creme).
 * `glass`: versao clara e translucida, para usar em cima dos paineis verdes (login, pagina inicial).
 */
export function BrandMark({ className, glass = false }: { className?: string; glass?: boolean }) {
  return (
    <svg viewBox="0 0 512 512" aria-hidden className={cn("size-9 shrink-0", className)}>
      <rect width="512" height="512" rx="120" className={glass ? "fill-white/15" : "fill-primary"} />
      <g transform="translate(256 256) scale(0.86)" className={glass ? "fill-white" : "fill-primary-foreground"}>
        {[0, 60, 120, 180, 240, 300].map((angle) => (
          <ellipse key={angle} cx="0" cy="-92" rx="46" ry="84" opacity="0.92" transform={`rotate(${angle})`} />
        ))}
        <circle r="40" className={glass ? "fill-[oklch(0.36_0.07_160)]" : "fill-primary"} />
        <circle r="22" />
      </g>
    </svg>
  );
}
