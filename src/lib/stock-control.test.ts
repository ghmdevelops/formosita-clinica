import assert from "node:assert/strict";
import { test } from "node:test";
import { chargeableValue, countLines, employeeUsage, excessQuantity, initialUsage, isManualWithdrawal, isOverStandard, movementValue, overStandardItems, parseQuantity, reviewQueue, usageDiffers, usageProblem, usageReport, usedFromDraft } from "./stock-control.ts";
import type { Appointment, Procedure, Product, StockMovement, WithId } from "./types.ts";

const product = (id: string, over: Partial<Product> = {}): WithId<Product> => ({ id, name: id, unit: "ml", quantity: 10, minQuantity: 1, cost: 1000, ...over });
const procedure = (id: string, materials: Record<string, number>): WithId<Procedure> => ({ id, name: id, category: "x", durationMin: 30, price: 10000, active: true, materials });
const move = (id: string, over: Partial<StockMovement> = {}): WithId<StockMovement> => ({ id, productId: "toxina", productName: "Toxina", type: "saida", quantity: 1, reason: "x", userId: "ana", userName: "Ana", createdAt: 1, ...over });
const costs = new Map([["toxina", 1000], ["luva", 50]]);

test("reconhece uso acima do padrao e retirada manual", () => {
  assert.equal(isOverStandard({ type: "saida", quantity: 1.5, expected: 1 }), true);
  assert.equal(isOverStandard({ type: "saida", quantity: 1, expected: 1 }), false);
  assert.equal(isOverStandard({ type: "saida", quantity: 1.0002, expected: 1 }), false, "tolerancia de ponto flutuante");
  assert.equal(isOverStandard({ type: "saida", quantity: 5 }), false, "sem padrao nao ha como comparar");
  assert.equal(isOverStandard({ type: "entrada", quantity: 5, expected: 1 }), false);
  assert.equal(excessQuantity({ type: "saida", quantity: 2.5, expected: 2 }), 0.5);
  assert.equal(isManualWithdrawal({ type: "saida" }), true);
  assert.equal(isManualWithdrawal({ type: "saida", appointmentId: "a1" }), false);
  assert.equal(isManualWithdrawal({ type: "entrada" }), false);
  assert.equal(movementValue({ productId: "toxina", quantity: 0.5, type: "saida" }, costs), 500);
});

test("previsto x usado por produto no periodo", () => {
  const rows = usageReport({
    products: [product("toxina"), product("luva", { unit: "un" }), product("gaze")],
    procedures: [procedure("botox", { toxina: 2, luva: 1 }), procedure("limpeza", { luva: 2 })],
    appointments: [
      { procedureId: "botox", status: "concluido" },
      { procedureId: "botox", status: "concluido" },
      { procedureId: "botox", status: "cancelado" },
      { procedureId: "limpeza", status: "concluido" },
    ] as Pick<Appointment, "procedureId" | "status">[],
    movements: [
      { productId: "toxina", type: "saida", quantity: 4, appointmentId: "a1" },
      { productId: "toxina", type: "saida", quantity: 1.5 },
      { productId: "toxina", type: "ajuste", quantity: 3, delta: -2.5 },
      { productId: "luva", type: "saida", quantity: 4, appointmentId: "a1" },
    ],
  });
  assert.deepEqual(rows.map((row) => [row.productId, row.expected, row.used, row.manual, row.counted, row.over]), [
    ["toxina", 4, 4, 1.5, -2.5, 0],
    ["luva", 4, 4, 0, 0, 0],
  ]);
  assert.equal(usageReport({ products: [product("toxina")], procedures: [procedure("botox", { toxina: 2 })], appointments: [{ procedureId: "botox", status: "concluido" }], movements: [{ productId: "toxina", type: "saida", quantity: 3, appointmentId: "a" }] })[0].over, 1, "usou 1 ml a mais");
});

test("resumo por funcionario, fila de conferencia e valor cobravel", () => {
  const list: WithId<StockMovement>[] = [
    move("1", { userId: "ana", userName: "Ana", quantity: 2, review: "pendente", createdAt: 5 }),
    move("2", { userId: "ana", userName: "Ana", quantity: 1, review: "sem_autorizacao", createdAt: 3 }),
    move("3", { userId: "bia", userName: "Bia", quantity: 3, expected: 2, appointmentId: "a1", review: "pendente", createdAt: 4 }),
    move("4", { userId: "bia", userName: "Bia", quantity: 2, expected: 2, appointmentId: "a2", createdAt: 1 }),
    move("5", { userId: "ana", userName: "Ana", type: "entrada", quantity: 9, createdAt: 2 }),
  ];
  const usage = employeeUsage(list, costs);
  assert.deepEqual(usage.map((row) => [row.userId, row.withdrawals, row.withdrawalValue, row.overCount, row.overValue, row.pending, row.unauthorizedValue]), [
    ["ana", 2, 3000, 0, 0, 1, 1000],
    ["bia", 0, 0, 1, 1000, 1, 0],
  ]);
  assert.deepEqual(reviewQueue(list).map((m) => m.id), ["3", "1"], "mais antigas primeiro");
  assert.equal(chargeableValue(list[0], costs), 2000, "retirada manual: tudo");
  assert.equal(chargeableValue(list[2], costs), 1000, "acima do padrao: so o que passou");
  assert.equal(chargeableValue(list[3], costs), 0, "dentro do padrao: nada");
});

test("contagem cega compara com o saldo do sistema", () => {
  const lines = countLines([product("toxina", { quantity: 10, cost: 1000 }), product("luva", { quantity: 50, cost: 50, unit: "un" }), product("gaze")], { toxina: 8.5, luva: 50 });
  assert.deepEqual(lines.map((line) => [line.productId, line.system, line.counted, line.difference, line.value]), [
    ["toxina", 10, 8.5, -1.5, -1500],
    ["luva", 50, 50, 0, 0],
  ]);
});

test("ao concluir: comeca no padrao, soma extras e pede explicacao do que passou", () => {
  assert.equal(parseQuantity("0,5"), 0.5);
  assert.equal(parseQuantity(" 2 "), 2);
  assert.ok(Number.isNaN(parseQuantity("")));
  assert.ok(Number.isNaN(parseQuantity("abc")));

  const standard = { toxina: 2, luva: 1 };
  const draft = initialUsage(standard);
  assert.deepEqual(draft.quantities, { toxina: "2", luva: "1" });
  assert.deepEqual(usedFromDraft(draft), { toxina: 2, luva: 1 }, "sem mexer, vale o padrao");
  assert.equal(usageProblem(draft, standard, false, (id) => id), null);

  const more = { ...draft, quantities: { toxina: "2,5", luva: "1" }, extras: [{ productId: "gaze", quantity: "3" }] };
  assert.deepEqual(usedFromDraft(more), { toxina: 2.5, luva: 1, gaze: 3 });
  assert.deepEqual(overStandardItems(standard, usedFromDraft(more)), [
    { productId: "toxina", expected: 2, quantity: 2.5, excess: 0.5 },
    { productId: "gaze", expected: 0, quantity: 3, excess: 3 },
  ]);
  assert.equal(usageProblem(more, standard, false, (id) => id.toUpperCase()), "Explique o uso de TOXINA acima do padrão.");
  assert.equal(usageProblem({ ...more, justifications: { toxina: "ok" } }, standard, false, (id) => id.toUpperCase()), "Explique o uso de TOXINA acima do padrão.", "explicacao curta demais");
  assert.equal(usageProblem({ ...more, justifications: { toxina: "area maior" } }, standard, false, (id) => id.toUpperCase()), "Explique o uso de GAZE acima do padrão.", "falta explicar o extra");
  assert.equal(usageProblem({ ...more, justifications: { toxina: "area maior que a media", gaze: "limpeza do local" } }, standard, false, (id) => id), null, "explicado");
  assert.equal(usageProblem(more, standard, true, (id) => id), null, "a gestao nao precisa explicar");

  const less = { ...draft, quantities: { toxina: "1,5", luva: "" } };
  assert.deepEqual(usedFromDraft(less), { toxina: 1.5 }, "usou menos / nao usou");
  assert.equal(usageProblem({ ...draft, quantities: { toxina: "x", luva: "1" } }, standard, true, (id) => id), "Quantidade inválida de toxina.");
});

test("consumo combinado ao agendar: o atendimento comeca nele (com as explicacoes) e o padrao segue como referencia", () => {
  const standard = { toxina: 2, seringa: 1 };
  const planned = { toxina: 3.5, extra: 4 };
  const draft = initialUsage(standard, planned, { toxina: "pele mais espessa", extra: "retoque" });
  assert.deepEqual(draft.quantities, { toxina: "3,5", seringa: "0" }, "produto do padrao que ficou de fora vira 0");
  assert.deepEqual(draft.extras, [{ productId: "extra", quantity: "4" }]);
  assert.deepEqual(draft.justifications, { toxina: "pele mais espessa", extra: "retoque" });
  assert.deepEqual(usedFromDraft(draft), { toxina: 3.5, extra: 4 });
  assert.deepEqual(
    overStandardItems(standard, usedFromDraft(draft)).map((item) => [item.productId, item.excess]),
    [["toxina", 1.5], ["extra", 4]],
    "continua sendo comparado com o padrao do procedimento",
  );
  assert.deepEqual(initialUsage(standard).quantities, { toxina: "2", seringa: "1" }, "sem combinado, o padrao");
});

test("quando o consumo combinado difere do padrao", () => {
  const standard = { toxina: 2, seringa: 1 };
  assert.equal(usageDiffers(standard, { toxina: 2, seringa: 1 }), false);
  assert.equal(usageDiffers(standard, { toxina: 2.0004, seringa: 1 }), false, "diferenca minuscula nao conta");
  assert.equal(usageDiffers(standard, { toxina: 3, seringa: 1 }), true, "a mais");
  assert.equal(usageDiffers(standard, { toxina: 2 }), true, "a menos (deixou de usar a seringa)");
  assert.equal(usageDiffers(standard, { toxina: 2, seringa: 1, extra: 1 }), true, "outro produto");
  assert.equal(usageDiffers({}, {}), false);
});
