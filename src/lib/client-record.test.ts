import assert from "node:assert/strict";
import { test } from "node:test";
import { ageOn, buildClient, clientFormFrom, clientProblem, emptyClientForm, emptyHealth, healthAlert, healthFrom, healthToRecord, isMinor } from "./client-record.ts";

const check = { validPhone: (phone: string) => phone.replace(/\D/g, "").length >= 10, validCpf: (cpf: string) => cpf.replace(/\D/g, "") === "52998224725" };
const base = () => ({ ...emptyClientForm(), name: "Ana Souza", phone: "(11) 90000-0000", birthDate: "1990-05-17" });

test("idade e maioridade", () => {
  assert.equal(ageOn("1990-05-17", "2026-12-14"), 36);
  assert.equal(ageOn("2008-12-15", "2026-12-14"), 17, "faz 18 amanha");
  assert.equal(ageOn("2008-12-14", "2026-12-14"), 18, "faz 18 hoje");
  assert.equal(ageOn("2030-01-01", "2026-12-14"), null, "futuro");
  assert.equal(ageOn("", "2026-12-14"), null);
  assert.equal(isMinor("2015-01-02", "2026-12-14"), true);
  assert.equal(isMinor("1990-05-17", "2026-12-14"), false);
  assert.equal(isMinor(undefined, "2026-12-14"), false, "sem data nao e tratado como menor");
});

test("monta o cadastro so com o que foi preenchido e preserva a conta do portal e a data de cadastro", () => {
  const values = { ...base(), email: " ana@x.com ", cpf: "529.982.247-25", gender: "feminino", contactPref: "whatsapp", marketingOk: true, occupation: "  ", address: { ...emptyClientForm().address, cep: "01001-000", state: "sp", street: " Rua A " }, emergency: { name: "Joao", phone: "", relation: "Irmao" } };
  const client = buildClient(values, { uid: "u1", createdAt: 123 });
  assert.deepEqual(client, {
    name: "Ana Souza", phone: "(11) 90000-0000", email: "ana@x.com", birthDate: "1990-05-17", cpf: "52998224725", gender: "feminino", contactPref: "whatsapp", marketingOk: true,
    address: { cep: "01001-000", street: "Rua A", state: "SP" }, emergency: { name: "Joao", relation: "Irmao" }, uid: "u1", createdAt: 123,
  });
  assert.deepEqual(buildClient(base(), { createdAt: 1 }), { name: "Ana Souza", phone: "(11) 90000-0000", birthDate: "1990-05-17", createdAt: 1 }, "ficha simples continua simples");
});

test("o formulario volta a ser o que foi gravado", () => {
  const client = buildClient({ ...base(), cpf: "52998224725", address: { ...emptyClientForm().address, city: "Taboão da Serra" }, guardian: { name: "Maria", phone: "(11) 98888-7777", cpf: "", relation: "Mãe" } }, { createdAt: 5 });
  const form = clientFormFrom(client, (phone) => phone);
  assert.equal(form.cpf, "52998224725");
  assert.equal(form.address.city, "Taboão da Serra");
  assert.equal(form.address.street, "", "o que nao existe vira vazio");
  assert.equal(form.guardian.relation, "Mãe");
  assert.deepEqual(clientFormFrom(null), emptyClientForm());
});

test("validacoes dizem em qual aba esta o problema", () => {
  const today = "2026-12-14";
  assert.deepEqual(clientProblem(base(), today, check), null);
  assert.equal(clientProblem({ ...base(), name: "A" }, today, check)?.tab, "dados");
  assert.match(clientProblem({ ...base(), phone: "123" }, today, check)?.message ?? "", /celular válido/);
  assert.match(clientProblem({ ...base(), birthDate: "" }, today, check)?.message ?? "", /nascimento/);
  assert.match(clientProblem({ ...base(), birthDate: "2030-01-01" }, today, check)?.message ?? "", /futuro/);
  assert.match(clientProblem({ ...base(), cpf: "111.111.111-11" }, today, check)?.message ?? "", /CPF/);
  const minor = { ...base(), birthDate: "2015-01-02" };
  assert.deepEqual(clientProblem(minor, today, check)?.tab, "contatos", "menor precisa do responsavel");
  assert.equal(clientProblem({ ...minor, guardian: { name: "Maria Souza", phone: "(11) 98888-7777", cpf: "", relation: "" } }, today, check), null);
  assert.match(clientProblem({ ...minor, guardian: { name: "Maria Souza", phone: "12", cpf: "", relation: "" } }, today, check)?.message ?? "", /celular do responsável/);
  assert.match(clientProblem({ ...base(), emergency: { name: "J", phone: "12", relation: "" } }, today, check)?.message ?? "", /emergência/);
});

test("dados de saude: so o preenchido e o aviso para a equipe", () => {
  assert.deepEqual(healthToRecord({ ...emptyHealth(), allergies: " Latex ", pregnancy: "nao", notes: "" }), { allergies: "Latex", pregnancy: "nao" });
  assert.deepEqual(healthFrom({ allergies: "Latex", updatedAt: 1, updatedBy: "u", updatedByName: "U" }), { ...emptyHealth(), allergies: "Latex" }, "ignora quem e quando");
  assert.deepEqual(healthFrom(null), emptyHealth());
  assert.deepEqual(healthAlert({ ...emptyHealth(), allergies: "Latex", pregnancy: "gestante", conditions: "Queloide", medications: "Isotretinoina" }), ["Alergias: Latex", "Gestante", "Condições: Queloide", "Medicamentos: Isotretinoina"]);
  assert.deepEqual(healthAlert({ ...emptyHealth(), pregnancy: "nao", skinType: "III" }), [], "nada de risco para avisar");
  assert.deepEqual(healthAlert(null), []);
});
