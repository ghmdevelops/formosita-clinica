// Gera as telas de abertura do iPhone/iPad (apple-touch-startup-image) em public/splash. Uso: node scripts/generate-splash.mjs
// (tambem roda junto com `npm run icons`). A lista de aparelhos e as cores ficam em src/lib/splash-screens.ts.
// Fundo liso e sem brilho de proposito: o PNG fica minusculo e sem faixas; o brilho e a animacao entram na tela de abertura do HTML
// (components/boot-splash.tsx), que aparece logo depois, no mesmo lugar.
import { mkdir, rm } from "node:fs/promises";
import sharp from "sharp";
import { SPLASH_COLORS, SPLASH_SCREENS, SPLASH_TILE, splashFile } from "../src/lib/splash-screens.ts";

const NAME = "FORMOSITA";

/** O icone do app (quadrado verde com a flor de seis petalas), no mesmo desenho de scripts/generate-icons.mjs. */
const tile = (x, y, size) => `
  <g transform="translate(${x} ${y}) scale(${size / 512})">
    <rect width="512" height="512" rx="120" fill="url(#g)"/>
    <g transform="translate(256 256)" fill="#fdfaf1">
      ${[0, 60, 120, 180, 240, 300].map((angle) => `<ellipse cx="0" cy="-92" rx="46" ry="84" opacity="0.92" transform="rotate(${angle})"/>`).join("")}
      <circle r="40" fill="#265c40"/>
      <circle r="22" fill="#fdfaf1"/>
    </g>
  </g>`;

function svg({ width, height }, theme) {
  const colors = SPLASH_COLORS[theme];
  const size = Math.round(Math.min(width, height) * SPLASH_TILE);
  const x = Math.round((width - size) / 2);
  const y = Math.round((height - size) / 2);
  const fontSize = Math.round(size * 0.13);
  return `
<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
  <defs>
    <linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#34785a"/><stop offset="1" stop-color="#1c4733"/></linearGradient>
  </defs>
  <rect width="100%" height="100%" fill="${colors.background}"/>
  ${tile(x, y, size)}
  <text x="${width / 2}" y="${y + size + size * 0.34}" text-anchor="middle" font-family="Segoe UI, Helvetica Neue, Arial, sans-serif" font-weight="600" font-size="${fontSize}" letter-spacing="${fontSize * 0.34}" fill="${colors.text}">${NAME}</text>
</svg>`;
}

await rm("public/splash", { recursive: true, force: true });
await mkdir("public/splash", { recursive: true });
let count = 0;
for (const screen of SPLASH_SCREENS) {
  const pixels = { width: screen.width * screen.ratio, height: screen.height * screen.ratio };
  for (const theme of ["light", "dark"]) {
    // Poucas cores e fundo liso: o PNG paletizado fica pequeno (a abertura nao pode pesar).
    await sharp(Buffer.from(svg(pixels, theme))).png({ palette: true, quality: 90, compressionLevel: 9 }).toFile(`public/splash/${splashFile(screen, theme)}`);
    count += 1;
  }
}
console.log(`${count} telas de abertura geradas em public/splash`);
