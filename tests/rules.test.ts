import assert from "node:assert/strict";
import { test } from "node:test";
import rules from "../database.rules.json" with { type: "json" };
import { EmulatorRules, emulatorHost } from "./rules-emulator.ts";
import { RulesSimulator, type Json } from "./rules-simulator.ts";

/** Com RTDB_EMULATOR definido, quem decide e o emulador real do Realtime Database (ver rules-emulator.ts); senao, o simulador. */
const ON_EMULATOR = emulatorHost() !== null;
const Backend = ON_EMULATOR ? EmulatorRules : RulesSimulator;
type Db = RulesSimulator | EmulatorRules;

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
function seeded(): Db {
  const data: Json = {
    users: { owner: { name: "Dona", email: "o@x.com", clinicId: "c1" } },
    invites: {
      GOOD: { clinicId: "c1", role: "profissional", expiresAt: NOW + 1000 },
      OLD: { clinicId: "c1", role: "profissional", expiresAt: NOW - 1000 },
    },
    clinics: {
      c1: {
        info: info("owner"),
        // O gerente dos testes tem a "Gestao" ligada (o poder de gestao de antes); os testes de permissoes desligam e ligam.
        permissions: { gerente: { gestao: true } },
        members: { owner: member("admin"), pro: member("profissional"), desk: member("recepcao"), inactive: member("profissional", false) },
        clients: { cl1: { name: "Ana" } },
        products: { p1: { name: "Luvas", quantity: 10, minQuantity: 2, cost: 60 } },
        appointments: { a1: { date: "2026-12-10", start: "09:00", end: "10:00" } },
        slots: { "2026-12-10": { pro: { "0900": "a1", "0915": "a1" } } },
        transactions: { t1: { type: "receita", category: "Procedimentos", description: "Limpeza de pele", amount: 10000, date: "2026-12-10", status: "pendente", createdBy: "owner", createdAt: NOW } },
        purchases: { pu1: { status: "pendente", requestedBy: "pro" } },
        notices: { n1: { title: "Oi" } },
        notifications: { owner: { x1: { title: "Compra", read: false } } },
      },
      c2: { info: info("otherAdmin"), members: { otherAdmin: member("admin") } },
    },
  };
  return new Backend(rules, data, NOW);
}

/**
 * Roda o teste com e sem a avaliacao de `.validate` nos ancestrais do caminho gravado: as travas dos pagamentos nao podem
 * depender de um detalhe do Firebase que a documentacao nao deixa claro (por isso o `.write` do proprio no repete as regras).
 */
function testBoth(name: string, body: () => void) {
  test(name, body);
  if (ON_EMULATOR) return;
  test(`${name} [sem .validate nos ancestrais]`, () => {
    process.env.RULES_SEM_VALIDATE_NOS_ANCESTRAIS = "1";
    try {
      body();
    } finally {
      delete process.env.RULES_SEM_VALIDATE_NOS_ANCESTRAIS;
    }
  });
}
test("cadastro: cria clinica, vira admin e grava o perfil em uma unica gravacao", () => {
  const db = new Backend(rules, null, NOW);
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
  const sale = (over: Record<string, unknown> = {}) => ({ type: "receita", category: "Procedimentos", description: "Limpeza", amount: 500, date: "2026-12-10", status: "pago", method: "pix", receipt: true, createdBy: "pro", createdAt: NOW, ...over });
  assert.equal(db.write(pro, { "clinics/c1/transactions/t2": sale() }), true);
  assert.equal(db.write(pro, { "clinics/c1/transactions/t3": sale({ createdBy: "owner" }) }), false);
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
  const lost = { productId: "p1", productName: "Luvas", type: "saida", quantity: 1, delta: -1, reason: "Perda", justification: "Caiu no chao e perdeu", category: "perda", review: "pendente", userId: "pro", userName: "Pro", createdAt: NOW };
  assert.equal(db.write(pro, { [`${base}/products/p1/quantity`]: 9, [`${base}/products/p1/lastMovement`]: "m1", [`${base}/stockMovements/m1`]: lost }), true);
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
  const reversal = { at: NOW, by: "owner", byName: "Dona", reason: "valor lancado errado" };
  assert.equal(db.write(owner, { "clinics/c1/transactions/t1/status": "estornado", "clinics/c1/transactions/t1/reversal": reversal }), true, "mas a gestao pode estornar");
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

test("perfil do cliente: edita o proprio perfil e foto; ve a foto do profissional, nunca a lista", () => {
  const db = seeded();
  const client = { uid: "cli1" };
  const other = { uid: "cli2" };
  const account = (name: string) => ({ name, email: `${name}@x.com`, provider: "senha", createdAt: NOW });
  assert.equal(db.write(owner, { "clinics/c1/accounts/cli1": account("ana"), "clinics/c1/accounts/cli2": account("bia") }), true);
  const mine = "clinics/c1/accounts/cli1";
  assert.equal(db.write(client, { [`${mine}/avatar`]: "rosa", [`${mine}/contactPref`]: "whatsapp", [`${mine}/address`]: { city: "Sao Paulo", state: "SP" }, [`${mine}/birthDate`]: "1990-05-10" }), true);
  assert.equal(db.write(client, { [`${mine}/contactPref`]: "pombo" }), false, "so valores conhecidos");
  assert.equal(db.write(client, { [`${mine}/clientId`]: "x" }), false, "o vinculo com a ficha e da equipe");
  assert.equal(db.write(client, { "clinics/c1/accounts/cli2/avatar": "rosa" }), false, "nao mexe na conta de outra pessoa");

  const jpeg = "data:image/jpeg;base64,/9j/4AAQ";
  assert.equal(db.write(client, { "clinics/c1/accountPhotos/cli1": jpeg }), true);
  assert.equal(db.write(client, { "clinics/c1/accountPhotos/cli2": jpeg }), false);
  assert.equal(db.write(client, { "clinics/c1/accountPhotos/cli1": "data:text/html;base64,xx" }), false, "so JPEG");
  assert.equal(db.canRead(client, "clinics/c1/accountPhotos/cli1"), true);
  assert.equal(db.canRead(other, "clinics/c1/accountPhotos/cli1"), false, "cliente nao ve foto de outro cliente");
  assert.equal(db.canRead(desk, "clinics/c1/accountPhotos/cli1"), true, "a equipe ve");

  assert.equal(db.write(pro, { "clinics/c1/memberPhotos/pro": jpeg }), true);
  assert.equal(db.canRead(client, "clinics/c1/memberPhotos/pro"), true, "cliente ve a foto de quem vai atende-lo");
  assert.equal(db.canRead(client, "clinics/c1/memberPhotos"), false, "mas nao baixa a lista inteira");
  assert.equal(db.canRead(stranger, "clinics/c1/memberPhotos/pro"), false, "quem nao e da clinica nao ve");
});

test("pedido de horario: o cliente cria o resumo do proprio pedido e a equipe atualiza o andamento", () => {
  const db = seeded();
  const client = { uid: "cli1" };
  assert.equal(db.write(owner, { "clinics/c1/accounts/cli1": { name: "ana", email: "a@x.com", provider: "senha", createdAt: NOW } }), true);
  assert.equal(db.write(owner, { "publicBooking/c1": { enabled: true, name: "Clinica", openTime: "08:00", closeTime: "18:00", slotMinutes: 30 } }), true);
  const request = { procedureName: "Limpeza", date: "2026-12-12", start: "14:00", status: "novo", createdAt: NOW };
  assert.equal(db.write(client, { "clinics/c1/portal/cli1/requests/r1": request }), true);
  assert.equal(db.write(client, { "clinics/c1/portal/cli1/requests/r2": { ...request, status: "confirmado" } }), false, "nasce sempre como novo");
  assert.equal(db.write(client, { "clinics/c1/portal/cli2/requests/r3": request }), false, "nao cria no portal de outra pessoa");
  assert.equal(db.write(client, { "clinics/c1/portal/cli1/requests/r1/status": "confirmado" }), false, "o cliente nao decide o andamento");
  assert.equal(db.write(desk, { "clinics/c1/portal/cli1/requests/r1/status": "recusado", "clinics/c1/portal/cli1/requests/r1/handledAt": NOW }), true);
  assert.equal(db.canRead(client, "clinics/c1/portal/cli1/requests"), true);
  assert.equal(db.canRead({ uid: "cli2" }, "clinics/c1/portal/cli1/requests"), false);
});

const sale = (over: Record<string, unknown> = {}) => ({ type: "receita", category: "Procedimentos", description: "Limpeza", amount: 5000, date: "2026-12-10", status: "pago", method: "pix", receipt: true, createdBy: "desk", createdAt: NOW, ...over });
const expense = (over: Record<string, unknown> = {}) => ({ type: "despesa", category: "Aluguel", description: "Aluguel", amount: 300000, date: "2026-12-05", status: "pago", method: "pix", createdBy: "owner", createdAt: NOW, ...over });
const T = "clinics/c1/transactions";

testBoth("lancamento: formato e valor validados; quem nao e da gestao so cria receita paga com recibo", () => {
  const db = seeded();
  assert.equal(db.write(desk, { [`${T}/n1`]: sale() }), true, "recepcao: receita paga com recibo");
  assert.equal(db.write(desk, { [`${T}/n2`]: sale({ receipt: false }) }), false, "sem recibo");
  assert.equal(db.write(desk, { [`${T}/n3`]: sale({ status: "pendente" }) }), false, "recepcao nao cria pendente");
  assert.equal(db.write(desk, { [`${T}/n4`]: expense({ createdBy: "desk" }) }), false, "recepcao nao lanca despesa");
  assert.equal(db.write(desk, { [`${T}/n5`]: sale({ createdBy: "owner" }) }), false, "nao lanca em nome de outra pessoa");
  assert.equal(db.write(owner, { [`${T}/n6`]: expense() }), true, "gestao lanca despesa");
  for (const [label, over] of [
    ["valor negativo", { amount: -5 }],
    ["valor zero", { amount: 0 }],
    ["valor quebrado", { amount: 10.5 }],
    ["valor absurdo", { amount: 1_000_000_000 }],
    ["tipo desconhecido", { type: "doacao" }],
    ["situacao desconhecida", { status: "talvez" }],
    ["data invalida", { date: "ontem" }],
    ["forma desconhecida", { method: "cheque" }],
  ] as const) assert.equal(db.write(owner, { [`${T}/x-${label}`]: expense(over) }), false, label);
  assert.equal(db.write(owner, { [`${T}/n7`]: expense({ status: "estornado" }) }), false, "nasce sem estorno (precisa dos dados do estorno)");
});

testBoth("lancamento: depois de gravado so muda a situacao, na ordem certa e com o motivo do estorno", () => {
  const db = seeded();
  const t1 = `${T}/t1`;
  const reversal = { at: NOW, by: "owner", byName: "Dona", reason: "valor lancado errado" };
  assert.equal(db.write(owner, { [`${t1}/amount`]: 1 }), false, "valor nao muda, nem para a gestao");
  assert.equal(db.write(owner, { [`${t1}/date`]: "2026-11-01" }), false, "data nao muda");
  assert.equal(db.write(owner, { [`${t1}/description`]: "outra" }), false, "descricao nao muda");
  assert.equal(db.write(owner, { [`${t1}/status`]: "estornado" }), false, "estorno exige quem, quando e por que");
  assert.equal(db.write(owner, { [`${t1}/status`]: "pago" }), true, "pendente vira pago");
  assert.equal(db.write(owner, { [`${t1}/status`]: "pendente" }), false, "pago nao volta a pendente");
  assert.equal(db.write(owner, { [`${t1}/status`]: "estornado", [`${t1}/reversal`]: reversal }), true, "pago pode ser estornado");
  assert.equal(db.write(owner, { [`${t1}/status`]: "pago" }), false, "estornado e definitivo");
  assert.equal(db.write(owner, { [`${t1}/reversal/reason`]: "x" }), false, "motivo do estorno curto demais");
});

testBoth("mes fechado: so o administrador fecha e reabre; ninguem lanca nem estorna no mes fechado", () => {
  const db = seeded();
  assert.equal(db.write(owner, { "clinics/c1/members/mgr": member("gerente") }), true);
  const mgr = { uid: "mgr" };
  const closed = { at: NOW, by: "owner", byName: "Dona", summary: { income: 10000, expense: 0, fees: 0, profit: 10000, count: 1, digest: "a".repeat(64) } };
  // Um marcador por dia do mes: as regras do banco nao conseguem recortar "yyyy-MM" de uma data (String.substring nao existe la).
  const days = (value: true | null): Record<string, Json> => Object.fromEntries(Array.from({ length: 31 }, (_, index) => [`clinics/c1/closedDays/2026-12-${String(index + 1).padStart(2, "0")}`, value]));
  assert.equal(db.write(mgr, { "clinics/c1/closedMonths/2026-12": { ...closed, by: "mgr" }, ...days(true) }), false, "gerente nao fecha o mes");
  assert.equal(db.write(mgr, days(true)), false, "nem os marcadores dos dias");
  assert.equal(db.write(owner, { "clinics/c1/closedMonths/dezembro": closed }), false, "chave precisa ser yyyy-MM");
  assert.equal(db.write(owner, { "clinics/c1/closedDays/dezembro-20": true }), false, "marcador precisa ser uma data yyyy-MM-dd");
  assert.equal(db.write(owner, { "clinics/c1/closedDays/2026-12-20": "sim" }), false, "marcador e verdadeiro ou nao existe");
  assert.equal(db.write(owner, { "clinics/c1/closedMonths/2026-12": closed, ...days(true) }), true);
  assert.equal(db.write(owner, { "clinics/c1/closedMonths/2026-12/note": "mexi" }), false, "fechamento nao se edita");
  assert.equal(db.canRead(desk, "clinics/c1/closedMonths"), true, "a equipe ve (para avisar antes de tentar)");
  assert.equal(db.write(owner, { [`${T}/m1`]: expense({ date: "2026-12-20" }) }), false, "nem a gestao lanca no mes fechado");
  assert.equal(db.write(desk, { [`${T}/m2`]: sale({ date: "2026-12-11" }) }), false, "nem a recepcao");
  assert.equal(db.write(owner, { [`${T}/t1/status`]: "pago" }), false, "nem altera lancamento do mes");
  assert.equal(db.write(owner, { [`${T}/m3`]: expense({ date: "2027-01-05" }) }), true, "outros meses seguem abertos");
  assert.equal(db.write(mgr, { "clinics/c1/closedMonths/2026-12": null, ...days(null) }), false, "gerente nao reabre");
  assert.equal(db.write(mgr, days(null)), false, "nem apaga os marcadores");
  assert.equal(db.write(owner, { "clinics/c1/closedMonths/2026-12": null, ...days(null) }), true, "administrador reabre");
  assert.equal(db.write(owner, { [`${T}/m4`]: expense({ date: "2026-12-20" }) }), true, "reaberto: volta a aceitar");
});

testBoth("recibo: a mesma impressao digital nao serve a dois pagamentos", () => {
  const db = seeded();
  const hash = "b".repeat(64);
  const entry = (by: string, transactionId: string) => ({ transactionId, by, at: NOW });
  assert.equal(db.write(desk, { [`clinics/c1/receiptHashes/${hash}`]: entry("desk", "n1") }), true);
  assert.equal(db.write(pro, { [`clinics/c1/receiptHashes/${hash}`]: entry("pro", "n2") }), false, "recibo repetido");
  assert.equal(db.write(desk, { [`clinics/c1/receiptHashes/${"c".repeat(64)}`]: entry("pro", "n3") }), false, "nao registra em nome de outra pessoa");
  assert.equal(db.write(desk, { "clinics/c1/receiptHashes/curto": entry("desk", "n4") }), false, "so impressao digital valida");
  assert.equal(db.write(desk, { [`clinics/c1/receiptHashes/${hash}`]: null }), false, "recepcao nao libera");
  assert.equal(db.write(owner, { [`clinics/c1/receiptHashes/${hash}`]: null }), true, "gestao libera (ex.: estorno)");
  assert.equal(db.write(pro, { [`clinics/c1/receiptHashes/${hash}`]: entry("pro", "n2") }), true);
});

testBoth("chave Pix: so o administrador troca, e o Pix publico e sempre o da clinica", () => {
  const db = seeded();
  assert.equal(db.write(owner, { "clinics/c1/members/mgr": member("gerente") }), true);
  const mgr = { uid: "mgr" };
  assert.equal(db.write(mgr, { "clinics/c1/info/pixKey": "ladrao@pix.com" }), false, "gerente nao define a chave");
  assert.equal(db.write(owner, { "clinics/c1/info/pixKey": "clinica@pix.com", "clinics/c1/info/pixName": "Clinica", "clinics/c1/info/pixCity": "Sao Paulo" }), true);
  assert.equal(db.write(mgr, { "clinics/c1/info/pixKey": "ladrao@pix.com" }), false, "gerente nao troca a chave");
  assert.equal(db.write(mgr, { "clinics/c1/info/pixKey": "clinica@pix.com", "clinics/c1/info/slotMinutes": 15 }), true, "regravar a mesma chave ao salvar outras configuracoes e permitido");
  const pub = (pixKey: string) => ({ enabled: true, name: "Clinica", openTime: "08:00", closeTime: "18:00", slotMinutes: 15, pixKey, pixName: "Clinica", pixCity: "Sao Paulo" });
  assert.equal(db.write(owner, { "publicBooking/c1": pub("ladrao@pix.com") }), false, "nem o administrador publica uma chave diferente da clinica");
  assert.equal(db.write(mgr, { "publicBooking/c1": pub("ladrao@pix.com") }), false, "gerente muito menos");
  assert.equal(db.write(mgr, { "publicBooking/c1": pub("clinica@pix.com") }), true, "a copia fiel passa");
  assert.equal(
    db.write(mgr, { "publicBooking/c1": { ...pub("clinica@pix.com"), pixName: "Nome padrao", pixCity: "Brasil" } }),
    true,
    "o sync usa nome e cidade padrao quando a clinica so tem a chave: so a chave precisa ser igual",
  );
});

testBoth("chave Pix: clinica com so a chave (sem nome e cidade) continua publicando o agendamento online", () => {
  const db = seeded();
  assert.equal(db.write(owner, { "clinics/c1/info/pixKey": "clinica@pix.com" }), true);
  const pub = { enabled: true, name: "Clinica", openTime: "08:00", closeTime: "18:00", slotMinutes: 30, pixKey: "clinica@pix.com", pixName: "Clinica", pixCity: "Brasil" };
  assert.equal(db.write(owner, { "publicBooking/c1": pub }), true);
  assert.equal(db.write(owner, { "publicBooking/c1": { ...pub, pixKey: "outra@pix.com" } }), false);
});

testBoth("atendimento: preco e comissao so pela gestao; comissao tem de bater; concluido nao volta atras", () => {
  const db = seeded();
  assert.equal(db.write(owner, { "clinics/c1/members/pro/commissionPct": 30 }), true);
  const appt = "clinics/c1/appointments/ap1";
  const base = { date: "2026-12-10", start: "09:00", end: "10:00", professionalId: "pro", price: 10000, status: "agendado" };
  assert.equal(db.write(desk, { [appt]: base }), true, "recepcao agenda");
  assert.equal(db.write(desk, { [`${appt}/price`]: 100 }), false, "recepcao nao muda o preco");
  assert.equal(db.write(owner, { [`${appt}/price`]: 12000 }), true, "gestao muda o preco");
  assert.equal(db.write(owner, { [`${appt}/price`]: 10000 }), true);
  assert.equal(db.write(pro, { [`${appt}/status`]: "concluido", [`${appt}/commission`]: 5000 }), false, "comissao acima do percentual");
  assert.equal(db.write(pro, { [`${appt}/status`]: "concluido", [`${appt}/commission`]: 3000, [`${appt}/paymentStatus`]: "pago", [`${appt}/paidAmount`]: 10000 }), true, "30% de R$ 100,00");
  assert.equal(db.write(pro, { [`${appt}/commission`]: 9999 }), false, "comissao nao muda depois");
  assert.equal(db.write(desk, { [`${appt}/status`]: "cancelado" }), false, "concluido nao volta atras pela recepcao");
  assert.equal(db.write(owner, { [`${appt}/status`]: "cancelado" }), true, "so a gestao");
  assert.equal(db.write(desk, { "clinics/c1/appointments/ap2": { ...base, status: "talvez" } }), false, "situacao invalida");
  assert.equal(db.write(desk, { "clinics/c1/appointments/ap3": { ...base, price: -1 } }), false, "preco negativo");
  assert.equal(db.write(desk, { "clinics/c1/appointments/ap4": { ...base, paidAmount: -5 } }), false, "valor pago negativo");
});

testBoth("pacote vendido: quem vende assina; preco, sessoes e dono so pela gestao; sessao usada segue livre", () => {
  const db = seeded();
  const pkg = "clinics/c1/clientPackages/p1";
  const sold = { clientId: "cl1", clientName: "Ana", packageName: "10 sessoes", procedureId: "pr1", procedureName: "Depilacao", total: 10, used: 0, price: 80000, soldAt: NOW, expiresAt: NOW + 86_400_000, soldBy: "desk" };
  assert.equal(db.write(desk, { [pkg]: { ...sold, soldBy: "pro" } }), false, "nao vende em nome de outra pessoa");
  assert.equal(db.write(desk, { [pkg]: { ...sold, price: -1 } }), false, "preco negativo");
  assert.equal(db.write(desk, { [pkg]: sold }), true);
  assert.equal(db.write(desk, { [`${pkg}/price`]: 100 }), false, "recepcao nao muda o preco do pacote vendido");
  assert.equal(db.write(desk, { [`${pkg}/total`]: 99 }), false, "nem as sessoes contratadas");
  assert.equal(db.write(pro, { [`${pkg}/used`]: 1 }), true, "usar uma sessao continua livre");
  assert.equal(db.write(owner, { [`${pkg}/price`]: 70000 }), true, "gestao ajusta");
});

testBoth("fluxos reais do app (conclusao, pagamento, sinal, pacote, estorno, compra) passam pelas regras novas", () => {
  const db = seeded();
  assert.equal(db.write(owner, { "clinics/c1/members/pro/commissionPct": 30 }), true);
  const ap = (id: string, over: Record<string, unknown> = {}) => ({ date: "2026-12-10", start: "09:00", end: "10:00", professionalId: "pro", professionalName: "Pro", price: 10000, status: "agendado", clientName: "Ana", procedureName: "Limpeza", createdBy: "desk", createdAt: NOW, ...over });
  assert.equal(db.write(desk, { "clinics/c1/appointments/ap1": ap("ap1"), "clinics/c1/appointments/ap2": ap("ap2", { deposit: 3000, start: "11:00", end: "12:00" }) }), true, "recepcao agenda");

  const hashOf = (letter: string) => letter.repeat(64);
  const receiptOf = (by: string, transactionId: string, amount: number, hash: string) => ({
    [`clinics/c1/receipts/${transactionId}`]: { image: "data:image/jpeg;base64,AAAA", transactionId, amount, createdBy: by, createdByName: by, createdAt: NOW, hash },
    [`clinics/c1/receiptHashes/${hash}`]: { transactionId, by, at: NOW },
  });
  const paid = (by: string, over: Record<string, unknown> = {}) => ({ type: "receita", category: "Procedimentos", description: "Limpeza - Ana", amount: 10000, date: "2026-12-10", status: "pago", method: "credito", appointmentId: "ap1", receipt: true, installments: 3, installmentValue: 3334, fee: 350, createdBy: by, createdAt: NOW, ...over });

  // Profissional conclui e recebe no cartao (status + comissao + pagamento + transacao + recibo + impressao digital, tudo junto).
  assert.equal(
    db.write(pro, {
      "clinics/c1/appointments/ap1/status": "concluido",
      "clinics/c1/appointments/ap1/paymentMethod": "credito",
      "clinics/c1/appointments/ap1/commission": 3000,
      "clinics/c1/appointments/ap1/completedAt": NOW,
      "clinics/c1/appointments/ap1/paymentStatus": "pago",
      "clinics/c1/appointments/ap1/paidAmount": 10000,
      "clinics/c1/appointments/ap1/paidAt": NOW,
      "clinics/c1/appointments/ap1/paymentInstallments": 3,
      "clinics/c1/appointments/ap1/paymentInstallmentValue": 3334,
      "clinics/c1/transactions/tx1": paid("pro"),
      ...receiptOf("pro", "tx1", 10000, hashOf("a")),
    }),
    true,
    "conclusao com pagamento",
  );
  // A mesma foto de recibo em outro pagamento derruba a gravacao inteira (nada fica pela metade).
  assert.equal(db.write(desk, { "clinics/c1/transactions/tx2": paid("desk", { appointmentId: "ap2", method: "pix" }), ...receiptOf("desk", "tx2", 10000, hashOf("a")) }), false, "recibo repetido");
  assert.equal(db.write(desk, { "clinics/c1/transactions/tx2": paid("desk", { appointmentId: "ap2", method: "pix" }), ...receiptOf("desk", "tx2", 10000, hashOf("d")) }), true, "com a foto do proprio pagamento passa");
  // Sinal recebido pela recepcao.
  assert.equal(
    db.write(desk, {
      "clinics/c1/appointments/ap2/depositPaid": true,
      "clinics/c1/transactions/tx3": paid("desk", { appointmentId: "ap2", category: "Sinais de reserva", amount: 3000, method: "pix", installments: null, installmentValue: null, fee: null }),
      ...receiptOf("desk", "tx3", 3000, hashOf("b")),
    }),
    true,
    "sinal",
  );
  // Venda de pacote.
  assert.equal(
    db.write(desk, {
      "clinics/c1/clientPackages/cp1": { clientId: "cl1", clientName: "Ana", packageName: "10 sessoes", procedureId: "pr1", procedureName: "Depilacao", total: 10, used: 0, price: 80000, soldAt: NOW, expiresAt: NOW + 1000, soldBy: "desk" },
      "clinics/c1/transactions/tx4": paid("desk", { category: "Pacotes", amount: 80000, method: "pix", appointmentId: null, installments: null, installmentValue: null, fee: null, description: "Pacote 10 sessoes - Ana" }),
      ...receiptOf("desk", "tx4", 80000, hashOf("c")),
    }),
    true,
    "pacote",
  );
  // Gestao: despesa de compra recebida e despesa quitada pelo financeiro.
  assert.equal(db.write(owner, { "clinics/c1/transactions/tx5": { type: "despesa", category: "Compra de material", description: "10x Luvas", amount: 12000, date: "2026-12-10", status: "pago", purchaseId: "pu1", createdBy: "owner", createdAt: NOW } }), true, "compra recebida");
  // Estorno do pagamento do ap1: lancamento + atendimento voltam para "a receber".
  assert.equal(
    db.write(owner, {
      "clinics/c1/transactions/tx1/status": "estornado",
      "clinics/c1/transactions/tx1/reversal": { at: NOW, by: "owner", byName: "Dona", reason: "cartao recusado" },
      "clinics/c1/appointments/ap1/paidAmount": 0,
      "clinics/c1/appointments/ap1/paymentStatus": "pendente",
      "clinics/c1/appointments/ap1/paidAt": null,
    }),
    true,
    "estorno",
  );
  assert.equal(db.write(owner, { "clinics/c1/transactions/tx1/amount": 1 }), false, "depois de estornado nao mexe mais");
});

/* --------------------------- aprovacao em dupla, seguranca de acesso --------------------------- */

const A = "clinics/c1/approvals";
const LIMIT = 50_000; // R$ 500,00
const mgr = { uid: "mgr" };
const mgr2 = { uid: "mgr2" };
const second = { firebase: { sign_in_second_factor: "totp" } };

/** Clinica com dois gerentes e o limite de aprovacao ligado. */
function withLimit(): Db {
  const db = seeded();
  assert.equal(db.write(owner, { "clinics/c1/members/mgr": member("gerente"), "clinics/c1/members/mgr2": member("gerente"), "clinics/c1/info/approvalLimit": LIMIT }), true);
  return db;
}
const ticket = (over: Record<string, unknown> = {}) => ({ type: "estorno", amount: 60_000, title: "Limpeza - Ana", reason: "valor lancado errado", targetId: "big", requestedBy: "mgr", requestedByName: "Gerente", requestedAt: NOW, status: "pendente", ...over });
/** Pede (pelo solicitante) e aprova (pelo aprovador): devolve se o ciclo todo passou. */
function approved(db: Db, id: string, over: Record<string, unknown>, requester = mgr, approver: { uid: string } = owner): boolean {
  const asked = db.write(requester, { [`${A}/${id}`]: ticket({ requestedBy: requester.uid, ...over }) });
  return asked && db.write(approver, { [`${A}/${id}/status`]: "aprovado", [`${A}/${id}/decidedBy`]: approver.uid, [`${A}/${id}/decidedByName`]: "Aprovador", [`${A}/${id}/decidedAt`]: NOW });
}
const spend = (id: string, by: string) => ({ [`${A}/${id}/status`]: "usado", [`${A}/${id}/usedAt`]: NOW, [`${A}/${id}/usedBy`]: by });
const bigSale = (over: Record<string, unknown> = {}) => ({ type: "receita", category: "Procedimentos", description: "Limpeza - Ana", amount: 60_000, date: "2026-12-10", status: "pago", method: "pix", receipt: true, createdBy: "desk", createdAt: NOW, ...over });
const reversalOf = (by: string, approvalId?: string) => ({ at: NOW, by, byName: by, reason: "valor lancado errado", ...(approvalId ? { approvalId } : {}) });

testBoth("aprovacao: pedido, decisao so do administrador, cancelamento e uso unico", () => {
  const db = withLimit();
  assert.equal(db.write(desk, { [`${A}/p1`]: ticket({ type: "sangria", requestedBy: "desk", targetId: "mv1" }) }), true, "recepcao pede sangria");
  assert.equal(db.write(desk, { [`${A}/p2`]: ticket({ type: "despesa", requestedBy: "desk", targetId: "x" }) }), false, "so a gestao pede pagamento");
  assert.equal(db.write(desk, { [`${A}/p3`]: ticket({ requestedBy: "pro" }) }), false, "nao pede em nome de outra pessoa");
  assert.equal(db.write(desk, { [`${A}/p4`]: ticket({ requestedBy: "desk", status: "aprovado" }) }), false, "nasce pendente");
  assert.equal(db.write(desk, { [`${A}/p5`]: ticket({ requestedBy: "desk", requestedAt: NOW - 5 }) }), false, "data do pedido e a do servidor");
  assert.equal(db.write(desk, { [`${A}/p6`]: ticket({ requestedBy: "desk", amount: -1 }) }), false, "valor positivo");
  assert.equal(db.write(desk, { [`${A}/p1/status`]: "aprovado", [`${A}/p1/decidedBy`]: "desk", [`${A}/p1/decidedAt`]: NOW }), false, "quem pede nao aprova");
  assert.equal(db.write(mgr, { [`${A}/g1`]: ticket({ requestedBy: "mgr" }) }), true, "gerente pede estorno");
  const decision = (by: string) => ({ [`${A}/g1/status`]: "aprovado", [`${A}/g1/decidedBy`]: by, [`${A}/g1/decidedByName`]: by, [`${A}/g1/decidedAt`]: NOW });
  assert.equal(db.write(mgr, decision("mgr")), false, "gerente nao aprova o proprio pedido");
  assert.equal(db.write(mgr2, decision("mgr")), false, "decidedBy tem de ser quem decide");
  assert.equal(db.write(mgr2, { ...decision("mgr2"), [`${A}/g1/amount`]: 1 }), false, "decisao nao muda o pedido");
  assert.equal(db.write(mgr2, decision("mgr2")), false, "outro gerente tambem nao: so o administrador decide");
  assert.equal(db.write(owner, decision("owner")), true, "o administrador aprova");
  assert.equal(db.write(mgr, { [`${A}/g1/status`]: "cancelado" }), false, "aprovado nao se cancela");
  assert.equal(db.write(mgr, { [`${A}/g1/status`]: "pendente", [`${A}/g1/decidedBy`]: null }), false, "nao volta atras");
  assert.equal(db.write(desk, spend("g1", "desk")), false, "quem nao pediu nem e da gestao nao usa");
  assert.equal(db.write(mgr, spend("g1", "mgr")), true, "quem pediu usa");
  assert.equal(db.write(mgr, spend("g1", "mgr")), false, "uso unico");

  assert.equal(db.write(mgr, { [`${A}/g2`]: ticket({ requestedBy: "mgr", targetId: "b2" }) }), true);
  assert.equal(db.write(mgr, { [`${A}/g2/status`]: "cancelado" }), true, "quem pediu cancela enquanto pendente");
  assert.equal(db.write(owner, { [`${A}/g2/status`]: "aprovado", [`${A}/g2/decidedBy`]: "owner", [`${A}/g2/decidedAt`]: NOW }), false, "cancelado nao se aprova");
  assert.equal(db.write(mgr, { [`${A}/g3`]: ticket({ requestedBy: "mgr", targetId: "b3" }) }), true);
  assert.equal(db.write(owner, { [`${A}/g3/status`]: "recusado", [`${A}/g3/decidedBy`]: "owner", [`${A}/g3/decidedByName`]: "Dona", [`${A}/g3/decidedAt`]: NOW, [`${A}/g3/decisionNote`]: "nao vale" }), true, "administrador recusa");
  assert.equal(db.write(mgr, spend("g3", "mgr")), false, "recusado nao se usa");
  assert.equal(db.write(mgr, { [`${A}/g3`]: null }), false, "pedido nao se apaga");

  assert.equal(approved(db, "g4", { targetId: "b4" }), true, "pedido do gerente aprovado pelo administrador");
  assert.equal(db.write(mgr2, spend("g4", "mgr2")), false, "outro gerente nao usa o pedido de quem pediu");
  assert.equal(db.write(owner, spend("g4", "owner")), true, "no estorno o administrador que aprovou conclui");
  assert.equal(approved(db, "g5", { type: "despesa", targetId: "d5" }), true);
  assert.equal(db.write(mgr2, spend("g5", "mgr2")), false, "pagamento: outro gerente nao usa");
  assert.equal(db.write(desk, spend("g5", "desk")), false);
});

testBoth("aprovacao: aprovado vale por 48 horas, e sangria so quem pediu usa", () => {
  const db = withLimit();
  assert.equal(approved(db, "e1", { targetId: "big" }), true);
  assert.equal(db.write(desk, { [`${A}/s1`]: ticket({ type: "sangria", requestedBy: "desk", targetId: "mv1" }) }), true);
  const decideS1 = (by: string) => ({ [`${A}/s1/status`]: "aprovado", [`${A}/s1/decidedBy`]: by, [`${A}/s1/decidedByName`]: by, [`${A}/s1/decidedAt`]: NOW });
  assert.equal(db.write(mgr2, decideS1("mgr2")), false, "gerente nao aprova a sangria da recepcao");
  assert.equal(db.write(owner, decideS1("owner")), true, "o administrador aprova");
  assert.equal(db.write(mgr, spend("s1", "mgr")), false, "sangria so quem pediu usa");
  assert.equal(db.write(owner, spend("s1", "owner")), false, "nem o administrador usa a sangria de outra pessoa");
  const later = new Backend(rules, db.data, NOW + 3 * 86_400_000);
  assert.equal(later.write(mgr, { [`${A}/e1/status`]: "usado", [`${A}/e1/usedAt`]: NOW + 3 * 86_400_000, [`${A}/e1/usedBy`]: "mgr" }), false, "depois de 48h perde a validade");
  const soon = new Backend(rules, db.data, NOW + 86_400_000);
  assert.equal(soon.write(mgr, { [`${A}/e1/status`]: "usado", [`${A}/e1/usedAt`]: NOW + 86_400_000, [`${A}/e1/usedBy`]: "mgr" }), true, "dentro de 48h vale");
});

testBoth("aprovacao: quem le o que", () => {
  const db = withLimit();
  assert.equal(db.write(desk, { [`${A}/p1`]: ticket({ type: "sangria", requestedBy: "desk", targetId: "mv1" }) }), true);
  assert.equal(db.canRead(desk, `${A}/p1`), true, "quem pediu le o proprio");
  assert.equal(db.canRead(pro, `${A}/p1`), false, "outro funcionario nao");
  assert.equal(db.canRead(owner, `${A}/p1`), true, "o administrador le todos");
  assert.equal(db.canRead(owner, A), true);
  assert.equal(db.canRead(mgr, `${A}/p1`), false, "gerente ve so os proprios pedidos");
  assert.equal(db.canRead(mgr, A), false);
  assert.equal(db.canRead(mgr, A, { orderByChild: "requestedBy", equalTo: "mgr" }), true, "mas lista os dele");
  assert.equal(db.canRead(desk, A), false, "lista inteira so o administrador");
  assert.equal(db.canRead(desk, A, { orderByChild: "requestedBy", equalTo: "desk" }), true, "mas a recepcao lista os proprios pedidos");
  assert.equal(db.canRead(desk, A, { orderByChild: "requestedBy", equalTo: "pro" }), false);
  assert.equal(db.canRead(stranger, A, { orderByChild: "requestedBy", equalTo: "stranger" }), false);
});

testBoth("aprovacao: estorno acima do limite so com o pedido aprovado e usado na mesma gravacao", () => {
  const db = withLimit();
  assert.equal(db.write(desk, { "clinics/c1/transactions/big": bigSale(), "clinics/c1/transactions/small": bigSale({ amount: 10_000 }) }), true);
  const estornar = (id: string, by: string, approvalId?: string, extra: Record<string, Json> = {}) => ({
    [`clinics/c1/transactions/${id}/status`]: "estornado",
    [`clinics/c1/transactions/${id}/reversal`]: reversalOf(by, approvalId),
    ...extra,
  });
  assert.equal(db.write(mgr, estornar("small", "mgr")), true, "abaixo do limite o gerente estorna sozinho");
  assert.equal(db.write(mgr, estornar("big", "mgr")), false, "acima do limite sozinho nao");
  assert.equal(db.write(mgr, estornar("big", "mgr", "nada", spend("nada", "mgr"))), false, "pedido que nao existe");
  assert.equal(approved(db, "e1", { targetId: "big" }), true);
  assert.equal(db.write(mgr, estornar("big", "mgr", "e1")), false, "falta gastar o pedido na mesma gravacao");
  assert.equal(db.write(mgr, estornar("big", "mgr", "e1", spend("e1", "mgr"))), true, "com o pedido aprovado e gasto");
  assert.equal(db.write(mgr, estornar("big", "mgr", "e1", spend("e1", "mgr"))), false, "nao reusa");

  assert.equal(db.write(desk, { "clinics/c1/transactions/big2": bigSale({ amount: 70_000 }), "clinics/c1/transactions/big3": bigSale({ amount: 60_000 }) }), true);
  assert.equal(approved(db, "e2", { targetId: "big3" }), true);
  assert.equal(db.write(mgr, estornar("big2", "mgr", "e2", spend("e2", "mgr"))), false, "pedido de outro lancamento");
  assert.equal(approved(db, "e3", { targetId: "big2", amount: 60_000 }), true);
  assert.equal(db.write(mgr, estornar("big2", "mgr", "e3", spend("e3", "mgr"))), false, "valor do pedido diferente do lancamento");
  assert.equal(approved(db, "e4", { targetId: "big3", type: "despesa" }), true);
  assert.equal(db.write(mgr, estornar("big3", "mgr", "e4", spend("e4", "mgr"))), false, "pedido de outro tipo");
  assert.equal(db.write(mgr, { [`${A}/e5`]: ticket({ targetId: "big3" }) }), true);
  assert.equal(db.write(mgr, estornar("big3", "mgr", "e5", spend("e5", "mgr"))), false, "pedido ainda pendente");
  assert.equal(db.write(owner, estornar("big3", "owner")), true, "o administrador nao precisa de aprovacao");
});

testBoth("aprovacao: pagamento de despesa acima do limite (criar paga ou quitar) so com pedido aprovado", () => {
  const db = withLimit();
  const expense = (over: Record<string, unknown> = {}) => ({ type: "despesa", category: "Aluguel", description: "Aluguel (2026-12)", amount: 300_000, date: "2026-12-05", status: "pago", method: "pix", createdBy: "mgr", createdAt: NOW, ...over });
  assert.equal(db.write(mgr, { "clinics/c1/transactions/d1": expense() }), false, "gerente nao paga aluguel sozinho");
  assert.equal(db.write(mgr, { "clinics/c1/transactions/d2": expense({ amount: 10_000 }) }), true, "abaixo do limite paga");
  assert.equal(db.write(mgr, { "clinics/c1/transactions/d3": expense({ status: "pendente" }) }), true, "agendar (a pagar) nao e sair dinheiro");
  assert.equal(db.write(owner, { "clinics/c1/transactions/d4": expense({ createdBy: "owner" }) }), true, "administrador paga");
  assert.equal(approved(db, "x1", { type: "despesa", amount: 300_000, title: "Aluguel (2026-12)", targetId: "d5" }), true);
  const paid = (approvalId: string, over: Record<string, unknown> = {}) => ({ "clinics/c1/transactions/d5": expense({ approvalId, ...over }), ...spend(approvalId, "mgr") });
  assert.equal(db.write(mgr, paid("x1", { description: "Outra coisa" })), false, "descricao diferente da aprovada");
  assert.equal(db.write(mgr, paid("x1", { amount: 310_000 })), false, "valor diferente do aprovado");
  assert.equal(db.write(mgr, { "clinics/c1/transactions/d5": expense({ approvalId: "x1" }) }), false, "sem gastar o pedido");
  assert.equal(db.write(mgr, { "clinics/c1/transactions/d6": expense({ approvalId: "x1" }), ...spend("x1", "mgr") }), false, "pedido e de outro lancamento");
  assert.equal(db.write(mgr, paid("x1")), true, "pedido aprovado e usado");
  assert.equal(db.write(mgr, { "clinics/c1/transactions/d3/status": "pago" }), false, "quitar tambem pede aprovacao");
  assert.equal(approved(db, "x2", { type: "despesa", amount: 300_000, title: "Aluguel (2026-12)", targetId: "d3" }), true);
  assert.equal(db.write(mgr, { "clinics/c1/transactions/d3/status": "pago", "clinics/c1/transactions/d3/approvalId": "x2", ...spend("x2", "mgr") }), true, "quitar com o pedido aprovado");
  assert.equal(db.write(owner, { "clinics/c1/transactions/d3/approvalId": "outro" }), false, "pedido gravado nao se troca");
});

testBoth("aprovacao: sangria acima do limite so com pedido aprovado de quem faz a sangria", () => {
  const db = withLimit();
  const day = "clinics/c1/cashDays/2026-12-10_desk";
  assert.equal(db.write(desk, { [day]: { openedBy: "desk", openedByName: "Desk", openedAt: NOW, openingFloat: 0 } }), true);
  const sangria = (over: Record<string, unknown> = {}) => ({ type: "sangria", amount: 60_000, reason: "levado ao cofre", at: NOW, by: "desk", byName: "Desk", ...over });
  assert.equal(db.write(desk, { [`${day}/movements/m1`]: sangria({ amount: 10_000 }) }), true, "abaixo do limite faz sozinha");
  assert.equal(db.write(desk, { [`${day}/movements/m2`]: sangria({ type: "suprimento" }) }), true, "suprimento nao pede aprovacao");
  assert.equal(db.write(desk, { [`${day}/movements/m3`]: sangria() }), false, "acima do limite nao");
  assert.equal(db.write(mgr, { [`${day}/movements/m3`]: sangria({ by: "mgr" }) }), false, "nem o gerente por ela");
  assert.equal(approved(db, "s1", { type: "sangria", requestedBy: "desk", targetId: "m3" }, desk, owner), true);
  assert.equal(db.write(desk, { [`${day}/movements/m3`]: sangria({ approvalId: "s1" }) }), false, "falta gastar o pedido");
  assert.equal(db.write(desk, { [`${day}/movements/m4`]: sangria({ approvalId: "s1" }), ...spend("s1", "desk") }), false, "pedido e de outro movimento");
  assert.equal(db.write(desk, { [`${day}/movements/m3`]: sangria({ approvalId: "s1", amount: 70_000 }), ...spend("s1", "desk") }), false, "valor diferente");
  assert.equal(db.write(desk, { [`${day}/movements/m3`]: sangria({ approvalId: "s1" }), ...spend("s1", "desk") }), true, "com o pedido aprovado");
  assert.equal(db.write(desk, { [`${day}/movements/m3/amount`]: 1 }), false, "movimento gravado nao se edita");
  assert.equal(db.write(owner, { [`${day}/movements/m5`]: sangria({ by: "owner" }) }), true, "administrador nao precisa");
});

testBoth("seguranca: limite, bloqueio por inatividade e exigencia de 2 etapas so o administrador muda (nem apagar)", () => {
  const db = withLimit();
  const info = "clinics/c1/info";
  assert.equal(db.write(mgr, { [`${info}/approvalLimit`]: 1 }), false, "gerente nao muda o limite");
  assert.equal(db.write(mgr, { [`${info}/approvalLimit`]: null }), false, "nem desliga apagando");
  assert.equal(db.write(mgr, { [`${info}/idleMinutes`]: 600 }), false);
  assert.equal(db.write(mgr, { [`${info}/idleMinutes`]: 15 }), false, "nem o bloqueio por inatividade");
  assert.equal(db.write(mgr, { [`${info}/name`]: "Novo nome", [`${info}/approvalLimit`]: LIMIT }), true, "regravar o mesmo valor ao salvar outras configuracoes passa");
  assert.equal(db.write(owner, { [`${info}/approvalLimit`]: 80_000 }), true, "administrador muda");
  assert.equal(db.write(owner, { [`${info}/approvalLimit`]: -5 }), false);
  assert.equal(db.write(owner, { [`${info}/approvalLimit`]: 10.5 }), false);
  assert.equal(db.write(owner, { [`${info}/idleMinutes`]: 30 }), true);
  assert.equal(db.write(owner, { [`${info}/idleMinutes`]: 481 }), false);
  assert.equal(db.write(owner, { [`${info}/approvalLimit`]: null }), true, "so o administrador desliga");
  assert.equal(db.write(mgr, { [`${info}/pixKey`]: null }), true, "sem chave Pix gravada nada muda para o gerente");
  assert.equal(db.write(owner, { [`${info}/pixKey`]: "clinica@pix.com" }), true);
  assert.equal(db.write(mgr, { [`${info}/pixKey`]: null }), false, "gerente nao apaga a chave Pix");
});

testBoth("2 etapas: ligar exige o segundo fator; ligada, a gestao sem ele nao mexe em dinheiro nem em seguranca", () => {
  const db = withLimit();
  const info = "clinics/c1/info";
  const ownerWith = { uid: "owner", token: second };
  const mgrWith = { uid: "mgr", token: second };
  assert.equal(db.write(owner, { [`${info}/require2fa`]: true }), false, "administrador sem o segundo fator nao liga (se trancaria para fora)");
  assert.equal(db.write(ownerWith, { [`${info}/require2fa`]: true }), true, "com o segundo fator liga");
  assert.equal(db.write(mgr, { [`${info}/require2fa`]: false }), false, "gerente nao desliga");

  const expense = (over: Record<string, unknown> = {}) => ({ type: "despesa", category: "Aluguel", description: "Aluguel", amount: 10_000, date: "2026-12-05", status: "pago", method: "pix", createdBy: "owner", createdAt: NOW, ...over });
  assert.equal(db.write(owner, { "clinics/c1/transactions/t9": expense() }), false, "administrador sem o segundo fator nao lanca despesa");
  assert.equal(db.write(ownerWith, { "clinics/c1/transactions/t9": expense() }), true, "com o segundo fator lanca");
  assert.equal(db.write(mgr, { "clinics/c1/transactions/t10": expense({ createdBy: "mgr" }) }), false, "gerente sem o segundo fator tambem nao");
  assert.equal(db.write(mgrWith, { "clinics/c1/transactions/t10": expense({ createdBy: "mgr" }) }), true);
  assert.equal(db.write(owner, { "clinics/c1/closedMonths/2026-11": { at: NOW, by: "owner", byName: "Dona", summary: { income: 1, expense: 0, fees: 0, profit: 1, count: 1, digest: "a".repeat(64) } } }), false, "fechar o mes pede o segundo fator");
  assert.equal(db.write(owner, { [`${info}/approvalLimit`]: 1_000 }), false, "mudar seguranca tambem");
  assert.equal(db.write(ownerWith, { [`${info}/approvalLimit`]: 1_000 }), true);
  assert.equal(db.write(desk, { "clinics/c1/transactions/t11": bigSale({ amount: 5_000 }) }), true, "quem nao e da gestao segue como antes");
  assert.equal(db.write(pro, { [`${A}/q1`]: ticket({ type: "sangria", requestedBy: "pro", targetId: "mv9" }) }), true, "e pode pedir aprovacao");
  const decideQ1 = (by: string) => ({ [`${A}/q1/status`]: "aprovado", [`${A}/q1/decidedBy`]: by, [`${A}/q1/decidedAt`]: NOW });
  assert.equal(db.write({ uid: "mgr2", token: second }, decideQ1("mgr2")), false, "gerente nao decide nem com o segundo fator");
  assert.equal(db.write(owner, decideQ1("owner")), false, "decidir pedido tambem exige o segundo fator do administrador");
  assert.equal(db.write(ownerWith, decideQ1("owner")), true);
  assert.equal(db.write(ownerWith, { [`${info}/require2fa`]: false }), true, "e quem tem o segundo fator desliga");
});

/* ------------------------- controle de uso de produtos e descontos no salario ------------------------- */

const S = "clinics/c1/stockMovements";
const standardAppt = { date: "2026-12-10", start: "09:00", end: "10:00", professionalId: "pro", professionalName: "Pro", procedureId: "pr1", price: 10000, status: "agendado", clientName: "Ana", procedureName: "Botox", createdBy: "desk", createdAt: NOW };
const outMove = (over: Record<string, unknown> = {}) => ({ productId: "p1", productName: "Luvas", type: "saida", quantity: 2, delta: -2, reason: "Atendimento: Botox (Ana)", appointmentId: "ap1", procedureId: "pr1", expected: 2, userId: "pro", userName: "Pro", createdAt: NOW, ...over });
const finish = (extra: Record<string, Json> = {}) => ({ "clinics/c1/appointments/ap1/status": "concluido", "clinics/c1/appointments/ap1/completedAt": NOW, ...extra });

function withProcedure(): Db {
  const db = seeded();
  assert.equal(db.write(owner, { "clinics/c1/procedures/pr1": { name: "Botox", category: "Facial", durationMin: 30, price: 10000, active: true, materials: { p1: 2 } } }), true, "ficha padrao: 2 por atendimento");
  assert.equal(db.write(desk, { "clinics/c1/appointments/ap1": standardAppt }), true);
  return db;
}
const stock = (quantity: number, id: string): Record<string, Json> => ({ "clinics/c1/products/p1/quantity": quantity, "clinics/c1/products/p1/lastMovement": id });

testBoth("estoque: uso no padrao do atendimento concluido passa; acima do padrao so com explicacao e conferencia", () => {
  const db = withProcedure();
  assert.equal(db.write(pro, { ...finish(), [`${S}/ap1:p1`]: outMove({ review: "autorizada", reviewedBy: "owner", reviewedAt: NOW }), ...stock(8, "ap1:p1") }), false, "nao forja a conferencia da gestao");
  assert.equal(db.write(pro, { ...finish(), [`${S}/ap1:p1`]: outMove(), ...stock(8, "ap1:p1") }), true, "2 de 2 previstos, atendimento concluido na mesma gravacao");
  assert.equal(db.write(pro, { ...finish(), [`${S}/ap1:p1`]: outMove(), ...stock(6, "ap1:p1") }), false, "atendimento ja concluido: nao repete a baixa");

  const other = withProcedure();
  assert.equal(other.write(pro, { ...finish(), [`${S}/ap1:p1`]: outMove({ quantity: 3, delta: -3 }), ...stock(7, "ap1:p1") }), false, "3 de 2 previstos sem conferencia");
  assert.equal(other.write(pro, { ...finish(), [`${S}/x1`]: outMove({ quantity: 3, delta: -3, review: "pendente" }), ...stock(7, "x1") }), false, "acima do padrao precisa explicar");
  assert.equal(other.write(pro, { ...finish(), [`${S}/x1`]: outMove({ quantity: 3, delta: -3, review: "pendente", justification: "area maior que a media" }), ...stock(7, "x1") }), true, "explicado e pendente de conferencia");

  const fake = withProcedure();
  assert.equal(fake.write(pro, { ...finish(), [`${S}/ap1:p1`]: outMove({ expected: 5, quantity: 5, delta: -5 }), ...stock(5, "ap1:p1") }), false, "nao inventa o padrao");
  assert.equal(fake.write(pro, { ...finish(), [`${S}/qualquer`]: outMove() , ...stock(8, "qualquer") }), false, "padrao so com a chave atendimento:produto");
  assert.equal(fake.write(pro, { [`${S}/ap1:p1`]: outMove(), ...stock(8, "ap1:p1") }), false, "sem concluir o atendimento nao ha baixa padrao");
  assert.equal(fake.write(pro, { ...finish(), [`${S}/ap1:p9`]: outMove({ productId: "p9", productName: "Outro" }), "clinics/c1/products/p9/quantity": 1 }), false, "produto de fora da ficha e da conferencia");
});

testBoth("estoque: retirada manual de funcionario sempre pendente; so a gestao da entrada, ajusta e autoriza", () => {
  const db = withProcedure();
  const manual = (over: Record<string, unknown> = {}) => outMove({ appointmentId: undefined, procedureId: undefined, expected: undefined, category: "outro", justification: "levei para a sala 2", review: "pendente", ...over });
  const clean = (value: Record<string, unknown>) => Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined)) as Record<string, Json>;
  assert.equal(db.write(pro, { [`${S}/m1`]: clean(manual({ review: undefined })), ...stock(8, "m1") }), false, "retirada manual sem conferencia");
  assert.equal(db.write(pro, { [`${S}/m1`]: clean(manual({ review: "autorizada" })), ...stock(8, "m1") }), false, "nao se autoriza sozinho");
  assert.equal(db.write(pro, { [`${S}/m1`]: clean(manual({ justification: "ok" })), ...stock(8, "m1") }), false, "explicacao curta");
  assert.equal(db.write(pro, { [`${S}/m1`]: clean(manual({ delta: 2 })), ...stock(12, "m1") }), false, "saida nao aumenta o saldo");
  assert.equal(db.write(pro, { [`${S}/m1`]: clean(manual({ type: "entrada", delta: 2 })), ...stock(12, "m1") }), false, "entrada so a gestao");
  assert.equal(db.write(pro, { [`${S}/m1`]: clean(manual({ type: "ajuste", quantity: 99, delta: 89 })), ...stock(99, "m1") }), false, "ajuste so a gestao");
  assert.equal(db.write(pro, { [`${S}/m1`]: clean(manual()), ...stock(8, "m1") }), true, "retirada manual explicada e pendente");

  assert.equal(db.write(pro, { [`${S}/m1/review`]: "autorizada", [`${S}/m1/reviewedBy`]: "pro", [`${S}/m1/reviewedAt`]: NOW }), false, "quem retirou nao confere");
  assert.equal(db.write(owner, { [`${S}/m1/review`]: "autorizada", [`${S}/m1/reviewedBy`]: "owner", [`${S}/m1/reviewedByName`]: "Dona", [`${S}/m1/reviewedAt`]: NOW }), true, "gestao autoriza");
  assert.equal(db.write(owner, { [`${S}/m1/quantity`]: 1 }), false, "movimentacao gravada nao muda");
  assert.equal(db.write(owner, { [`${S}/m1/review`]: "sem_autorizacao", [`${S}/m1/reviewedBy`]: "owner", [`${S}/m1/reviewedAt`]: NOW }), false, "conferida nao volta atras");
  assert.equal(db.write(pro, { [`${S}/m1`]: null }), false);

  assert.equal(db.write(owner, { [`${S}/g1`]: clean({ ...manual({ userId: "owner", userName: "Dona", review: undefined, justification: undefined }) }), ...stock(5, "g1") }), true, "gestao retira sem conferencia");
  assert.equal(db.write(owner, { [`${S}/g2`]: clean({ ...manual({ userId: "owner", userName: "Dona", type: "entrada", delta: 3, review: undefined, quantity: 3 }) }), "clinics/c1/products/p1/quantity": 8, "clinics/c1/products/p1/lastMovement": "g2" }), true, "gestao da entrada");
});

testBoth("estoque: ninguem da equipe muda o saldo sem uma movimentacao propria e nova", () => {
  const db = withProcedure();
  const lost = (id: string, over: Record<string, unknown> = {}) => ({ [`${S}/${id}`]: { productId: "p1", productName: "Luvas", type: "saida", quantity: 1, delta: -1, reason: "Perda", justification: "quebrou na bancada", category: "perda", review: "pendente", userId: "pro", userName: "Pro", createdAt: NOW, ...over } as Json });
  assert.equal(db.write(pro, { "clinics/c1/products/p1/quantity": 5 }), false, "mexer no saldo sem rastro");
  assert.equal(db.write(pro, { ...lost("m1"), "clinics/c1/products/p1/quantity": 5, "clinics/c1/products/p1/lastMovement": "m1" }), false, "saldo caiu 5 mas a movimentacao diz 1");
  assert.equal(db.write(pro, { ...lost("m1"), ...stock(20, "m1") }), false, "saldo subiu 10 mas a movimentacao e uma saida de 1");
  assert.equal(db.write(pro, { ...lost("m1"), ...stock(9, "m1") }), true, "saldo cai o que a movimentacao diz");
  assert.equal(db.write(pro, { "clinics/c1/products/p1/quantity": 8, "clinics/c1/products/p1/lastMovement": "m1" }), false, "nao reaproveita movimentacao antiga");
  assert.equal(db.write(desk, { ...lost("m2", { userId: "pro" }), ...stock(8, "m2") }), false, "nao registra em nome de outra pessoa");
  assert.equal(db.write(desk, { ...lost("m3", { userId: "desk", userName: "Desk" }), "clinics/c1/products/p1/quantity": 8, "clinics/c1/products/p1/lastMovement": "m1" }), false, "aponta para a movimentacao de outra pessoa");
  assert.equal(db.write(owner, { "clinics/c1/products/p1/quantity": 20 }), true, "gestao ajusta o produto direto");
  assert.equal(db.write(pro, { ...lost("m4", { quantity: 0.1, delta: -0.1 }), ...stock(19.9, "m4") }), true, "decimais (ml) com tolerancia");
});

testBoth("salario: so o administrador lanca desconto; a pessoa ve o proprio e marca ciente; cancelar guarda o historico", () => {
  const db = withLimit();
  const D = "clinics/c1/salaryDiscounts";
  const discount = (over: Record<string, unknown> = {}) => ({ memberId: "pro", memberName: "Pro", month: "2026-12", amount: 15_000, kind: "produto", reason: "Toxina usada sem autorizacao (2 ml)", status: "ativo", createdBy: "owner", createdByName: "Dona", createdAt: NOW, ...over });
  assert.equal(db.write(mgr, { [`${D}/d1`]: discount({ createdBy: "mgr" }) }), false, "gerente nao desconta");
  assert.equal(db.write(owner, { [`${D}/d1`]: discount({ amount: -1 }) }), false);
  assert.equal(db.write(owner, { [`${D}/d1`]: discount({ memberId: "ninguem" }) }), false, "pessoa precisa existir na equipe");
  assert.equal(db.write(owner, { [`${D}/d1`]: discount({ reason: "ok" }) }), false, "motivo explicado");
  assert.equal(db.write(owner, { [`${D}/d1`]: discount() }), true);
  assert.equal(db.canRead(pro, `${D}/d1`), true, "a pessoa ve o proprio");
  assert.equal(db.canRead(desk, `${D}/d1`), false, "outra pessoa nao");
  assert.equal(db.canRead(pro, D, { orderByChild: "memberId", equalTo: "pro" }), true);
  assert.equal(db.canRead(pro, D), false);
  assert.equal(db.canRead(mgr, D), true, "gestao ve todos");

  assert.equal(db.write(pro, { [`${D}/d1/amount`]: 1 }), false, "a pessoa nao muda o valor");
  assert.equal(db.write(desk, { [`${D}/d1/ackAt`]: NOW }), false, "so a propria pessoa marca ciente");
  assert.equal(db.write(pro, { [`${D}/d1/ackAt`]: NOW }), true, "estou ciente");
  assert.equal(db.write(pro, { [`${D}/d1/ackAt`]: NOW - 1 }), false, "uma vez so");
  assert.equal(db.write(mgr, { [`${D}/d1/status`]: "cancelado", [`${D}/d1/cancelledBy`]: "mgr", [`${D}/d1/cancelledAt`]: NOW, [`${D}/d1/cancelReason`]: "lancado por engano" }), false, "gerente nao cancela");
  assert.equal(db.write(owner, { [`${D}/d1/status`]: "cancelado", [`${D}/d1/cancelledBy`]: "owner", [`${D}/d1/cancelledAt`]: NOW, [`${D}/d1/cancelReason`]: "x" }), false, "motivo do cancelamento");
  assert.equal(db.write(owner, { [`${D}/d1/status`]: "cancelado", [`${D}/d1/cancelledBy`]: "owner", [`${D}/d1/cancelledAt`]: NOW, [`${D}/d1/cancelReason`]: "lancado por engano" }), true);
  assert.equal(db.write(owner, { [`${D}/d1`]: null }), false, "desconto nunca se apaga");
});

testBoth("salario: cobrar uma retirada sem autorizacao liga o desconto a saida da mesma pessoa", () => {
  const db = withProcedure();
  const D = "clinics/c1/salaryDiscounts";
  const lost = { productId: "p1", productName: "Luvas", type: "saida", quantity: 1, delta: -1, reason: "Levei", justification: "uso na minha cliente", category: "outro", review: "pendente", userId: "pro", userName: "Pro", createdAt: NOW };
  assert.equal(db.write(pro, { [`${S}/m1`]: lost, ...stock(9, "m1") }), true);
  assert.equal(db.write(owner, { "clinics/c1/members/mgr": member("gerente") }), true);
  const decide = { [`${S}/m1/review`]: "sem_autorizacao", [`${S}/m1/reviewedBy`]: "mgr", [`${S}/m1/reviewedByName`]: "Gerente", [`${S}/m1/reviewedAt`]: NOW };
  assert.equal(db.write(mgr, decide), true, "gerente confere e marca sem autorizacao");
  const bill = { [`${D}/d1`]: { memberId: "pro", memberName: "Pro", month: "2026-12", amount: 6_000, kind: "produto", reason: "Luvas retiradas sem autorizacao", movementIds: { m1: true }, status: "ativo", createdBy: "owner", createdByName: "Dona", createdAt: NOW } as Json };
  assert.equal(db.write(mgr, { ...bill, [`${S}/m1/discountId`]: "d1" }), false, "gerente nao cobra");
  assert.equal(db.write(owner, { ...bill, [`${S}/m1/discountId`]: "d1" }), true, "administrador cobra e liga a saida ao desconto");
  assert.equal(db.write(owner, { [`${S}/m1/discountId`]: "d2" }), false, "ligacao nao se troca");
});

/* --------------------------------- salario: so o administrador mexe --------------------------------- */

testBoth("contas: a conta de salario so o administrador cria, altera ou apaga; o gerente le e as outras contas seguem", () => {
  const db = withLimit();
  const B = "clinics/c1/bills";
  const salary = { name: "Salário · Pro", category: "salario", amount: 250_000, startDate: "2026-12-01", recurrence: "monthly", dueDay: 5, memberId: "pro", memberName: "Pro", payMethod: "pix", payInfo: "Pix 123.456.789-00", active: true, createdBy: "owner", createdAt: NOW };
  assert.equal(db.write(mgr, { [`${B}/s1`]: { ...salary, createdBy: "mgr" } }), false, "gerente nao cria salario");
  assert.equal(db.write(owner, { [`${B}/s1`]: salary }), true, "administrador cria");
  assert.equal(db.write(owner, { [`${B}/s2`]: { ...salary, payMethod: "cheque" } }), false, "forma de pagamento valida");
  assert.equal(db.write(owner, { [`${B}/s2`]: { ...salary, payInfo: "x".repeat(201) } }), false, "dados de pagamento curtos");
  assert.equal(db.canRead(mgr, B), true, "gerente le");
  assert.equal(db.canRead(desk, B), false);
  assert.equal(db.write(mgr, { [`${B}/s1/amount`]: 10 }), false, "gerente nao muda o salario");
  assert.equal(db.write(mgr, { [`${B}/s1/payInfo`]: "outro pix" }), false, "nem os dados de pagamento");
  assert.equal(db.write(mgr, { [`${B}/s1`]: null }), false, "nem apaga");
  assert.equal(db.write(mgr, { [`${B}/s1/category`]: "outros" }), false, "nem troca a categoria para escapar");
  assert.equal(db.write(owner, { [`${B}/s1/amount`]: 260_000 }), true, "administrador reajusta");
  const rent = { name: "Aluguel", category: "aluguel", amount: 300_000, startDate: "2026-12-05", active: true };
  assert.equal(db.write(mgr, { [`${B}/b1`]: rent }), true, "as outras contas o gerente mexe");
  assert.equal(db.write(mgr, { [`${B}/b1/category`]: "salario" }), false, "e nao transforma uma conta em salario");
  assert.equal(db.write(desk, { [`${B}/b2`]: rent }), false, "recepcao nao");
});

/* ------------------------------------ retornos e termo de consentimento ------------------------------------ */

const R = "clinics/c1/returns";
const ret = (over: Record<string, unknown> = {}) => ({ clientId: "cl1", clientName: "Ana", procedureId: "pr1", procedureName: "Botox", professionalId: "pro", professionalName: "Pro", appointmentId: "ap1", originDate: "2026-12-01", dueDate: "2026-12-16", limitDate: "2026-12-31", note: "Trazer fotos", status: "pendente", createdAt: NOW, createdBy: "desk", ...over });
const ev = (by: string, kind: string, over: Record<string, unknown> = {}) => ({ at: NOW, by, byName: by, kind, ...over });

testBoth("retorno: a equipe cria como pendente; depois so acompanha, e o historico so acrescenta", () => {
  const db = withLimit();
  assert.equal(db.write(owner, { "clinics/c1/members/sup": member("apoio") }), true);
  const sup = { uid: "sup" };
  assert.equal(db.write(desk, { [`${R}/r1`]: ret({ events: { e0: ev("desk", "criado") } }) }), true, "recepcao cria ao concluir");
  assert.equal(db.write(desk, { [`${R}/r2`]: ret({ createdBy: "pro" }) }), false, "nao cria em nome de outra pessoa");
  assert.equal(db.write(desk, { [`${R}/r2`]: ret({ status: "agendado" }) }), false, "nasce pendente");
  assert.equal(db.write(desk, { [`${R}/r2`]: ret({ createdAt: NOW - 5 }) }), false, "a data de criacao e a do servidor");
  assert.equal(db.write(desk, { [`${R}/r2`]: ret({ dueDate: "16/12/2026" }) }), false, "data no formato certo");
  assert.equal(db.write(desk, { [`${R}/r2`]: { ...ret(), extra: 1 } }), false, "campo desconhecido");
  assert.equal(db.write(sup, { [`${R}/r2`]: ret({ createdBy: "sup" }) }), false, "apoio nao");
  assert.equal(db.canRead(pro, R), true);
  assert.equal(db.canRead(sup, R), false);
  assert.equal(db.canRead(stranger, R), false);

  assert.equal(db.write(desk, { [`${R}/r1/clientName`]: "Outra" }), false, "dados de origem nao mudam");
  assert.equal(db.write(desk, { [`${R}/r1/procedureId`]: "pr9" }), false);
  assert.equal(db.write(desk, { [`${R}/r1/dueDate`]: "2026-12-28", [`${R}/r1/events/e1`]: ev("desk", "remarcado", { date: "2026-12-28", note: "viajou" }) }), true, "remarca com observacao");
  assert.equal(db.write(desk, { [`${R}/r1/limitDate`]: "2027-01-15", [`${R}/r1/events/e2`]: ev("desk", "prorrogado", { date: "2027-01-15", note: "adendo" }) }), true, "prorroga o prazo");
  assert.equal(db.write(desk, { [`${R}/r1/events/e1`]: ev("desk", "contato", { note: "reescrito" }) }), false, "o historico nao se reescreve");
  assert.equal(db.write(desk, { [`${R}/r1/events/e1`]: null }), false, "nem se apaga");
  assert.equal(db.write(desk, { [`${R}/r1/events/e9`]: ev("pro", "contato", { note: "sem culpa" }) }), false, "nem em nome de outra pessoa");
  assert.equal(db.write(desk, { [`${R}/r1/events/e9`]: { ...ev("desk", "contato"), at: NOW - 3 } }), false, "hora do registro e a do servidor");
  assert.equal(db.write(desk, { [`${R}/r1/events/e9`]: ev("desk", "inventado") }), false, "tipo invalido");

  const book = (n: string) => ({ [`${R}/r1/status`]: "agendado", [`${R}/r1/returnAppointmentId`]: "ap9", [`${R}/r1/scheduledDate`]: "2026-12-28", [`${R}/r1/events/${n}`]: ev("desk", "agendado", { date: "2026-12-28" }) });
  assert.equal(db.write(desk, book("e3")), true, "marca na agenda");
  const miss = { [`${R}/r1/status`]: "pendente", [`${R}/r1/returnAppointmentId`]: null, [`${R}/r1/scheduledDate`]: null, [`${R}/r1/events/e4`]: ev("desk", "faltou", { date: "2026-12-28" }) };
  assert.equal(db.write(desk, miss), true, "faltou: volta a ficar pendente");
  assert.equal(db.write(desk, book("e5")), true, "marca de novo");
  assert.equal(db.write(pro, { [`${R}/r1/status`]: "realizado", [`${R}/r1/events/e6`]: ev("pro", "realizado") }), true, "concluido");
  assert.equal(db.write(desk, { [`${R}/r1/status`]: "pendente" }), false, "realizado e definitivo");
  assert.equal(db.write(desk, { [`${R}/r1/dueDate`]: "2027-01-02" }), false, "nem as datas mudam depois");
  assert.equal(db.write(desk, { [`${R}/r1/status`]: "cancelado" }), false);
  assert.equal(db.write(desk, { [`${R}/r1`]: null }), false, "a equipe nao apaga");
  assert.equal(db.write(owner, { [`${R}/r1`]: null }), true, "o administrador apaga (exclusao LGPD)");
});

const C = "clinics/c1/consents";
const F = "clinics/c1/consentFiles";
const consent = (over: Record<string, unknown> = {}) => ({ clientId: "cl1", clientName: "Ana", procedureId: "pr1", procedureName: "Botox", appointmentId: "ap1", text: "T".repeat(300), signerRole: "cliente", signerName: "Ana Souza", signerDocument: "52998224725", imageConsent: false, hasPhoto: false, clientTime: NOW - 2_000, signedAt: NOW, collectedBy: "desk", collectedByName: "Desk", device: "Chrome 124", digest: "a".repeat(64), ...over });
const files = (over: Record<string, unknown> = {}) => ({ signature: "data:image/png;base64,AAAA", ...over });
const sign = (id: string, c: Record<string, unknown> = {}, f: Record<string, unknown> = {}) => ({ [`${C}/${id}`]: consent(c), [`${F}/${id}`]: files(f) }) as Record<string, Json>;

testBoth("termo de consentimento: a equipe grava uma vez, com as imagens, e nada mais muda; so o administrador revoga ou apaga", () => {
  const db = withLimit();
  assert.equal(db.write(owner, { "clinics/c1/members/sup": member("apoio") }), true);
  const sup = { uid: "sup" };
  assert.equal(db.write(desk, sign("k1")), true, "recepcao colhe a assinatura");
  assert.equal(db.write(desk, { [`${C}/k2`]: consent() }), false, "sem as imagens");
  assert.equal(db.write(desk, { [`${F}/k2`]: files() }), false, "imagens sem o termo");
  assert.equal(db.write(desk, sign("k2", { collectedBy: "pro" })), false, "nao colhe em nome de outra pessoa");
  assert.equal(db.write(desk, sign("k2", { signedAt: NOW - 1 })), false, "a hora oficial e a do servidor");
  assert.equal(db.write(desk, sign("k2", { clientTime: NOW - 3_600_000 })), false, "hora do aparelho muito diferente da do servidor");
  assert.equal(db.write(desk, sign("k2", { clientId: "nao-existe" })), false, "o cliente precisa existir");
  assert.equal(db.write(desk, sign("k2", { digest: "xyz" })), false, "impressao digital sha-256");
  assert.equal(db.write(desk, sign("k2", { text: "curto" })), false, "texto do termo");
  assert.equal(db.write(desk, sign("k2", { signerDocument: "123" })), false, "cpf com 11 digitos");
  assert.equal(db.write(desk, sign("k2", { signerRole: "outro" })), false);
  assert.equal(db.write(desk, sign("k2", { revoked: { at: NOW, by: "desk", byName: "Desk", reason: "nasceu revogado" } })), false, "nao nasce revogado");
  assert.equal(db.write(desk, { ...sign("k2"), [`${C}/k2/extra`]: 1 }), false, "campo desconhecido");
  assert.equal(db.write(desk, sign("k2", { hasPhoto: true })), false, "diz que tem foto e nao tem");
  assert.equal(db.write(desk, sign("k2", {}, { photo: "data:image/jpeg;base64,BBBB" })), false, "tem foto e nao diz");
  assert.equal(db.write(desk, sign("k3", { hasPhoto: true }, { photo: "data:image/jpeg;base64,BBBB" })), true, "com foto");
  assert.equal(db.write(desk, sign("k4", {}, { signature: "http://x/y.png" })), false, "assinatura e imagem png");
  assert.equal(db.write(desk, sign("k4", {}, { signature: `data:image/png;base64,${"A".repeat(150_000)}` })), false, "assinatura grande demais");
  assert.equal(db.write(sup, sign("k4", { collectedBy: "sup" })), false, "apoio nao");
  assert.equal(db.write(stranger, sign("k4", { collectedBy: "stranger" })), false);

  assert.equal(db.canRead(pro, `${C}/k1`), true);
  assert.equal(db.canRead(pro, C, { orderByChild: "clientId", equalTo: "cl1" }), true);
  assert.equal(db.canRead(pro, `${F}/k1`), true);
  assert.equal(db.canRead(sup, `${C}/k1`), false, "apoio nao ve");
  assert.equal(db.canRead(stranger, `${F}/k1`), false);

  assert.equal(db.write(desk, { [`${C}/k1/text`]: "T".repeat(301) }), false, "o texto assinado nao muda");
  assert.equal(db.write(owner, { [`${C}/k1/text`]: "T".repeat(301) }), false, "nem para o administrador");
  assert.equal(db.write(desk, sign("k1", { signerName: "Outra Pessoa" })), false, "nao regrava por cima");
  assert.equal(db.write(desk, { [`${F}/k1/photo`]: "data:image/jpeg;base64,CCCC" }), false, "as imagens tambem nao mudam");
  assert.equal(db.write(desk, { [`${C}/k1`]: null }), false, "a equipe nao apaga");
  assert.equal(db.write(mgr, { [`${C}/k1`]: null, [`${F}/k1`]: null }), false, "nem o gerente");

  const revoke = (by: string, over: Record<string, unknown> = {}) => ({ [`${C}/k1/revoked`]: { at: NOW, by, byName: by, reason: "cliente desistiu do procedimento", ...over } }) as Record<string, Json>;
  assert.equal(db.write(mgr, revoke("mgr")), false, "gerente nao revoga");
  assert.equal(db.write(owner, revoke("mgr")), false, "quem revoga e quem assina o registro");
  assert.equal(db.write(owner, revoke("owner", { reason: "x" })), false, "motivo explicado");
  assert.equal(db.write(owner, revoke("owner", { at: NOW - 9 })), false, "hora do servidor");
  assert.equal(db.write(owner, revoke("owner")), true, "administrador revoga");
  assert.equal(db.write(owner, revoke("owner", { reason: "outro motivo qualquer" })), false, "revogou uma vez so");
  assert.equal(db.write(owner, { [`${C}/k1`]: null, [`${F}/k1`]: null }), true, "administrador apaga (exclusao LGPD)");
});

testBoth("modelo do termo: so o administrador troca o texto", () => {
  const db = withLimit();
  const info = "clinics/c1/info";
  const template = "Modelo do termo. ".repeat(30);
  assert.equal(db.write(mgr, { [`${info}/consentTemplate`]: template }), false, "gerente nao troca o modelo");
  assert.equal(db.write(owner, { [`${info}/consentTemplate`]: "curto" }), false, "modelo curto demais");
  assert.equal(db.write(owner, { [`${info}/consentTemplate`]: "x".repeat(12_001) }), false, "modelo longo demais");
  assert.equal(db.write(owner, { [`${info}/consentTemplate`]: template }), true, "administrador troca");
  assert.equal(db.write(mgr, { [`${info}/consentTemplate`]: `${template} mais` }), false);
  assert.equal(db.write(mgr, { [`${info}/consentTemplate`]: null }), false, "gerente nao apaga");
  assert.equal(db.write(mgr, { [`${info}/name`]: "Novo nome", [`${info}/consentTemplate`]: template }), true, "salvar outras configuracoes mantendo o modelo passa");
  assert.equal(db.write(owner, { [`${info}/consentTemplate`]: null }), true, "administrador volta ao modelo padrao");
});

/* --------------------------------- permissoes por funcao e dados de saude --------------------------------- */

const PERM = "clinics/c1/permissions";
const H = "clinics/c1/clientHealth";

/** Clinica com um gerente, uma recepcionista de apoio e um funcionario de apoio. */
function withTeam(): Db {
  const db = seeded();
  assert.equal(db.write(owner, { "clinics/c1/members/mgr": member("gerente"), "clinics/c1/members/sup": member("apoio") }), true);
  return db;
}

testBoth("permissoes: so o administrador define; a equipe ativa le; valores validos", () => {
  const db = withTeam();
  const sup = { uid: "sup" };
  assert.equal(db.write(owner, { [`${PERM}/recepcao/clientes`]: true }), true, "administrador libera");
  assert.equal(db.write(mgr, { [`${PERM}/recepcao/financeiro`]: true }), false, "gerente nao libera nada, nem com a gestao");
  assert.equal(db.write(desk, { [`${PERM}/recepcao/estoque`]: true }), false, "quem recebe a liberacao nao se libera");
  assert.equal(db.write(pro, { [`${PERM}/profissional/saude`]: true }), false);
  assert.equal(db.write(mgr, { [`${PERM}/gerente`]: null }), false, "nem tira a propria gestao");
  assert.equal(db.canRead(desk, `${PERM}/recepcao`), true, "a equipe le para montar o menu");
  assert.equal(db.canRead(sup, PERM), true, "o apoio tambem");
  assert.equal(db.canRead(stranger, PERM), false);
  assert.equal(db.canRead({ uid: "inactive" }, PERM), false, "desativado nao");
  assert.equal(db.write(owner, { [`${PERM}/recepcao/inventada`]: true }), false, "area que nao existe");
  assert.equal(db.write(owner, { [`${PERM}/recepcao/estoque`]: "sim" }), false, "so verdadeiro ou falso");
  assert.equal(db.write(owner, { [`${PERM}/admin/estoque`]: true }), false, "administrador nao tem linha: ja acessa tudo");
  assert.equal(db.write(owner, { [`${PERM}/outra/estoque`]: true }), false, "funcao que nao existe");
  assert.equal(db.write(owner, { [`${PERM}/apoio/gestao`]: true }), false, "o apoio nunca tem gestao");
  assert.equal(db.write(owner, { [`${PERM}/apoio/clientes`]: true }), false, "o apoio so recebe compras");
  assert.equal(db.write(owner, { [`${PERM}/apoio/compras`]: true }), true);
  assert.equal(db.write(owner, { [`${PERM}/gerente`]: { gestao: true, financeiro: true, saude: true } }), true, "varias de uma vez");
});

testBoth("gestao: o poder de gestao so existe para o administrador e para a funcao que ele ligou", () => {
  const db = withTeam();
  const bill = { name: "Luz", category: "outros", amount: 10_000, startDate: "2026-12-05", active: true };
  const B = "clinics/c1/bills";
  assert.equal(db.canRead(mgr, B), true, "com a gestao ligada (como no teste de antes) o gerente le as contas");
  assert.equal(db.write(owner, { [`${PERM}/gerente`]: null }), true, "o administrador tira a gestao do gerente");
  assert.equal(db.canRead(mgr, B), false, "sem gestao: so o basico");
  assert.equal(db.write(mgr, { [`${B}/b1`]: bill }), false);
  assert.equal(db.write(mgr, { "clinics/c1/procedures/pr9": { name: "X", category: "Facial", durationMin: 30, price: 100, active: true } }), false, "nem cadastra procedimento");
  assert.equal(db.write(mgr, { "clinics/c1/info/name": "Outro nome" }), false, "nem muda as configuracoes");
  assert.equal(db.write(mgr, { "clinics/c1/purchases/pu1/status": "aprovada", "clinics/c1/purchases/pu1/decidedByName": "Gerente", "clinics/c1/purchases/pu1/decidedAt": NOW }), false, "nem aprova compra");
  assert.equal(db.write(owner, { [`${B}/b1`]: bill }), true, "o administrador segue podendo tudo");
  assert.equal(db.write(owner, { [`${PERM}/gerente/gestao`]: true }), true, "religa a gestao");
  assert.equal(db.canRead(mgr, B), true);
  assert.equal(db.write(mgr, { [`${B}/b2`]: bill }), true, "com a gestao, o gerente volta a mexer nas contas");
  // a recepcao so ganha poder de gestao se o administrador ligar
  assert.equal(db.canRead(desk, B), false);
  assert.equal(db.write(owner, { [`${PERM}/recepcao/gestao`]: true }), true);
  assert.equal(db.canRead(desk, B), true, "recepcao com a gestao ligada le as contas");
  assert.equal(db.canRead(pro, B), false, "profissional segue sem");
  assert.equal(db.canRead({ uid: "sup" }, B), false, "apoio nunca");
});

testBoth("dados de saude do cliente: so quem tem a area liberada (o administrador sempre); nada de apoio", () => {
  const db = withTeam();
  const sup = { uid: "sup" };
  const health = (by: string, over: Record<string, unknown> = {}) => ({ allergies: "Latex", medications: "Anticoncepcional", conditions: "Queloide", pregnancy: "nao", skinType: "Fototipo III", updatedAt: NOW, updatedBy: by, updatedByName: by, ...over });
  assert.equal(db.write(owner, { [`${H}/cl1`]: health("owner") }), true, "administrador grava");
  assert.equal(db.canRead(owner, `${H}/cl1`), true);
  for (const user of [mgr, desk, pro, sup, stranger]) assert.equal(db.canRead(user, `${H}/cl1`), false, `sem a area ${user.uid} nao le`);
  assert.equal(db.write(mgr, { [`${H}/cl1/allergies`]: "x" }), false, "sem a area nao grava");
  assert.equal(db.write(owner, { [`${PERM}/profissional/saude`]: true, [`${PERM}/gerente/saude`]: true }), true);
  assert.equal(db.canRead(pro, `${H}/cl1`), true, "profissional liberado le");
  assert.equal(db.canRead(mgr, `${H}/cl1`), true, "gerente liberado le (a area de saude nao depende da gestao)");
  assert.equal(db.canRead(desk, `${H}/cl1`), false, "a recepcao continua sem");
  assert.equal(db.write(pro, { [`${H}/cl1`]: health("pro", { allergies: "Latex e dipirona" }) }), true, "quem tem a area atualiza");
  assert.equal(db.write(pro, { [`${H}/cl1`]: health("owner") }), false, "em nome de outra pessoa nao");
  assert.equal(db.write(pro, { [`${H}/cl1`]: health("pro", { updatedAt: NOW - 5 }) }), false, "a hora e a do servidor");
  assert.equal(db.write(pro, { [`${H}/cl1`]: health("pro", { pregnancy: "talvez" }) }), false, "valor invalido");
  assert.equal(db.write(pro, { [`${H}/cl1`]: health("pro", { allergies: "x".repeat(601) }) }), false, "texto longo demais");
  assert.equal(db.write(pro, { [`${H}/cl1`]: { ...health("pro"), extra: 1 } }), false, "campo desconhecido");
  assert.equal(db.write(pro, { [`${H}/cl1`]: null }), false, "so o administrador apaga (exclusao LGPD)");
  assert.equal(db.write(owner, { [`${PERM}/apoio/saude`]: true }), false, "o apoio nao pode receber a area");
  // A gestao (sem ser administrador) so apaga os dados de saude de quem ja nao tem ficha: e o "apagar de vez" da lixeira.
  assert.equal(db.write(mgr, { [`${H}/cl1`]: null }), false, "com a ficha existindo, a gestao nao apaga");
  assert.equal(db.write(desk, { [`${H}/semficha`]: null }), false, "quem nao e da gestao nunca apaga");
  assert.equal(db.write(owner, { "clinics/c1/clients/gone": { name: "Bia" }, [`${H}/gone`]: health("owner") }), true);
  assert.equal(db.write(mgr, { "clinics/c1/clients/gone": null, "clinics/c1/trash/clients-gone": { collection: "clients", itemId: "gone", data: { name: "Bia" }, deletedAt: NOW, deletedBy: "mgr" } }), true, "a gestao manda a ficha para a lixeira");
  assert.equal(db.write(pro, { [`${H}/gone`]: null }), false, "o profissional (com a area de saude) nao apaga nem de quem saiu");
  assert.equal(db.write(mgr, { "clinics/c1/trash/clients-gone": null, [`${H}/gone`]: null }), true, "apagar de vez leva os dados de saude junto");
  assert.equal(db.canRead(owner, `${H}/gone`), true);
  assert.equal(db.write(owner, { [`${H}/cl1`]: null }), true, "administrador apaga");
});

/* ---------- Uma clinica so, areas novas das permissoes, donos e socios, conta criada com o Google ---------- */

/** Clinica com quem a criou (owner), dois outros administradores, um profissional e a recepcao; pagina publica ligada e um cliente com conta. */
function ownersDb(): Db {
  const team = (role: string) => ({ name: role, email: `${role}@x.com`, role, active: true, commissionPct: 0 });
  return new Backend(
    rules,
    {
      users: { owner: { name: "Dona", email: "o@x.com", clinicId: "c1" } },
      invites: { GOOD: { clinicId: "c1", role: "profissional", expiresAt: NOW + 1000 } },
      publicBooking: { c1: { enabled: true, name: "Clínica", openTime: "08:00", closeTime: "18:00", slotMinutes: 30 } },
      clinics: {
        c1: {
          info: info("owner"),
          members: { owner: team("admin"), admin2: team("admin"), admin3: team("admin"), pro: team("profissional"), desk: team("recepcao") },
          clients: { cl1: { name: "Ana", phone: "11", uid: "cli1" } },
          accounts: { cli1: { name: "ana", email: "a@x.com", provider: "google", createdAt: NOW, clientId: "cl1" } },
        },
      },
    },
    NOW,
  );
}
const admin2 = { uid: "admin2" };
const admin3 = { uid: "admin3" };

test("uma clinica so: a primeira instalacao cria a clinica; depois disso ninguem cria outra", () => {
  const fresh = { "clinics/new/info": info("stranger"), "clinics/new/members/stranger": member("admin"), "users/stranger": { name: "Nova", email: "n@x.com", clinicId: "new" } };
  assert.equal(new Backend(rules, null, NOW).write(stranger, fresh), true, "banco vazio");
  const db = ownersDb();
  assert.equal(db.write(stranger, fresh), false, "ja existe uma clinica");
  assert.equal(db.write(stranger, { "clinics/new/info": info("stranger") }), false);
  assert.equal(db.write(owner, { "clinics/c1/info/name": "Novo nome" }), true, "o administrador continua editando a propria clinica");
  assert.equal(db.write(stranger, { "clinics/c1/members/stranger": { ...member("profissional"), inviteCode: "GOOD" } }), true, "o convite continua valendo");
});

test("permissoes: areas novas (agenda, extrato, telas de atendimento, excluir clientes) e a marca antiga", () => {
  const db = ownersDb();
  assert.equal(db.write(owner, { "clinics/c1/permissions": { recepcao: { chat: true, solicitacoes: true, agenda: false, extrato: false, excluirClientes: true }, gerente: { gestao: true, atendimento: true } } }), true);
  assert.equal(db.write(owner, { "clinics/c1/permissions": { recepcao: { inventada: true } } }), false, "area que nao existe");
  assert.equal(db.write(owner, { "clinics/c1/permissions": { apoio: { agenda: false } } }), false, "apoio so guarda Compras");
  assert.equal(db.write(desk, { "clinics/c1/permissions": { recepcao: { clientes: true } } }), false, "so o administrador define");
});

test("donos e socios: so eles (e quem criou a clinica) marcam a posse e mexem no cadastro uns dos outros", () => {
  const db = ownersDb();
  assert.equal(db.write(admin2, { "clinics/c1/members/owner/role": "recepcao" }), false, "admin comum nao rebaixa quem criou a clinica");
  assert.equal(db.write(admin2, { "clinics/c1/members/owner/active": false }), false);
  assert.equal(db.write(admin2, { "clinics/c1/members/owner": null }), false);
  assert.equal(db.write(admin2, { "clinics/c1/members/pro/role": "recepcao" }), true, "quem nao e dono segue com o administrador");
  assert.equal(db.write(admin2, { "clinics/c1/members/pro/owner": "socio" }), false, "admin comum nao marca socio");
  assert.equal(db.write(admin2, { "clinics/c1/members/admin2/owner": "dono" }), false, "nem a si mesmo");
  assert.equal(db.write(owner, { "clinics/c1/members/admin2/owner": "chefe" }), false, "valor invalido");
  assert.equal(db.write(owner, { "clinics/c1/members/admin2/owner": "socio" }), true);
  assert.equal(db.write(admin3, { "clinics/c1/members/admin2/owner": null }), false, "admin comum nao desmarca o socio");
  assert.equal(db.write(admin3, { "clinics/c1/members/admin2/active": false }), false);
  assert.equal(db.write(admin2, { "clinics/c1/members/pro/owner": "dono" }), true, "o socio marca outro dono");
  // Marcar ja muda o acesso para Administrador, na mesma gravacao (e a pessoa continua na agenda).
  assert.equal(db.write(owner, { "clinics/c1/members/desk/owner": "socio", "clinics/c1/members/desk/role": "admin", "clinics/c1/members/desk/attends": false }), true);
  assert.equal(db.write(admin3, { "clinics/c1/members/desk/owner": "socio", "clinics/c1/members/desk/role": "recepcao" }), false, "admin comum nao rebaixa o socio recem-marcado");
  assert.equal(db.write(pro, { "clinics/c1/members/admin3/owner": "socio" }), false, "dono sem acesso de administrador nao marca ninguem");
  assert.equal(db.write(pro, { "clinics/c1/members/pro/phone": "(11) 91234-5678" }), true, "o proprio perfil continua livre");
  // Quem criou a clinica pode dizer que nao e dono; continua podendo definir os donos enquanto for administrador.
  assert.equal(db.write(owner, { "clinics/c1/members/owner/owner": "nao" }), true);
  assert.equal(db.write(owner, { "clinics/c1/members/admin3/owner": "dono" }), true);
  assert.equal(db.write(admin3, { "clinics/c1/members/owner/active": false }), true, "e passa a poder ser desativado");
});

test("conta criada com o Google nasce sem celular; o cliente conclui depois e a equipe liga a ficha", () => {
  const db = ownersDb();
  const novo = { uid: "novo" };
  assert.equal(
    db.write(novo, { "users/novo": { name: "Novo", email: "n@x.com", clinicId: "c1" }, "clinics/c1/accounts/novo": { name: "Novo", email: "n@x.com", provider: "google", consentVersion: "2026-12", createdAt: NOW } }),
    true,
  );
  assert.equal(db.write(novo, { "clinics/c1/accounts/novo/phone": "(11) 91234-5678", "clinics/c1/accounts/novo/birthDate": "1990-05-20", "clinics/c1/accounts/novo/profileUpdatedAt": NOW }), true);
  assert.equal(db.write(novo, { "clinics/c1/accounts/novo/clientId": "cl1" }), false, "o cliente nao se liga a uma ficha");
  assert.equal(db.write(desk, { "clinics/c1/clients/conta-novo": { name: "Novo", phone: "(11) 91234-5678", uid: "novo", createdAt: NOW }, "clinics/c1/accounts/novo/clientId": "conta-novo" }), true);
  // O administrador tira o acesso de um cliente ao site; a pessoa pode apagar o proprio perfil e se cadastrar de novo.
  assert.equal(db.write(owner, { "clinics/c1/accounts/cli1": null, "clinics/c1/portal/cli1": null, "clinics/c1/chats/cli1": null, "clinics/c1/chatMessages/cli1": null, "clinics/c1/accountPhotos/cli1": null, "clinics/c1/clients/cl1/uid": null }), true);
  assert.equal(db.write({ uid: "cli1" }, { "users/cli1": null }), true);
});
