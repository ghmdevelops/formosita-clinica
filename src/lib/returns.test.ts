import assert from "node:assert/strict";
import { test } from "node:test";
import { addDaysIso, daysBetween, planReturnContact, returnEventText, returnNeedsAttention, returnPlan, returnState } from "./returns.ts";
import type { ClientReturn } from "./types.ts";

const ret = (over: Partial<ClientReturn> = {}): ClientReturn => ({
  clientId: "c1", clientName: "Ana", procedureId: "p1", procedureName: "Botox", appointmentId: "a1", originDate: "2026-12-01", dueDate: "2026-12-16", limitDate: "2026-12-31", status: "pendente", createdAt: 1, createdBy: "u", ...over,
});

test("soma dias a uma data sem se perder no fim do mes e do ano", () => {
  assert.equal(addDaysIso("2026-12-01", 15), "2026-12-16");
  assert.equal(addDaysIso("2026-12-20", 30), "2027-01-19");
  assert.equal(addDaysIso("2028-02-27", 3), "2028-03-01", "ano bissexto");
  assert.equal(daysBetween("2026-12-01", "2026-12-16"), 15);
  assert.equal(daysBetween("2026-12-16", "2026-12-01"), -15);
});

test("a regra do procedimento vira data de retorno e prazo limite", () => {
  assert.equal(returnPlan({}, "2026-12-01"), null, "sem regra, sem retorno");
  assert.equal(returnPlan({ returnDays: 0 }, "2026-12-01"), null);
  assert.deepEqual(returnPlan({ returnDays: 15 }, "2026-12-01"), { dueDate: "2026-12-16", limitDate: "2026-12-31" }, "prazo padrao de 30 dias");
  assert.deepEqual(returnPlan({ returnDays: 15, returnLimitDays: 45, returnNote: "  Trazer as fotos  " }, "2026-12-01"), { dueDate: "2026-12-16", limitDate: "2027-01-15", note: "Trazer as fotos" });
  assert.equal(returnPlan({ returnDays: 40 }, "2026-12-01")?.limitDate, "2027-01-10", "o prazo nunca e antes do retorno");
  assert.equal(returnPlan({ returnDays: 15 }, "dezembro"), null, "data invalida");
});

test("situacao do retorno hoje", () => {
  const state = (over: Partial<ClientReturn>, today: string) => returnState(ret(over), today).tone;
  assert.equal(state({}, "2026-12-05"), "chegando");
  assert.equal(state({}, "2026-12-16"), "livre");
  assert.equal(state({}, "2026-12-24"), "ultimos", "faltam 7 dias");
  assert.equal(state({}, "2026-12-31"), "ultimos");
  assert.equal(returnState(ret(), "2026-12-31").label, "Último dia do prazo");
  assert.equal(state({}, "2027-01-02"), "vencido");
  assert.equal(returnState(ret(), "2027-01-02").label, "Prazo vencido há 2 dia(s)");
  assert.equal(returnState(ret({ status: "agendado", scheduledDate: "2026-12-20" }), "2026-12-18").label, "Agendado para 20/12/2026");
  assert.equal(state({ status: "realizado" }, "2027-02-01"), "realizado");
  assert.equal(state({ status: "cancelado" }, "2026-12-16"), "cancelado");
});

test("quem precisa da atencao da equipe", () => {
  assert.equal(returnNeedsAttention(ret(), "2026-12-13"), true, "faltam 3 dias para a data: ja avisa");
  assert.equal(returnNeedsAttention(ret(), "2026-12-12"), false, "ainda cedo");
  assert.equal(returnNeedsAttention(ret(), "2026-12-05"), false);
  assert.equal(returnNeedsAttention(ret(), "2027-01-10"), true, "venceu ha 10 dias e ninguem registrou");
  assert.equal(returnNeedsAttention(ret(), "2027-02-15"), false, "venceu ha mais de 30 dias: historico");
  assert.equal(returnNeedsAttention(ret({ status: "agendado" }), "2026-12-20"), false, "ja marcado");
});

test("registrar contato, remarcar e prorrogar: valida e acrescenta ao historico", () => {
  const today = "2026-12-20";
  const base = ret();
  assert.match(planReturnContact(base, { note: "ok" }, today).error ?? "", /observação/);
  assert.match(planReturnContact(base, { note: "cliente doente", newDueDate: "2026-12-10" }, today).error ?? "", /passado/);
  assert.match(planReturnContact(base, { note: "cliente doente", newDueDate: "2027-01-05" }, today).error ?? "", /passa do prazo limite \(31\/12\/2026\)/);
  assert.match(planReturnContact(base, { note: "cliente doente", newLimitDate: "2026-12-25" }, today).error ?? "", /depois do prazo atual/);

  assert.deepEqual(planReturnContact(base, { note: "  nao atendeu o telefone  " }, today), { error: null, patch: {}, events: [{ kind: "contato", note: "nao atendeu o telefone" }] });
  assert.deepEqual(planReturnContact(base, { note: "viajou", newDueDate: "2026-12-28" }, today), { error: null, patch: { dueDate: "2026-12-28" }, events: [{ kind: "remarcado", date: "2026-12-28", note: "viajou" }] });
  const both = planReturnContact(base, { note: "problema de saude, combinado voltar em janeiro", newDueDate: "2027-01-08", newLimitDate: "2027-01-15" }, today);
  assert.equal(both.error, null);
  assert.deepEqual(both.patch, { dueDate: "2027-01-08", limitDate: "2027-01-15" });
  assert.deepEqual(both.events.map((event) => event.kind), ["remarcado", "prorrogado"]);
});

test("texto do historico", () => {
  assert.equal(returnEventText({ kind: "remarcado", date: "2026-12-28", note: "viajou" }), "Nova data do retorno: 28/12/2026. viajou");
  assert.equal(returnEventText({ kind: "contato" }), "Contato registrado");
  assert.equal(returnEventText({ kind: "faltou", date: "2026-12-20" }), "Faltou ao retorno agendado de 20/12/2026");
  assert.equal(returnEventText({ kind: "prorrogado", date: "2027-01-15", note: "adendo" }), "Prazo limite prorrogado até 15/01/2027. adendo");
});
