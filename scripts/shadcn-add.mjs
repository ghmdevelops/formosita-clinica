// Baixa componentes do registry do shadcn/ui e grava em src/.
// Alternativa ao `npx shadcn add`, cujo `npm install` interno falha nesta maquina (bug do %~dp0 no npm.cmd).
// Uso: node --use-system-ca scripts/shadcn-add.mjs button card dialog
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";

const { style } = JSON.parse(await readFile("components.json", "utf8"));
const base = `https://ui.shadcn.com/r/styles/${style}`;
const targets = { "registry:ui": "components/ui", "registry:hook": "hooks", "registry:lib": "lib" };
const pkg = JSON.parse(await readFile("package.json", "utf8"));
const installed = { ...pkg.dependencies, ...pkg.devDependencies };

const seen = new Set();
const missing = new Set();

// O registry traz marcadores que o CLI oficial resolve: <IconPlaceholder lucide="XIcon" .../> e classes cn-*.
function transform(source) {
  const icons = new Set();
  let out = source
    .replace(/^import \{ IconPlaceholder \} from .*\r?\n/m, "")
    .replace(/<IconPlaceholder\b([\s\S]*?)\/>/g, (_, attrs) => {
      const icon = attrs.match(/\blucide="(\w+)"/)?.[1];
      if (!icon) throw new Error("IconPlaceholder sem icone lucide");
      icons.add(icon);
      const rest = attrs
        .replace(/\b(lucide|tabler|hugeicons|phosphor|remixicon)="[^"]*"/g, "")
        .replace(/\s+/g, " ")
        .trim();
      return rest ? `<${icon} ${rest} />` : `<${icon} />`;
    })
    .replace(/\bcn-font-heading\b/g, "font-heading")
    .replace(/\bcn-[a-z-]+ ?/g, "");
  if (icons.size) {
    const line = `import { ${[...icons].sort().join(", ")} } from "lucide-react"\n`;
    const lastImport = [...out.matchAll(/^import [\s\S]*?from "[^"]+"\r?\n/gm)].pop();
    const at = lastImport ? lastImport.index + lastImport[0].length : 0;
    out = out.slice(0, at) + line + out.slice(at);
  }
  return out;
}

async function add(name) {
  if (seen.has(name)) return;
  seen.add(name);
  const res = await fetch(`${base}/${name}.json`);
  if (!res.ok) throw new Error(`${name}: HTTP ${res.status}`);
  const item = await res.json();
  for (const dep of [...(item.dependencies ?? []), ...(item.devDependencies ?? [])]) {
    const depName = dep.replace(/(?!^)@.*$/, "");
    if (!installed[depName]) missing.add(dep);
  }
  for (const file of item.files ?? []) {
    const dir = targets[file.type];
    if (!dir) throw new Error(`${name}: tipo de arquivo nao suportado (${file.type})`);
    const out = join("src", dir, file.path.split("/").pop());
    const content = transform(file.content)
      .replaceAll(`@/registry/${style}/ui/`, "@/components/ui/")
      .replaceAll(`@/registry/${style}/hooks/`, "@/hooks/")
      .replaceAll(`@/registry/${style}/lib/`, "@/lib/");
    await mkdir(dirname(out), { recursive: true });
    await writeFile(out, content);
    console.log("gravado", out);
  }
  for (const dep of item.registryDependencies ?? []) await add(dep);
}

for (const name of process.argv.slice(2)) await add(name);
if (missing.size) console.log(`\nInstale as dependencias que faltam:\n  npm install ${[...missing].join(" ")}`);
