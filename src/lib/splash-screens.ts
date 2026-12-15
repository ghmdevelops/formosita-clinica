/**
 * Telas de abertura do app instalado no iPhone e no iPad (apple-touch-startup-image). O iOS so mostra uma imagem de abertura se houver
 * uma exatamente do tamanho da tela do aparelho; sem ela aparece uma tela branca. A lista abaixo e a mesma para quem gera as imagens
 * (scripts/generate-splash.mjs, `npm run icons`) e para quem as anuncia (app/layout.tsx). Tamanhos em pixels CSS (retrato) e a densidade.
 */
export interface SplashScreen {
  /** Largura e altura da tela em pixels CSS, em retrato. */
  width: number;
  height: number;
  /** Pixels fisicos por pixel CSS. */
  ratio: 2 | 3;
  /** Aparelhos que usam este tamanho (so para quem le a lista). */
  devices: string;
}

export const SPLASH_SCREENS: SplashScreen[] = [
  { width: 320, height: 568, ratio: 2, devices: "iPhone SE (1a), 5s" },
  { width: 375, height: 667, ratio: 2, devices: "iPhone 6, 7, 8, SE (2a e 3a)" },
  { width: 414, height: 736, ratio: 3, devices: "iPhone 6 Plus, 7 Plus, 8 Plus" },
  { width: 375, height: 812, ratio: 3, devices: "iPhone X, XS, 11 Pro" },
  { width: 414, height: 896, ratio: 2, devices: "iPhone XR, 11" },
  { width: 414, height: 896, ratio: 3, devices: "iPhone XS Max, 11 Pro Max" },
  { width: 360, height: 780, ratio: 3, devices: "iPhone 12 mini, 13 mini" },
  { width: 390, height: 844, ratio: 3, devices: "iPhone 12, 13, 14" },
  { width: 428, height: 926, ratio: 3, devices: "iPhone 12 Pro Max, 13 Pro Max, 14 Plus" },
  { width: 393, height: 852, ratio: 3, devices: "iPhone 14 Pro, 15, 15 Pro, 16" },
  { width: 430, height: 932, ratio: 3, devices: "iPhone 14 Pro Max, 15 Plus, 15 Pro Max, 16 Plus" },
  { width: 402, height: 874, ratio: 3, devices: "iPhone 16 Pro" },
  { width: 440, height: 956, ratio: 3, devices: "iPhone 16 Pro Max" },
  { width: 768, height: 1024, ratio: 2, devices: "iPad 9,7 pol, mini" },
  { width: 834, height: 1194, ratio: 2, devices: "iPad Pro 11 pol, Air 11 pol" },
  { width: 1024, height: 1366, ratio: 2, devices: "iPad Pro 12,9 pol" },
];

export type SplashTheme = "light" | "dark";

/** Cores da abertura: as mesmas do fundo do app (claro e escuro) e do `background_color` do manifesto. */
export const SPLASH_COLORS: Record<SplashTheme, { background: string; text: string }> = {
  light: { background: "#f9f6ec", text: "#5d6d62" },
  dark: { background: "#101a16", text: "#a9b9ae" },
};

/** Nome do arquivo em /public/splash. */
export const splashFile = (screen: SplashScreen, theme: SplashTheme): string => `apple-splash-${screen.width * screen.ratio}x${screen.height * screen.ratio}-${theme}.png`;

/** `media` do <link rel="apple-touch-startup-image">: so o aparelho (e o tema) certo escolhe a imagem. */
export const splashMedia = (screen: SplashScreen, theme: SplashTheme): string =>
  `(device-width: ${screen.width}px) and (device-height: ${screen.height}px) and (-webkit-device-pixel-ratio: ${screen.ratio}) and (orientation: portrait) and (prefers-color-scheme: ${theme})`;

/** Tamanho do icone na abertura, em relacao ao menor lado da tela (a tela de abertura do HTML usa a mesma proporcao). */
export const SPLASH_TILE = 0.24;
