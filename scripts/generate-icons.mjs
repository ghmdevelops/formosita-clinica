// Gera os icones PNG do PWA a partir de um SVG. Uso: node scripts/generate-icons.mjs
import { mkdir, writeFile } from "node:fs/promises";
import sharp from "sharp";

const flower = (scale) => `
  <g transform="translate(256 256) scale(${scale})" fill="#fdfaf1">
    ${[0, 60, 120, 180, 240, 300].map((angle) => `<ellipse cx="0" cy="-92" rx="46" ry="84" opacity="0.92" transform="rotate(${angle})"/>`).join("")}
    <circle r="40" fill="#265c40"/>
    <circle r="22" fill="#fdfaf1"/>
  </g>`;

const svg = ({ radius, scale }) => `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <defs>
    <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#34785a"/>
      <stop offset="1" stop-color="#1c4733"/>
    </linearGradient>
  </defs>
  <rect width="512" height="512" rx="${radius}" fill="url(#g)"/>
  ${flower(scale)}
</svg>`;

await mkdir("public/icons", { recursive: true });
const rounded = Buffer.from(svg({ radius: 112, scale: 1 }));
// Icone "maskable": sem cantos e com o desenho dentro da zona segura (80% central).
const maskable = Buffer.from(svg({ radius: 0, scale: 0.72 }));

await sharp(rounded).resize(192).png().toFile("public/icons/icon-192.png");
await sharp(rounded).resize(512).png().toFile("public/icons/icon-512.png");
await sharp(maskable).resize(512).png().toFile("public/icons/icon-maskable-512.png");
await sharp(maskable).resize(180).png().toFile("public/icons/apple-touch-icon.png");

// Convencao de arquivos do Next: /icon.png, /apple-icon.png e /favicon.ico saem automaticamente nas <link> do <head>.
await sharp(rounded).resize(512).png().toFile("src/app/icon.png");
await sharp(maskable).resize(180).png().toFile("src/app/apple-icon.png");

// favicon.ico com PNGs de 16, 32 e 48 px (o formato ICO aceita PNG embutido).
const sizes = [16, 32, 48];
const pngs = await Promise.all(sizes.map((size) => sharp(rounded).resize(size).png().toBuffer()));
const header = Buffer.alloc(6);
header.writeUInt16LE(1, 2); // tipo: icone
header.writeUInt16LE(sizes.length, 4);
let offset = 6 + sizes.length * 16;
const entries = sizes.map((size, index) => {
  const entry = Buffer.alloc(16);
  entry.writeUInt8(size, 0);
  entry.writeUInt8(size, 1);
  entry.writeUInt16LE(1, 4); // planos
  entry.writeUInt16LE(32, 6); // bits por pixel
  entry.writeUInt32LE(pngs[index].length, 8);
  entry.writeUInt32LE(offset, 12);
  offset += pngs[index].length;
  return entry;
});
await writeFile("src/app/favicon.ico", Buffer.concat([header, ...entries, ...pngs]));
console.log("Icones gerados em public/icons e src/app (favicon.ico, icon.png, apple-icon.png)");
