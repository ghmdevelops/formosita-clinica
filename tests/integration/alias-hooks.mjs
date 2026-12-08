// Permite rodar os modulos de src/ direto no Node (sem bundler): resolve o alias "@/..."
// e completa a extensao .ts/.tsx dos imports relativos do projeto.
import { existsSync } from "node:fs";
import { registerHooks } from "node:module";
import { resolve as resolvePath } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = resolvePath(import.meta.dirname, "../..");
const projectUrl = pathToFileURL(root).href;

registerHooks({
  resolve(specifier, context, nextResolve) {
    const fromProject = context.parentURL?.startsWith(projectUrl) && !context.parentURL.includes("/node_modules/");
    if (!fromProject || !(specifier.startsWith("@/") || specifier.startsWith("."))) return nextResolve(specifier, context);
    const target = specifier.startsWith("@/")
      ? pathToFileURL(resolvePath(root, "src", specifier.slice(2))).href
      : new URL(specifier, context.parentURL).href;
    const withExtension = ["", ".ts", ".tsx"].map((ext) => target + ext).find((url) => /\.\w+$/.test(url) && existsSync(fileURLToPath(url)));
    return nextResolve(withExtension ?? target, context);
  },
});
