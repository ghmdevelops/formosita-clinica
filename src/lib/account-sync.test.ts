import assert from "node:assert/strict";
import { test } from "node:test";
import { accountNeedsSync, accountRecordRemoved, noPhone } from "./account-sync.ts";
import type { Account, Client, WithId } from "./types.ts";

const account = (extra: Partial<Account> = {}): WithId<Account> => ({ id: "u1", name: "Maria Teste", email: "maria@exemplo.com", provider: "google", createdAt: 1, ...extra });
const client = (id: string, extra: Partial<Client> = {}): WithId<Client> => ({ id, name: "Maria Teste", phone: "(11) 91234-5678", createdAt: 1, ...extra });

test("conta nova: cria a ficha quando ja tem celular; sem celular (Google) espera, a nao ser que haja ficha com o mesmo e-mail", () => {
  assert.equal(accountNeedsSync(account({ phone: "(11) 91234-5678" }), []), true, "com celular");
  assert.equal(accountNeedsSync(account(), []), false, "sem celular: espera completar o cadastro");
  assert.equal(accountNeedsSync(account(), [client("c9", { email: "MARIA@exemplo.com " })]), true, "mesmo e-mail (maiusculas e espacos nao importam)");
  assert.equal(accountNeedsSync(account(), [client("c9", { email: "maria@exemplo.com", uid: "outro" })]), false, "a ficha com o mesmo e-mail ja e de outra conta");
  assert.equal(noPhone("-"), true);
  assert.equal(noPhone("(11) 91234-5678"), false);
});

test("conta vinculada: so mexe quando a ficha esta sem um dado que o cliente informou", () => {
  const complete = client("c1", { uid: "u1", email: "maria@exemplo.com" });
  assert.equal(accountNeedsSync(account({ clientId: "c1", phone: "(11) 91234-5678" }), [complete]), false, "completa");
  assert.equal(accountNeedsSync(account({ clientId: "c1", phone: "(11) 91234-5678" }), [{ ...complete, phone: "-" }]), true, "ficha sem celular");
  assert.equal(accountNeedsSync(account({ clientId: "c1", birthDate: "1990-01-01" }), [complete]), true, "ficha sem nascimento");
  assert.equal(accountNeedsSync(account({ clientId: "c1", source: "Instagram" }), [complete]), true, "ficha sem 'como nos conheceu'");
});

test("ficha excluida pela equipe nao volta sozinha (o cliente excluido reaparecia ao recarregar)", () => {
  const removed = account({ clientId: "conta-u1", phone: "(11) 91234-5678" });
  assert.equal(accountRecordRemoved(removed, []), true);
  assert.equal(accountNeedsSync(removed, []), false, "nao recria a ficha");
  assert.equal(accountNeedsSync(removed, [client("c7")]), false, "nem liga a conta a outra ficha com o mesmo celular");
  // Restaurada da lixeira: volta a valer.
  assert.equal(accountRecordRemoved(removed, [client("conta-u1", { uid: "u1" })]), false);
  assert.equal(accountNeedsSync(removed, [client("conta-u1", { uid: "u1", email: "maria@exemplo.com" })]), false);
  assert.equal(accountRecordRemoved(account(), []), false, "conta que nunca teve ficha nao conta como excluida");
});

test("fichas unidas: a conta aponta para a ficha que saiu, mas a que ficou ja esta ligada a ela (so reaponta)", () => {
  const merged = account({ clientId: "velha" });
  assert.equal(accountRecordRemoved(merged, [client("nova", { uid: "u1" })]), false);
  assert.equal(accountNeedsSync(merged, [client("nova", { uid: "u1" })]), true);
  assert.equal(accountNeedsSync(account(), [client("c3", { uid: "u1" })]), true, "ficha ja ligada a conta: so falta apontar");
});
