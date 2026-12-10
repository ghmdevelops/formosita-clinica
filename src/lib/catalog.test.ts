import assert from "node:assert/strict";
import { test } from "node:test";
import { catalogKey, planCatalogRemoval } from "./catalog.ts";

const products = [
  { id: "luva", name: "Luvas descartáveis", quantity: 100 },
  { id: "cafe", name: "Café (500 g)", quantity: 3 },
  { id: "manual", name: "Produto que eu cadastrei", quantity: 0 },
];
const procedures = [
  { id: "limpeza", name: "Limpeza de pele", materials: { luva: 1 } },
  { id: "labial", name: "Preenchimento labial", materials: { luva: 1 } },
];

test("planCatalogRemoval: saldo segura o produto, a menos que a pessoa escolha remover mesmo assim", () => {
  const base = { productKeys: ["Café (500 g)", "Produto que eu cadastrei"].map(catalogKey), procedureKeys: [], products, procedures, bookedProcedureIds: new Set<string>() };
  const kept = planCatalogRemoval({ ...base, includeStock: false });
  assert.deepEqual(kept.productIds, []);
  assert.deepEqual(kept.kept, [{ name: "Café (500 g)", reason: "tem saldo (3)" }]);
  // "Produto que eu cadastrei" nao e do catalogo: nunca entra na remocao.
  assert.deepEqual(planCatalogRemoval({ ...base, includeStock: true }).productIds, ["cafe"]);
});

test("planCatalogRemoval: procedimento com atendimento marcado fica e segura o material da ficha", () => {
  const plan = planCatalogRemoval({
    productKeys: [catalogKey("Luvas descartáveis")],
    procedureKeys: [catalogKey("Limpeza de pele"), catalogKey("Preenchimento labial")],
    products,
    procedures,
    bookedProcedureIds: new Set(["labial"]),
    includeStock: true,
  });
  assert.deepEqual(plan.procedureIds, ["limpeza"]);
  assert.deepEqual(plan.productIds, []);
  assert.deepEqual(
    plan.kept.map((item) => item.reason),
    ["tem atendimento marcado", "usado em “Preenchimento labial”"],
  );
});
