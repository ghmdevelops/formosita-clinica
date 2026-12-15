import { BrandLoader } from "@/components/brand-loader";
import { BRAND } from "@/lib/brand";

/**
 * Tela de abertura do app instalado. Vem no proprio HTML (aparece no primeiro quadro, antes do JavaScript) e so existe quando o sistema
 * abre como aplicativo, sem a barra do navegador (ver `#fm-boot` em globals.css): no navegador comum fica escondida. Continua a abertura
 * do celular (mesmo fundo, mesmo icone, no mesmo lugar: no iPhone e no iPad, a imagem de public/splash) e acrescenta o brilho e o
 * movimento da flor. Quem a faz sumir e o `BootSplashGate`, quando o login e os dados da clinica terminam de carregar.
 */
export function BootSplash() {
  return (
    <div id="fm-boot" aria-hidden="true">
      <div className="fm-boot-stage">
        <span className="fm-glow fm-boot-glow" />
        <span className="fm-boot-tile">
          <BrandLoader decorative still className="size-full text-[#fdfaf1] [--fm-core:#265c40]" />
        </span>
        <p className="fm-shimmer fm-boot-name font-heading text-sm font-semibold tracking-[0.34em] whitespace-nowrap uppercase">{BRAND.short}</p>
      </div>
      <p className="fm-slow fm-boot-slow text-sm text-muted-foreground">Ainda carregando. Confira a sua conexão com a internet.</p>
    </div>
  );
}
