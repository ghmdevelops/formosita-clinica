// Confere se o Firebase aceitaria publicar o database.rules.json: carrega as regras no emulador REAL do Realtime Database
// (mesmo compilador de regras do console) e mostra o resultado. Uso, com o emulador de pe (ver tests/rules-emulator.ts):
//   node scripts/check-rules-emulator.mjs [arquivo-de-regras]
// Erro de regra aparece como "linha:coluna: mensagem", igual ao console do Firebase.
import { readFileSync } from "node:fs";

const file = process.argv[2] ?? "database.rules.json";
const host = process.env.RTDB_EMULATOR ?? "http://127.0.0.1:9000";

try {
  const response = await fetch(`${host}/.settings/rules.json?ns=check`, {
    method: "PUT",
    headers: { Authorization: "Bearer owner", "Content-Type": "application/json" },
    body: readFileSync(file, "utf8"),
  });
  console.log(`HTTP ${response.status} ${file}`);
  console.log((await response.text()).slice(0, 2000));
  process.exitCode = response.ok ? 0 : 1;
} catch (error) {
  console.error(`Nao consegui falar com o emulador em ${host}: ${error.message}`);
  process.exitCode = 2;
}
