import assert from "node:assert/strict";
import { test } from "node:test";
import rules from "../database.rules.json" with { type: "json" };
import { RulesSimulator, type Json } from "./rules-simulator.ts";

const NOW = 1_800_000_000_000;
const owner = { uid: "owner" };
const pro = { uid: "pro" };
const desk = { uid: "desk" };
const inactive = { uid: "inactive" };
const stranger = { uid: "stranger" };
const otherAdmin = { uid: "otherAdmin" };

const member = (role: string, active = true) => ({ name: role, email: `${role}@x.com`, role, active, commissionPct: 0 });
const info = (ownerId: string) => ({ name: "Clínica", ownerId, openTime: "08:00", closeTime: "18:00", slotMinutes: 30 });

/** Clinica c1 com dono, profissional, recepcao e um funcionario desativado; c2 e outra clinica. */
function seeded(): RulesSimulator {
  const data: Json = {
    users: { owner: { name: "Dona", email: "o@x.com", clinicId: "c1" } },
    invites: {
      GOOD: { clinicId: "c1", role: "profissional", expiresAt: NOW + 1000 },
      OLD: { clinicId: "c1", role: "profissional", expiresAt: NOW - 1000 },
    },
    clinics: {
      c1: {
        info: info("owner"),
        members: { owner: member("admin"), pro: member("profissional"), desk: member("recepcao"), inactive: member("profissional", false) },
        clients: { cl1: { name: "Ana" } },
        products: { p1: { name: "Luvas", quantity: 10, minQuantity: 2, cost: 60 } },
        appointments: { a1: { date: "2026-12-10", start: "09:00", end: "10:00" } },
        slots: { "2026-12-10": { pro: { "0900": "a1", "0915": "a1" } } },
        transactions: { t1: { amount: 100, createdBy: "owner" } },
        purchases: { pu1: { status: "pendente", requestedBy: "pro" } },
        notices: { n1: { title: "Oi" } },
        notifications: { owner: { x1: { title: "Compra", read: false } } },
      },
      c2: { info: info("otherAdmin"), members: { otherAdmin: member("admin") } },
    },
  };
  return new RulesSimulator(rules, data, NOW);
}

test("cadastro: cria clinica, vira admin e grava o perfil em uma unica gravacao", () => {
  const db = new RulesSimulator(rules, null, NOW);
  const ok = db.write(stranger, {
    "clinics/new/info": info("stranger"),
    "clinics/new/members/stranger": member("admin"),
    "users/stranger": { name: "Nova", email: "n@x.com", clinicId: "new" },
  });
  assert.equal(ok, true);
  assert.equal(db.canRead(stranger, "clinics/new/clients"), true);
});

test("cadastro: ninguem se torna admin de uma clinica que ja existe", () => {
  const db = seeded();
  assert.equal(db.write(stranger, { "clinics/c1/members/stranger": member("admin") }), false);
  assert.equal(db.write(stranger, { "clinics/c1/info": info("stranger") }), false);
  assert.equal(db.write(pro, { "clinics/c1/members/pro/role": "admin" }), false);
});

test("convite: so admin cria; entra com a funcao do convite e apenas se estiver valido", () => {
  const db = seeded();
  const invite = { clinicId: "c1", role: "recepcao", expiresAt: NOW + 5000 };
  assert.equal(db.write(pro, { "invites/NEW1": invite }), false);
  assert.equal(db.write(owner, { "invites/NEW1": invite, "clinics/c1/invites/NEW1": { role: "recepcao" } }), true);
  assert.equal(db.write(otherAdmin, { "invites/NEW2": invite }), false, "admin de outra clinica nao convida para c1");

  const join = (role: string, inviteCode?: string) =>
    db.write(stranger, { "clinics/c1/members/stranger": inviteCode ? { ...member(role), inviteCode } : member(role) });
  assert.equal(join("profissional"), false, "sem convite");
  assert.equal(join("profissional", "NOPE"), false, "convite inexistente");
  assert.equal(join("profissional", "OLD"), false, "convite expirado");
  assert.equal(join("admin", "GOOD"), false, "funcao diferente da do convite");
  assert.equal(
    db.write(stranger, { "clinics/c1/members/stranger": { ...member("profissional"), inviteCode: "GOOD", commissionPct: 90 } }),
    false,
    "nao define a propria comissao",
  );
  assert.equal(join("profissional", "GOOD"), true);
  assert.equal(db.canRead(stranger, "clinics/c1/appointments"), true);
});

test("leitura: isolamento entre clinicas, desativados e visitantes", () => {
  const db = seeded();
  assert.equal(db.canRead(pro, "clinics/c1/clients"), true);
  assert.equal(db.canRead(null, "clinics/c1/clients"), false);
  assert.equal(db.canRead(stranger, "clinics/c1/clients"), false);
  assert.equal(db.canRead(inactive, "clinics/c1/clients"), false);
  assert.equal(db.canRead(otherAdmin, "clinics/c1/clients"), false);
  assert.equal(db.canRead(inactive, "clinics/c1/members/inactive"), true, "ve o proprio cadastro para saber que foi desativado");
  assert.equal(db.canRead(pro, "invites"), false, "convites nao sao listaveis");
  assert.equal(db.canRead(pro, "invites/GOOD"), true);
  assert.equal(db.canRead(pro, "users/owner"), false);
});

test("financeiro: so admin le; funcionario apenas cria o proprio lancamento", () => {
  const db = seeded();
  assert.equal(db.canRead(owner, "clinics/c1/transactions"), true);
  assert.equal(db.canRead(pro, "clinics/c1/transactions"), false);
  assert.equal(db.write(pro, { "clinics/c1/transactions/t2": { amount: 5, createdBy: "pro" } }), true);
  assert.equal(db.write(pro, { "clinics/c1/transactions/t3": { amount: 5, createdBy: "owner" } }), false);
  assert.equal(db.write(pro, { "clinics/c1/transactions/t1/amount": 1 }), false);
  assert.equal(db.write(pro, { "clinics/c1/transactions/t1": null }), false);
  assert.equal(db.write(owner, { "clinics/c1/transactions/t1/status": "pago" }), true);
});

test("agenda: trava de horario impede reserva dupla e pode ser liberada", () => {
  const db = seeded();
  const base = "clinics/c1";
  const clash = db.write(desk, {
    [`${base}/appointments/a2`]: { date: "2026-12-10", start: "09:15", end: "09:45" },
    [`${base}/slots/2026-12-10/pro/0915`]: "a2",
    [`${base}/slots/2026-12-10/pro/0930`]: "a2",
  });
  assert.equal(clash, false, "0915 ja pertence a a1: a gravacao inteira e recusada");
  assert.equal(db.canRead(desk, `${base}/appointments`), true);
  assert.equal(db.data !== null && JSON.stringify(db.data).includes("a2"), false, "nada foi gravado");

  const free = db.write(desk, {
    [`${base}/appointments/a2`]: { date: "2026-12-10", start: "10:00", end: "10:30" },
    [`${base}/slots/2026-12-10/pro/1000`]: "a2",
    [`${base}/slots/2026-12-10/pro/1015`]: "a2",
  });
  assert.equal(free, true);

  const cancel = db.write(desk, {
    [`${base}/appointments/a1/status`]: "cancelado",
    [`${base}/slots/2026-12-10/pro/0900`]: null,
    [`${base}/slots/2026-12-10/pro/0915`]: null,
  });
  assert.equal(cancel, true);
  assert.equal(db.write(pro, { [`${base}/slots/2026-12-10/pro/0900`]: "a3" }), true, "horario liberado pode ser reservado");
  assert.equal(db.write(stranger, { [`${base}/slots/2026-12-10/pro/1100`]: "a9" }), false);
});

test("estoque: funcionario movimenta saldo, mas so admin edita ou cria produto", () => {
  const db = seeded();
  const base = "clinics/c1";
  assert.equal(
    db.write(pro, { [`${base}/products/p1/quantity`]: 9, [`${base}/stockMovements/m1`]: { userId: "pro", quantity: 1 } }),
    true,
  );
  assert.equal(db.write(pro, { [`${base}/products/p1/quantity`]: "muitos" }), false, "saldo precisa ser numero");
  assert.equal(db.write(pro, { [`${base}/products/p1/cost`]: 1 }), false);
  assert.equal(db.write(pro, { [`${base}/products/p2`]: { name: "Novo", quantity: 1 } }), false);
  assert.equal(db.write(pro, { [`${base}/stockMovements/m2`]: { userId: "owner", quantity: 1 } }), false, "nao registra em nome de outro");
  assert.equal(db.write(pro, { [`${base}/stockMovements/m1`]: null }), false, "historico nao pode ser apagado");
  assert.equal(db.write(owner, { [`${base}/products/p2`]: { name: "Novo", quantity: 1 } }), true);
  assert.equal(db.write(pro, { [`${base}/procedures/pr1`]: { name: "Botox" } }), false);
});

test("compras: funcionario solicita como pendente; decisao e so do admin", () => {
  const db = seeded();
  const base = "clinics/c1/purchases";
  assert.equal(db.write(desk, { [`${base}/pu2`]: { status: "pendente", requestedBy: "desk", justification: "falta" } }), true);
  assert.equal(db.write(desk, { [`${base}/pu3`]: { status: "aprovada", requestedBy: "desk" } }), false);
  assert.equal(db.write(desk, { [`${base}/pu4`]: { status: "pendente", requestedBy: "pro" } }), false);
  assert.equal(db.write(pro, { [`${base}/pu1/status`]: "aprovada" }), false);
  assert.equal(db.write(owner, { [`${base}/pu1/status`]: "aprovada" }), true);
});

test("avisos: admin publica; cada um confirma apenas a propria leitura", () => {
  const db = seeded();
  const base = "clinics/c1/notices";
  assert.equal(db.write(pro, { [`${base}/n2`]: { title: "Festa" } }), false);
  assert.equal(db.write(owner, { [`${base}/n2`]: { title: "Reunião" } }), true);
  assert.equal(db.write(pro, { [`${base}/n1/readBy/pro`]: NOW }), true);
  assert.equal(db.write(pro, { [`${base}/n1/readBy/desk`]: NOW }), false);
  assert.equal(db.write(pro, { [`${base}/n1/title`]: "Editado" }), false);
});

test("notificacoes: qualquer membro envia, so o dono le e altera", () => {
  const db = seeded();
  const base = "clinics/c1/notifications";
  assert.equal(db.write(pro, { [`${base}/owner/x2`]: { title: "Estoque baixo", read: false } }), true);
  assert.equal(db.canRead(pro, `${base}/owner`), false);
  assert.equal(db.canRead(owner, `${base}/owner`), true);
  assert.equal(db.write(pro, { [`${base}/owner/x1/read`]: true }), false);
  assert.equal(db.write(owner, { [`${base}/owner/x1/read`]: true }), true);
  assert.equal(db.write(stranger, { [`${base}/owner/x3`]: { title: "spam" } }), false);
});

test("equipe: admin desativa funcionario e o acesso cai na hora; dono nao perde a clinica", () => {
  const db = seeded();
  assert.equal(db.write(owner, { "clinics/c1/members/pro/active": false }), true);
  assert.equal(db.canRead(pro, "clinics/c1/clients"), false);
  assert.equal(db.write(pro, { "clinics/c1/clients/cl2": { name: "X" } }), false);
  assert.equal(db.write(owner, { "clinics/c1/info/ownerId": "pro" }), false, "ownerId e imutavel");
  assert.equal(db.write(owner, { "clinics/c1/info/name": "Novo nome" }), true);
  assert.equal(db.write(owner, { "clinics/c1/members/desk/role": "dono" }), false, "funcao invalida");
  assert.equal(db.write(owner, { "clinics/c1/members/desk/role": "gerente" }), true, "gerente e uma funcao valida");
});

test("perfil: funcionario edita os proprios dados, mas nao cargo, acesso nem comissao", () => {
  const db = seeded();
  const base = "clinics/c1/members/pro";
  assert.equal(db.write(pro, { [`${base}/phone`]: "(11) 90000-0000", [`${base}/address`]: { city: "Sao Paulo", state: "SP" }, [`${base}/bio`]: "Esteticista" }), true);
  assert.equal(db.write(pro, { [`${base}/role`]: "admin" }), false, "nao muda o proprio cargo");
  assert.equal(db.write(pro, { [`${base}/commissionPct`]: 90 }), false, "nao muda a propria comissao");
  assert.equal(db.write(pro, { [`${base}/active`]: false }), false);
  assert.equal(db.write(pro, { "clinics/c1/members/desk/phone": "1" }), false, "nao edita o perfil de outra pessoa");
  assert.equal(db.write(pro, { [`${base}/address`]: { city: "x", extra: "y" } }), false, "campos desconhecidos sao recusados");
  assert.equal(db.write(inactive, { "clinics/c1/members/inactive/phone": "1" }), false, "desativado nao edita");
  assert.equal(db.write(owner, { [`${base}/phone`]: "(11) 91111-1111" }), true, "admin edita qualquer um");
});

test("foto de perfil: so a propria pessoa ou o admin, e so JPEG pequeno", () => {
  const db = seeded();
  const jpeg = "data:image/jpeg;base64,/9j/4AAQ";
  assert.equal(db.write(pro, { "clinics/c1/memberPhotos/pro": jpeg }), true);
  assert.equal(db.write(pro, { "clinics/c1/memberPhotos/desk": jpeg }), false);
  assert.equal(db.write(pro, { "clinics/c1/memberPhotos/pro": "data:text/html;base64,xxxx" }), false);
  assert.equal(db.write(owner, { "clinics/c1/memberPhotos/desk": jpeg }), true);
  assert.equal(db.canRead(desk, "clinics/c1/memberPhotos"), true);
  assert.equal(db.canRead(stranger, "clinics/c1/memberPhotos"), false);
});

test("auditoria: membro registra, so o admin le, e a area e limitada", () => {
  const db = seeded();
  const entry = (extra: Record<string, unknown> = {}) => ({ at: NOW, userId: "pro", userName: "Pro", action: "Cadastrou cliente", target: "Ana", ...extra });
  assert.equal(db.write(pro, { "clinics/c1/audit/a1": entry({ area: "Clientes" }) }), true);
  assert.equal(db.write(pro, { "clinics/c1/audit/a2": entry({ area: "x".repeat(31) }) }), false);
  assert.equal(db.write(pro, { "clinics/c1/audit/a3": entry({ userId: "owner" }) }), false, "nao registra em nome de outra pessoa");
  assert.equal(db.canRead(pro, "clinics/c1/audit"), false);
  assert.equal(db.canRead(owner, "clinics/c1/audit"), true);
});

test("lixeira: a equipe envia, so a gestao restaura; lancamento nao se apaga, so se estorna", () => {
  const db = seeded();
  const item = { collection: "clients", itemId: "cl1", label: "Ana", deletedAt: NOW, deletedBy: "desk", deletedByName: "Desk", data: { name: "Ana" } };
  assert.equal(db.write(desk, { "clinics/c1/clients/cl1": null, "clinics/c1/trash/clients-cl1": item }), true);
  assert.equal(db.write(desk, { "clinics/c1/trash/clients-cl1": null }), false, "recepcao nao esvazia a lixeira");
  assert.equal(db.write(desk, { "clinics/c1/trash/x": { ...item, deletedBy: "owner" } }), false, "nao registra em nome de outra pessoa");
  assert.equal(db.canRead(desk, "clinics/c1/trash"), false);
  assert.equal(db.canRead(owner, "clinics/c1/trash"), true);
  assert.equal(db.write(owner, { "clinics/c1/clients/cl1": { name: "Ana" }, "clinics/c1/trash/clients-cl1": null }), true, "restaurar");
  assert.equal(db.write(owner, { "clinics/c1/transactions/t1": null }), false, "lancamento nao se apaga");
  assert.equal(db.write(owner, { "clinics/c1/transactions/t1/status": "estornado" }), true, "mas a gestao pode estornar");
  assert.equal(db.write(desk, { "clinics/c1/transactions/t1/status": "pago" }), false, "recepcao nao altera lancamento existente");
});

test("linha do tempo do atendimento: evento e imutavel e so a propria pessoa registra", () => {
  const db = seeded();
  const event = (extra: Record<string, unknown> = {}) => ({ at: NOW, by: "desk", byName: "Desk", type: "chegou", ...extra });
  assert.equal(db.write(desk, { "clinics/c1/appointmentEvents/a1/e1": event() }), true);
  assert.equal(db.write(desk, { "clinics/c1/appointmentEvents/a1/e1/type": "concluido" }), false, "nao reescreve");
  assert.equal(db.write(desk, { "clinics/c1/appointmentEvents/a1/e2": event({ by: "pro" }) }), false, "nao registra em nome de outra pessoa");
  assert.equal(db.write(desk, { "clinics/c1/appointmentEvents/a1/e1": null }), false, "nao apaga");
  assert.equal(db.canRead(desk, "clinics/c1/appointmentEvents/a1"), true);
  assert.equal(db.canRead(stranger, "clinics/c1/appointmentEvents/a1"), false);
});

test("orcamento: o cliente sem login responde uma vez e so dentro da validade", () => {
  const db = seeded();
  const quote = { clientName: "Ana", items: { "0": { name: "Limpeza", price: 100 } }, total: 100, validUntil: NOW + 86_400_000, status: "enviado", createdBy: "desk", createdAt: NOW };
  assert.equal(db.write(desk, { "clinics/c1/quotes/q1": quote }), true);
  assert.equal(db.canRead(null, "clinics/c1/quotes/q1"), true, "quem tem o link ve");
  assert.equal(db.canRead(null, "clinics/c1/quotes"), false, "mas a lista nao e publica");
  assert.equal(db.write(null, { "clinics/c1/quotes/q1/status": "aprovado", "clinics/c1/quotes/q1/response": { choice: "aprovar", at: NOW } }), true);
  assert.equal(db.write(null, { "clinics/c1/quotes/q1/status": "recusado" }), false, "nao muda de ideia depois");
  assert.equal(db.write(desk, { "clinics/c1/quotes/q2": { ...quote, validUntil: NOW - 1 } }), true);
  assert.equal(db.write(null, { "clinics/c1/quotes/q2/status": "aprovado", "clinics/c1/quotes/q2/response": { choice: "aprovar", at: NOW } }), false, "orcamento vencido");
});

test("caixa: movimentos exigem motivo e, depois de fechado, so a gestao altera", () => {
  const db = seeded();
  const key = "clinics/c1/cashDays/2026-12-10_desk";
  assert.equal(db.write(desk, { [key]: { openedBy: "desk", openedByName: "Desk", openedAt: NOW, openingFloat: 5000 } }), true);
  assert.equal(db.write(desk, { [`${key}/movements/m1`]: { type: "sangria", amount: 2000, reason: "Levar ao cofre", at: NOW, by: "desk" } }), true);
  assert.equal(db.write(desk, { [`${key}/movements/m2`]: { type: "sangria", amount: 2000, reason: "x", at: NOW, by: "desk" } }), false, "motivo curto demais");
  assert.equal(db.write(desk, { [`${key}/closedAt`]: NOW, [`${key}/countedCash`]: 5000 }), true);
  assert.equal(db.write(desk, { [`${key}/countedCash`]: 9999 }), false, "fechado: ninguem da recepcao altera");
  assert.equal(db.write(owner, { [`${key}/countedCash`]: 5000 }), true, "a gestao pode corrigir");
});

test("contas da empresa: so a gestao le e grava", () => {
  const db = seeded();
  const bill = { name: "Aluguel", category: "aluguel", amount: 300000, startDate: "2026-12-05", active: true };
  assert.equal(db.write(owner, { "clinics/c1/bills/b1": bill }), true);
  assert.equal(db.write(desk, { "clinics/c1/bills/b2": bill }), false);
  assert.equal(db.canRead(desk, "clinics/c1/bills"), false);
  assert.equal(db.write(owner, { "clinics/c1/bills/b3": { ...bill, amount: -1 } }), false, "valor negativo");
});

test("acessos: cada um registra o proprio login, so o admin le; sessao alheia so o admin encerra", () => {
  const db = seeded();
  const log = (extra: Record<string, unknown> = {}) => ({ at: NOW, userId: "pro", userName: "Pro", kind: "login", device: "Chrome", ...extra });
  assert.equal(db.write(pro, { "clinics/c1/accessLog/l1": log() }), true);
  assert.equal(db.write(pro, { "clinics/c1/accessLog/l2": log({ userId: "owner" }) }), false);
  assert.equal(db.write(pro, { "clinics/c1/accessLog/l1": null }), false, "nao apaga");
  assert.equal(db.canRead(pro, "clinics/c1/accessLog"), false);
  assert.equal(db.canRead(owner, "clinics/c1/accessLog"), true);
  const session = { startedAt: NOW, lastSeenAt: NOW, device: "Chrome em Windows" };
  assert.equal(db.write(pro, { "clinics/c1/sessions/pro/s1": session }), true);
  assert.equal(db.write(desk, { "clinics/c1/sessions/pro/s1/revokedAt": NOW }), false);
  assert.equal(db.write(owner, { "clinics/c1/sessions/pro/s1/revokedAt": NOW, "clinics/c1/sessions/pro/s1/revokedBy": "owner" }), true);
  assert.equal(db.canRead(desk, "clinics/c1/sessions/pro"), false);
  assert.equal(db.canRead(pro, "clinics/c1/sessions/pro"), true);
});
