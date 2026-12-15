import { BRAND } from "@/lib/brand";
import { cn } from "@/lib/utils";

/**
 * Carregando com a flor da marca. O desenho e o mesmo do logo (seis petalas); as animacoes ficam em globals.css (`.fm-*`) e usam so
 * CSS (transform e opacity), entao aparecem ja no HTML, antes do JavaScript carregar, e custam pouco no celular.
 * Quem pede menos movimento no aparelho ve a flor parada, respirando devagar.
 */

/** Cada petala guarda o proprio angulo (--a) e a ordem (--i); as animacoes usam os dois. */
function Petals() {
  return (
    <>
      {[0, 1, 2, 3, 4, 5].map((index) => (
        <span key={index} className="fm-petal" style={{ "--i": index, "--a": `${index * 60}deg` } as React.CSSProperties} />
      ))}
    </>
  );
}

/**
 * Versao pequena, para dentro de botoes e linhas ("Salvando..."): as petalas se acendem uma depois da outra, girando. Herda a cor
 * do texto e o tamanho vem da classe (`size-4` por padrao).
 */
export function MiniLoader({ className }: { className?: string }) {
  return (
    <span role="img" aria-label="Carregando" className={cn("fm-flower fm-chase size-4", className)}>
      <Petals />
    </span>
  );
}

/**
 * Versao media, para blocos e telas em carregamento: a flor desabrocha em espiral, o miolo pulsa como um coracao, um anel se espalha e
 * as petalas se fecham de novo. A cor e a do tema (`text-primary`); o tamanho vem da classe. `decorative`: sem texto para leitor de tela
 * (quando quem usa ja tem o proprio aviso). `still`: a flor fica aberta (como no icone do app) e so gira bem devagar, com o miolo
 * respirando e um anel se espalhando: e a da tela de abertura do app instalado (components/boot-splash.tsx).
 */
export function BrandLoader({ className, label = "Carregando", decorative = false, still = false }: { className?: string; label?: string; decorative?: boolean; still?: boolean }) {
  return (
    <span role={decorative ? undefined : "status"} aria-hidden={decorative || undefined} className={cn("fm-flower size-14 text-primary", still ? "fm-open" : "fm-bloom", className)}>
      <span className="fm-halo" />
      <span className="fm-turn">
        <Petals />
        <span className="fm-core" />
        <span className="fm-dot" />
      </span>
      {!decorative && <span className="sr-only">{label}</span>}
    </span>
  );
}

/**
 * Tela cheia de carregamento (abrir o sistema, entrar no portal): a flor grande sobre um brilho, o nome da marca com um reflexo
 * passando e, se demorar, um aviso para conferir a internet. Aparece depois de um instante, para nao piscar quando carrega rapido.
 */
export function BrandSplash({ className }: { className?: string }) {
  return (
    <div role="status" aria-live="polite" className={cn("fm-splash flex flex-1 flex-col items-center justify-center gap-8 p-6 text-center", className)}>
      <span className="relative grid place-items-center">
        <span aria-hidden className="fm-glow absolute size-60 rounded-full" />
        <BrandLoader decorative className="size-28" />
      </span>
      <div className="grid justify-items-center gap-2">
        <p className="fm-shimmer font-heading text-base font-semibold tracking-[0.34em] uppercase">{BRAND.short}</p>
        <p className="fm-slow max-w-xs text-sm text-muted-foreground">Ainda carregando. Confira a sua conexão com a internet.</p>
      </div>
      <span className="sr-only">Carregando</span>
    </div>
  );
}
