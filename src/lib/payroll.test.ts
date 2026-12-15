import assert from "node:assert/strict";
import { test } from "node:test";
import { discountsOf, findSalaryBill, payrollRows, payrollTotals, salaryChange, suggestStartMonth } from "./payroll.ts";
import type { BillOccurrence } from "./bills.ts";
import type { Bill, Member, SalaryDiscount, WithId } from "./types.ts";

const member = (id: string, over: Partial<Member> = {}): WithId<Member> => ({ id, name: id, email: `${id}@x.com`, role: "profissional", active: true, commissionPct: 0, joinedAt: 1, ...over });
const salary = (memberId: string, amount: number, month = "2026-12"): BillOccurrence =>
  ({ bill: { id: `s-${memberId}`, name: "Salário", category: "salario", amount, memberId, startDate: "2026-01-05", active: true }, month, dueDate: `${month}-05`, amount, status: "pendente", daysLate: 0 }) as BillOccurrence;
const discount = (id: string, memberId: string, amount: number, over: Partial<SalaryDiscount> = {}): WithId<SalaryDiscount> => ({
  id, memberId, memberName: memberId, month: "2026-12", amount, kind: "produto", reason: "Toxina usada sem autorização", status: "ativo", createdBy: "owner", createdByName: "Dona", createdAt: 1, ...over });

test("folha: salario + comissao - descontos, sem ficar negativa", () => {
  const rows = payrollRows({
    members: [member("bia"), member("ana"), member("saiu", { active: false })],
    occurrences: [salary("ana", 300_000), salary("bia", 200_000)],
    appointments: [
      { professionalId: "ana", status: "concluido", commission: 40_000 },
      { professionalId: "ana", status: "concluido", commission: 10_000 },
      { professionalId: "ana", status: "cancelado", commission: 99_999 },
      { professionalId: "bia", status: "concluido", commission: 5_000 },
    ],
    discounts: [discount("d1", "ana", 25_000), discount("d2", "ana", 5_000, { ackAt: 5 }), discount("d3", "ana", 9_999, { status: "cancelado" }), discount("d4", "ana", 1_000, { month: "2026-11" }), discount("d5", "bia", 900_000)],
    month: "2026-12",
  });
  assert.deepEqual(rows.map((row) => row.member.id), ["ana", "bia"], "ordem alfabetica; quem saiu e nao tem nada some");
  const ana = rows[0];
  assert.deepEqual([ana.base, ana.commission, ana.discountTotal, ana.unacknowledged, ana.net], [300_000, 50_000, 30_000, 1, 320_000]);
  assert.deepEqual(ana.discounts.map((item) => item.id), ["d1", "d2"], "so os ativos do mes");
  assert.equal(rows[1].net, 0, "desconto maior que o ganho nao deixa negativo");
  assert.deepEqual(payrollTotals(rows), { base: 500_000, commission: 55_000, discounts: 930_000, net: 320_000 });
});

test("pessoa inativa com desconto no mes continua na folha", () => {
  const rows = payrollRows({ members: [member("saiu", { active: false })], occurrences: [], appointments: [], discounts: [discount("d1", "saiu", 1_000)], month: "2026-12" });
  assert.equal(rows.length, 1);
});

test("descontos de uma pessoa, do mais novo para o mais antigo", () => {
  const list = [discount("a", "ana", 1, { createdAt: 1 }), discount("b", "bia", 1), discount("c", "ana", 1, { createdAt: 9 })];
  assert.deepEqual(discountsOf(list, "ana").map((item) => item.id), ["c", "a"]);
});

const bill = (id: string, over: Partial<Bill> = {}): WithId<Bill> => ({ id, name: "Salário · Juju", category: "salario", amount: 250_000, startDate: "2026-12-01", recurrence: "monthly", dueDay: 5, memberId: "juju", memberName: "Juju", active: true, createdAt: 10, ...over });

test("acha a conta de salario ativa da pessoa", () => {
  const list = [bill("a", { createdAt: 1 }), bill("b", { createdAt: 5 }), bill("c", { memberId: "bia" }), bill("d", { category: "aluguel" }), bill("e", { active: false, createdAt: 99 })];
  assert.equal(findSalaryBill(list, "juju")?.id, "b", "a mais recente das ativas");
  assert.equal(findSalaryBill(list, "ninguem"), undefined);
});

test("salario novo comeca no mes que vem se o dia do pagamento deste mes ja passou", () => {
  assert.equal(suggestStartMonth("2026-12-14", 5), "2027-01");
  assert.equal(suggestStartMonth("2026-12-14", 20), "2026-12");
  assert.equal(suggestStartMonth("2026-12-14", 14), "2026-12", "hoje ainda e o dia");
  assert.equal(suggestStartMonth("2026-03-31", 5), "2026-04");
});

test("salario: cria, reajusta, ajusta os dados, encerra e reativa", () => {
  const juju = { id: "juju", name: "Juju" };
  const base = { today: "2026-12-14", by: "owner", now: 1234 };
  const created = salaryChange({ ...base, member: juju, input: { amount: 250_000, dueDay: 5, payMethod: "pix", payInfo: "  Pix 123  ", notes: "" } });
  assert.deepEqual([created.kind, created.id], ["criado", null]);
  assert.deepEqual(created.data, { name: "Salário · Juju", category: "salario", amount: 250_000, startDate: "2027-01-01", recurrence: "monthly", dueDay: 5, memberId: "juju", memberName: "Juju", payMethod: "pix", payInfo: "Pix 123", active: true, createdBy: "owner", createdAt: 1234 });
  assert.equal(salaryChange({ ...base, member: juju, input: { amount: 250_000, dueDay: 20, fromMonth: "2026-12" } }).data.startDate, "2026-12-01", "escolhendo o mes");
  assert.equal(salaryChange({ ...base, member: juju, input: { amount: 0, dueDay: 5 } }).kind, "igual", "sem salario e sem conta: nada");

  const existing = bill("b1", { payMethod: "pix", payInfo: "Pix 123" });
  assert.deepEqual(salaryChange({ ...base, member: juju, existing, input: { amount: 250_000, dueDay: 5, payMethod: "pix", payInfo: "Pix 123" } }), { id: "b1", data: {}, kind: "igual" }, "nada mudou");
  assert.deepEqual(salaryChange({ ...base, member: juju, existing, input: { amount: 280_000, dueDay: 10, payMethod: "dinheiro", payInfo: "", notes: "combinado em dez" } }), {
    id: "b1",
    kind: "alterado",
    data: { amount: 280_000, dueDay: 10, payMethod: "dinheiro", payInfo: null, notes: "combinado em dez" },
  });
  assert.deepEqual(salaryChange({ ...base, member: { id: "juju", name: "Juliana" }, existing, input: { amount: 250_000, dueDay: 5, payMethod: "pix", payInfo: "Pix 123" } }).data, { memberName: "Juliana", name: "Salário · Juliana" }, "nome mudou");
  assert.deepEqual(salaryChange({ ...base, member: juju, existing, input: { amount: 0, dueDay: 5 } }), { id: "b1", data: { active: false }, kind: "encerrado" });
  assert.equal(salaryChange({ ...base, member: juju, existing: bill("b2", { active: false }), input: { amount: 0, dueDay: 5 } }).kind, "igual", "ja estava encerrada");
  assert.deepEqual(salaryChange({ ...base, member: juju, existing: bill("b3", { active: false }), input: { amount: 250_000, dueDay: 5 } }).data, { active: true }, "reativa");
});
