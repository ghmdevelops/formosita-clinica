import assert from "node:assert/strict";
import { test } from "node:test";
import { managesOwners, ownerValue, ownersOf, ownershipOf } from "./owners.ts";
import type { Member, WithId } from "./types.ts";

const clinic = { ownerId: "criador" };
const member = (id: string, extra: Partial<Member> = {}): WithId<Member> => ({ id, name: id, email: `${id}@x.com`, role: "admin", active: true, commissionPct: 0, joinedAt: 1, ...extra });

test("quem criou a clinica e dono sem precisar da marca; os outros so com a marca", () => {
  assert.equal(ownershipOf(member("criador"), "criador", clinic), "dono");
  assert.equal(ownershipOf(member("ana"), "ana", clinic), null);
  assert.equal(ownershipOf(member("ana", { owner: "socio" }), "ana", clinic), "socio");
  assert.equal(ownershipOf(member("ana", { owner: "dono" }), "ana", clinic), "dono");
  assert.equal(ownershipOf(member("criador", { owner: "nao" }), "criador", clinic), null, "quem criou a clinica pode dizer que nao e dono");
  assert.equal(ownershipOf(member("criador", { owner: "socio" }), "criador", clinic), "socio");
  assert.equal(ownershipOf(null, "criador", clinic), null, "cadastro que nao existe mais");
});

test("so dono, socio ou quem criou a clinica define os donos", () => {
  assert.equal(managesOwners(member("criador"), "criador", clinic), true);
  assert.equal(managesOwners(member("criador", { owner: "nao" }), "criador", clinic), true, "mesmo sem ser dono, quem criou continua podendo definir");
  assert.equal(managesOwners(member("ana", { owner: "socio" }), "ana", clinic), true);
  assert.equal(managesOwners(member("ana"), "ana", clinic), false);
  assert.equal(managesOwners(member("ana", { owner: "nao" }), "ana", clinic), false);
  assert.equal(managesOwners(undefined, "ana", clinic), false);
});

test("o que e gravado para cada escolha", () => {
  assert.equal(ownerValue("dono", "ana", clinic), "dono");
  assert.equal(ownerValue("socio", "criador", clinic), "socio");
  assert.equal(ownerValue(null, "ana", clinic), null, "apaga a marca");
  assert.equal(ownerValue(null, "criador", clinic), "nao", "quem criou a clinica guarda 'nao' para deixar de ser dono");
});

test("lista de donos e socios: so os ativos, dono primeiro, depois por nome", () => {
  const team = [member("zeca", { owner: "socio" }), member("bia", { owner: "dono" }), member("criador"), member("ana"), member("saiu", { owner: "dono", active: false })];
  assert.deepEqual(
    ownersOf(team, clinic).map((owner) => `${owner.id}:${owner.ownership}`),
    ["bia:dono", "criador:dono", "zeca:socio"],
  );
  assert.deepEqual(ownersOf([member("criador", { owner: "nao" }), member("ana")], clinic), [], "ninguem marcado");
});
