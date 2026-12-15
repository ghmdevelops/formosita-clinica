import assert from "node:assert/strict";
import { test } from "node:test";
import { APPROVAL_VALID_MS, approvalDetail, approvalLimitFor, approvalMode, approvalNeeded, approvalStatusText, approvalUsable, canDecide, canExecute, groupApprovals, openApprovalFor, openBillApproval } from "./approvals.ts";
import type { Approval, WithId } from "./types.ts";

const NOW = 1_800_000_000_000;
const item = (id: string, over: Partial<Approval> = {}): WithId<Approval> => ({ id, type: "estorno", amount: 60_000, title: "Limpeza", targetId: `t-${id}`, requestedBy: "mgr", requestedByName: "Gerente", requestedAt: NOW - 1_000, status: "pendente", ...over });

test("pede aprovacao so com o limite ligado, a partir dele e fora o administrador", () => {
  assert.equal(approvalNeeded(undefined, "gerente", 1_000_000), false, "limite desligado");
  assert.equal(approvalNeeded(0, "gerente", 1_000_000), false, "zero tambem desliga");
  assert.equal(approvalNeeded(50_000, "gerente", 49_999), false, "abaixo");
  assert.equal(approvalNeeded(50_000, "gerente", 50_000), true, "a partir do valor");
  assert.equal(approvalNeeded(50_000, "recepcao", 80_000), true);
  assert.equal(approvalNeeded(50_000, "admin", 80_000), false, "administrador nao precisa");
});

test("aprovado vale por 48 horas", () => {
  const approved = item("a", { status: "aprovado", decidedAt: NOW });
  assert.equal(approvalUsable(approved, NOW + APPROVAL_VALID_MS), true);
  assert.equal(approvalUsable(approved, NOW + APPROVAL_VALID_MS + 1), false);
  assert.equal(approvalUsable(item("p"), NOW), false, "pendente nao vale");
  assert.equal(approvalUsable(item("u", { status: "usado", decidedAt: NOW }), NOW), false, "usado nao vale de novo");
  assert.equal(approvalStatusText(approved, NOW + APPROVAL_VALID_MS + 1), "Aprovado, mas venceu (48 horas)");
  assert.equal(approvalStatusText(item("p"), NOW), "Aguardando o administrador");
  assert.equal(approvalStatusText(item("r", { status: "recusado" }), NOW), "Recusado pelo administrador");
});

test("quem decide e quem conclui", () => {
  // O terceiro argumento e "sou o administrador?": so ele aprova ou recusa.
  assert.equal(canDecide(item("a"), "owner", true), true);
  assert.equal(canDecide(item("a", { requestedBy: "owner" }), "owner", true), false, "nem o administrador decide o proprio pedido");
  assert.equal(canDecide(item("a"), "mgr2", false), false, "outro gerente nao decide");
  assert.equal(canDecide(item("a"), "mgr", false), false, "nem quem pediu");
  assert.equal(canDecide(item("a"), "desk", false), false, "so o administrador");
  assert.equal(canDecide(item("a", { status: "aprovado" }), "owner", true), false, "ja decidido");

  const approved = (over: Partial<Approval> = {}) => item("a", { status: "aprovado", decidedAt: NOW, ...over });
  assert.equal(canExecute(approved(), "mgr", false, NOW), true, "quem pediu conclui");
  assert.equal(canExecute(approved(), "mgr2", false, NOW), false, "outro gerente nao");
  assert.equal(canExecute(approved(), "owner", true, NOW), true, "no estorno o administrador conclui");
  assert.equal(canExecute(approved({ type: "despesa" }), "owner", true, NOW), false, "pagamento: quem pediu");
  assert.equal(canExecute(approved({ type: "sangria", requestedBy: "desk" }), "owner", true, NOW), false, "sangria: so quem pediu");
  assert.equal(canExecute(approved({ type: "sangria", requestedBy: "desk" }), "desk", false, NOW), true);
  assert.equal(canExecute(approved(), "mgr", false, NOW + APPROVAL_VALID_MS + 1), false, "venceu");
});

test("agrupa os pedidos para cada pessoa", () => {
  const list = [
    item("1", { requestedBy: "desk", type: "sangria", requestedAt: NOW - 5 }),
    item("2", { requestedBy: "mgr", requestedAt: NOW - 4 }),
    item("3", { requestedBy: "mgr", status: "aprovado", decidedAt: NOW - 100, requestedAt: NOW - 3 }),
    item("4", { requestedBy: "desk", status: "recusado", requestedAt: NOW - 2 }),
    item("5", { requestedBy: "mgr", status: "aprovado", decidedAt: NOW - APPROVAL_VALID_MS - 10, requestedAt: NOW - 1 }),
  ];
  const owner = groupApprovals(list, "owner", true, NOW);
  assert.deepEqual(owner.toDecide.map((x) => x.id), ["2", "1"], "mais novos primeiro; o administrador decide os dois pendentes");
  assert.deepEqual(owner.toRun.map((x) => x.id), ["3"], "estorno aprovado o administrador conclui");
  assert.deepEqual(owner.history.map((x) => x.id), ["5", "4"], "recusado e vencido");
  const mgr = groupApprovals(list, "mgr", false, NOW);
  assert.deepEqual(mgr.toDecide, [], "gerente nao decide nada");
  assert.deepEqual(mgr.toRun.map((x) => x.id), ["3"]);
  assert.deepEqual(mgr.mine.map((x) => x.id), ["2"], "pendente meu");
  assert.deepEqual(mgr.history.map((x) => x.id), ["5"], "o gerente so ve os proprios pedidos");
  const desk = groupApprovals(list, "desk", false, NOW);
  assert.deepEqual(desk.toDecide, []);
  assert.deepEqual(desk.mine.map((x) => x.id), ["1"]);
  assert.deepEqual(desk.history.map((x) => x.id), ["4"], "a recepcao so ve os proprios pedidos");
});

test("pedido em aberto para o mesmo alvo", () => {
  const list = [item("1", { targetId: "t1", status: "recusado" }), item("2", { targetId: "t1" })];
  assert.equal(openApprovalFor(list, "estorno", "t1", NOW)?.id, "2");
  assert.equal(openApprovalFor(list, "despesa", "t1", NOW), undefined);
  assert.equal(openApprovalFor([item("3", { targetId: "t9", status: "usado" })], "estorno", "t9", NOW), undefined);
});

test("descreve o que o pedido faz", () => {
  assert.equal(approvalDetail({ type: "estorno", reason: "valor errado" }), "Estornar o lançamento. Motivo: valor errado");
  assert.equal(approvalDetail({ type: "estorno", reason: "duplicado", payload: { via: "conta" } }), "Desfazer o pagamento da conta e estornar a despesa. Motivo: duplicado");
  assert.equal(approvalDetail({ type: "sangria", reason: "levado ao cofre", payload: { date: "2026-12-10" } }), "Retirar da gaveta do caixa de 10/12/2026. Motivo: levado ao cofre");
  assert.equal(approvalDetail({ type: "despesa", payload: { kind: "conta", paidDate: "2026-12-05", method: "pix" } }), "Pagar a conta em 05/12/2026 (Pix)");
  assert.equal(approvalDetail({ type: "despesa", payload: { kind: "lancamento", category: "Aluguel", date: "2026-12-05", method: "debito" } }), "Lançar a despesa em Aluguel com data de 05/12/2026 (cartão de débito)");
  assert.equal(approvalDetail({ type: "despesa", payload: { kind: "quitar" } }), "Marcar a despesa a pagar como paga");
  assert.equal(approvalDetail({ type: "despesa", payload: { kind: "compra" } }), "Receber a compra no estoque e lançar a despesa");
});

test("pedido em aberto para pagar a mesma conta no mesmo mes", () => {
  const bill = (id: string, over: Partial<Approval> = {}) => item(id, { type: "despesa", payload: { kind: "conta", billId: "b1", month: "2026-12" }, ...over });
  assert.equal(openBillApproval([bill("1")], "b1", "2026-12", NOW)?.id, "1");
  assert.equal(openBillApproval([bill("1")], "b1", "2026-11", NOW), undefined, "outro mes");
  assert.equal(openBillApproval([bill("1")], "b2", "2026-12", NOW), undefined, "outra conta");
  assert.equal(openBillApproval([bill("1", { status: "recusado" })], "b1", "2026-12", NOW), undefined, "recusado nao conta");
});

test("modo da aprovacao: desligada, a partir de um valor ou sempre", () => {
  assert.equal(approvalMode(undefined), "off");
  assert.equal(approvalMode(0), "off");
  assert.equal(approvalMode(1), "always", "R$ 0,01 e o sempre");
  assert.equal(approvalMode(50_000), "value");
  assert.equal(approvalLimitFor("off", 50_000), 0);
  assert.equal(approvalLimitFor("always", 50_000), 1);
  assert.equal(approvalLimitFor("value", 50_000), 50_000);
  assert.equal(approvalNeeded(approvalLimitFor("always", 0), "recepcao", 1), true, "sempre: qualquer valor pede");
  assert.equal(approvalNeeded(approvalLimitFor("always", 0), "admin", 1_000_000), false, "o administrador nunca pede");
});
