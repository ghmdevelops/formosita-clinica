import assert from "node:assert/strict";
import { test } from "node:test";
import { integrityAlerts, saoPaulo, type IntegrityInput } from "./integrity.ts";
import type { Appointment, AuditEntry, CashDay, Member, StockMovement, Transaction, WithId } from "./types.ts";

const clinic = { openTime: "08:00", closeTime: "18:00", workDays: [1, 2, 3, 4, 5, 6] };
const base: IntegrityInput = { today: "2026-03-20", appointments: [], transactions: [], cashDays: [], audit: [], quotes: [], members: [], clinic };
const member = (id: string, role: Member["role"]): WithId<Member> => ({ id, name: id, email: `${id}@x.com`, role, active: true, commissionPct: 0, joinedAt: 1 });
const audit = (over: Partial<AuditEntry> & { at: number }): WithId<AuditEntry> => ({ id: `a${over.at}`, userId: "desk", userName: "desk", action: "Excluiu cliente", target: "Ana", ...over });
// 2026-03-18 (quarta) 14:00 em Sao Paulo = 17:00 UTC
const WED_14 = Date.UTC(2026, 2, 18, 17, 0);
const kinds = (input: Partial<IntegrityInput>) => integrityAlerts({ ...base, ...input }).map((alert) => `${alert.kind}:${alert.severity}`);

test("saoPaulo converte o instante para o horario local", () => {
  assert.deepEqual(saoPaulo(WED_14), { date: "2026-03-18", minutes: 14 * 60, weekday: 3 });
  assert.equal(saoPaulo(Date.UTC(2026, 2, 19, 2, 30)).date, "2026-03-18", "23h30 local ainda e o dia 18");
});

test("caixa: diferenca no fechamento e caixa esquecido aberto", () => {
  const closed: WithId<CashDay> = { id: "2026-03-18_desk", openedBy: "desk", openedByName: "Desk", openedAt: 1, openingFloat: 0, closedAt: 2, countedCash: 9_000, expectedCash: 10_000, difference: -1_000, justification: "troco errado" };
  const open: WithId<CashDay> = { id: "2026-03-17_desk", openedBy: "desk", openedByName: "Desk", openedAt: 1, openingFloat: 0 };
  const fine: WithId<CashDay> = { ...closed, id: "2026-03-16_desk", difference: 0, countedCash: 10_000 };
  assert.deepEqual(kinds({ cashDays: [closed, open, fine] }).sort(), ["caixa-aberto:media", "caixa:media"]);
  assert.deepEqual(kinds({ cashDays: [{ ...closed, difference: -6_000 }] }), ["caixa:alta"], "diferenca de R$ 60 ou mais e grave");
  assert.deepEqual(kinds({ cashDays: [{ ...open, id: "2026-03-20_desk" }] }), [], "o caixa de hoje ainda pode estar aberto");
});

test("exclusoes em sequencia: 3 em 30 minutos de uma pessoa", () => {
  const burst = [0, 5, 10].map((minutes) => audit({ at: WED_14 + minutes * 60_000 }));
  assert.deepEqual(kinds({ audit: burst, members: [member("desk", "recepcao")] }), ["exclusoes:media"]);
  assert.deepEqual(kinds({ audit: [0, 60, 120].map((minutes) => audit({ at: WED_14 + minutes * 60_000 })) }), [], "espalhadas nao contam");
  assert.deepEqual(kinds({ audit: [...Array(5).keys()].map((minutes) => audit({ at: WED_14 + minutes * 60_000 })) }), ["exclusoes:alta"], "5 ou mais e grave");
});

test("fora do horario: so quem nao e administrador; financeiro e mais grave", () => {
  const night = Date.UTC(2026, 2, 19, 1, 0); // 22h de quarta, em Sao Paulo
  const sunday = Date.UTC(2026, 2, 22, 15, 0); // domingo 12h
  const members = [member("desk", "recepcao"), member("owner", "admin")];
  assert.deepEqual(kinds({ audit: [audit({ at: night, action: "Alterou cliente" })], members }), ["fora-do-horario:media"]);
  assert.deepEqual(kinds({ audit: [audit({ at: sunday, action: "Registrou pagamento", area: "Financeiro" })], members }), ["fora-do-horario:alta"]);
  assert.deepEqual(kinds({ audit: [audit({ at: night, userId: "owner" })], members }), [], "administrador pode trabalhar a qualquer hora");
  assert.deepEqual(kinds({ audit: [audit({ at: WED_14 })], members }), []);
});

test("atendimento concluido sem pagamento e pagamento sem atendimento", () => {
  const appointment = (over: Partial<Appointment>): WithId<Appointment> =>
    ({ id: "a1", date: "2026-03-10", start: "10:00", end: "11:00", clientName: "Ana", procedureName: "Limpeza", professionalName: "Bia", price: 10_000, status: "concluido", paymentStatus: "pendente", createdAt: 1, ...over }) as WithId<Appointment>;
  assert.deepEqual(kinds({ appointments: [appointment({})] }), ["sem-pagamento:alta"], "mais de 7 dias");
  assert.deepEqual(kinds({ appointments: [appointment({ date: "2026-03-18" })] }), ["sem-pagamento:media"]);
  assert.deepEqual(kinds({ appointments: [appointment({ paymentStatus: "pago", paidAmount: 10_000 })] }), []);
  assert.deepEqual(kinds({ appointments: [appointment({ date: "2026-03-20" })] }), [], "hoje ainda da tempo");

  const tx = (over: Partial<Transaction>): WithId<Transaction> => ({ id: "t1", type: "receita", category: "Procedimentos", description: "", amount: 5_000, date: "2026-03-18", status: "pago", createdBy: "desk", createdAt: 1, ...over });
  assert.deepEqual(kinds({ appointments: [appointment({ status: "cancelado" })], transactions: [tx({ appointmentId: "a1" })] }), ["pagamento-sem-atendimento:alta"]);
  assert.deepEqual(kinds({ transactions: [tx({})] }), ["pagamento-sem-atendimento:media"], "receita de procedimento sem atendimento");
  assert.deepEqual(kinds({ transactions: [tx({ status: "estornado" })] }), [], "estornado nao conta");
  assert.deepEqual(kinds({ appointments: [appointment({ status: "cancelado" })], transactions: [tx({ appointmentId: "a1", category: "Sinais de reserva" })] }), [], "sinal de quem cancelou e normal");
});

test("desconto muito acima da media", () => {
  const quote = (id: string, discount: number) => ({ id, clientName: id, items: [], total: 10_000 - discount, discount, validUntil: 1, status: "enviado" as const, clinicName: "C", createdBy: "desk", createdByName: "Desk", createdAt: 1 });
  const quotes = [quote("a", 500), quote("b", 500), quote("c", 500), quote("d", 4_000)];
  const found = integrityAlerts({ ...base, quotes });
  assert.deepEqual(found.map((alert) => [alert.kind, alert.severity, alert.title.includes("40%")]), [["desconto", "alta", true]]);
  assert.deepEqual(kinds({ quotes: [quote("a", 500), quote("b", 600), quote("c", 700)] }), [], "descontos parecidos nao alertam");
});

test("chave Pix alterada sempre alerta; pagamento lancado com data antiga alerta", () => {
  const change = audit({ at: WED_14, action: "Alterou a chave Pix", userId: "owner", userName: "Dona", detail: "chave de cl••••m.br para la••••.com", area: "Financeiro" });
  assert.deepEqual(kinds({ audit: [change], members: [member("owner", "admin")] }), ["pix:alta"], "mesmo feito pelo administrador");

  const tx = (over: Partial<Transaction>): WithId<Transaction> => ({ id: "t1", type: "receita", category: "Procedimentos", description: "Limpeza", amount: 5_000, date: "2026-03-18", status: "pago", appointmentId: "a1", createdBy: "desk", createdAt: WED_14, ...over });
  assert.deepEqual(kinds({ transactions: [tx({ date: "2026-03-17" })] }), [], "ontem e normal");
  assert.deepEqual(kinds({ transactions: [tx({ date: "2026-03-15" })] }), [], "3 dias ainda passa");
  assert.deepEqual(kinds({ transactions: [tx({ date: "2026-03-14" })] }), ["retroativo:media"], "4 dias ou mais");
  assert.deepEqual(kinds({ transactions: [tx({ date: "2026-03-01" })] }), ["retroativo:alta"], "15 dias ou mais e grave");
  assert.deepEqual(kinds({ transactions: [tx({ date: "2026-03-01", status: "estornado" })] }), [], "estornado nao conta");
  assert.deepEqual(kinds({ transactions: [tx({ date: "2026-03-01", type: "despesa" })] }), [], "so receita");
});

test("mudanca na seguranca do acesso alerta; enfraquecer e grave", () => {
  const change = (action: string) => audit({ at: WED_14, action, userId: "owner", userName: "Dona", detail: "aprovação em dupla: a partir de R$ 500,00 → desligada", area: "Configurações" });
  const members = [member("owner", "admin")];
  assert.deepEqual(kinds({ audit: [change("Enfraqueceu a segurança do acesso")], members }), ["seguranca:alta"]);
  assert.deepEqual(kinds({ audit: [change("Alterou a segurança do acesso")], members }), ["seguranca:media"]);
  assert.deepEqual(kinds({ audit: [change("Alterou cliente")], members }), [], "outras acoes nao");
});

test("estoque: retirada esperando conferencia ha dias e quem retira fora do padrao com frequencia", () => {
  const move = (id: string, over: Partial<StockMovement> = {}): WithId<StockMovement> => ({ id, productId: "toxina", productName: "Toxina", type: "saida", quantity: 1, reason: "x", userId: "ana", userName: "Ana", createdAt: WED_14, ...over });
  const costs = new Map([["toxina", 1_000]]);
  // hoje = 2026-03-20; a retirada foi em 2026-03-18 (2 dias)
  assert.deepEqual(kinds({ movements: [move("1", { review: "pendente", justification: "levei" })], costs }), ["estoque:media"]);
  assert.deepEqual(kinds({ movements: [move("1", { review: "pendente", createdAt: WED_14 + 86_400_000 })], costs }), [], "so ontem: ainda da tempo");
  assert.deepEqual(kinds({ movements: [move("1", { review: "autorizada" })], costs }), [], "conferida nao alerta");
  assert.deepEqual(kinds({ movements: [move("1", { review: "pendente", createdAt: Date.UTC(2026, 2, 10, 17, 0) })], costs }), ["estoque:alta"], "10 dias esperando");

  const three = [move("1", { review: "autorizada" }), move("2", { review: "autorizada" }), move("3", { review: "autorizada" })];
  const found = integrityAlerts({ ...base, movements: three, costs });
  assert.deepEqual(found.map((alert) => alert.kind + ":" + alert.severity), ["estoque:media"]);
  assert.match(found[0].title, /3 retiradas fora do padrão/);
  assert.deepEqual(kinds({ movements: [move("1", { appointmentId: "a", expected: 1 }), move("2", { appointmentId: "a", expected: 1 }), move("3", { appointmentId: "a", expected: 1 })], costs }), [], "dentro do padrao nao conta");
  assert.deepEqual(kinds({ movements: [move("1", { appointmentId: "a", expected: 1, quantity: 2 }), move("2", { appointmentId: "b", expected: 1, quantity: 2 }), move("3", { appointmentId: "c", expected: 1, quantity: 2 })], costs }), ["estoque:media"], "tres usos acima do padrao");
});
