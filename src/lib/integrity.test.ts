import assert from "node:assert/strict";
import { test } from "node:test";
import { integrityAlerts, saoPaulo, type IntegrityInput } from "./integrity.ts";
import type { Appointment, AuditEntry, CashDay, Member, Transaction, WithId } from "./types.ts";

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
