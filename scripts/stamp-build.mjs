// Carimba a versao da publicacao. Roda sozinho antes de `npm run build` (script "prebuild" do package.json).
//  - public/version.json: a versao que esta no ar. As telas abertas consultam e se atualizam sozinhas quando ela muda
//    (src/components/pwa-register.tsx). O next.config.ts le o mesmo arquivo para gravar a versao dentro do proprio site.
//  - public/sw.js: a linha `const BUILD = "...";` recebe a mesma versao. Com o arquivo diferente a cada publicacao, o navegador instala
//    o service worker novo sozinho, e ele avisa (ou recarrega) as telas abertas.
import { readFile, writeFile } from "node:fs/promises";

const source = (process.env.VERCEL_GIT_COMMIT_SHA || process.env.VERCEL_DEPLOYMENT_ID || "local").replace(/[^\w-]/g, "").slice(0, 8);
const build = `${new Date().toISOString().slice(0, 19).replace(/[-:T]/g, "")}-${source}`;

await writeFile("public/version.json", `${JSON.stringify({ build })}\n`);

const sw = await readFile("public/sw.js", "utf8");
if (!/const BUILD = "[^"]*";/.test(sw)) throw new Error('public/sw.js: nao achei a linha `const BUILD = "...";` para carimbar.');
await writeFile("public/sw.js", sw.replace(/const BUILD = "[^"]*";/, `const BUILD = "${build}";`));

console.log(`Versao desta publicacao: ${build}`);
