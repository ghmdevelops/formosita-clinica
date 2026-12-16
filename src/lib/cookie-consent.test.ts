import assert from "node:assert/strict";
import { test } from "node:test";
import { ACCEPT_ALL, COOKIE_GROUPS, COOKIE_POLICY_VERSION, hasConsent, OPTIONAL_CATEGORIES, parseConsent, readConsent, REJECT_OPTIONAL } from "./cookie-consent.ts";

const stored = (value: unknown) => encodeURIComponent(JSON.stringify(value));

test("sem escolha valida, vale como 'ainda nao escolheu'", () => {
  assert.equal(parseConsent(""), null, "sem cookie");
  assert.equal(parseConsent("%7Bquebrado"), null, "ilegivel");
  assert.equal(parseConsent(stored(null)), null);
  assert.equal(parseConsent(stored({ version: "2020-01", at: 1, preferences: true })), null, "escolha feita sobre outra versao da politica: pergunta de novo");
  assert.equal(parseConsent(stored({ version: COOKIE_POLICY_VERSION, preferences: true })), null, "sem a data da escolha");
});

test("a escolha guardada so liga o que veio como verdadeiro", () => {
  assert.deepEqual(parseConsent(stored({ version: COOKIE_POLICY_VERSION, at: 5, preferences: true })), { version: COOKIE_POLICY_VERSION, at: 5, preferences: true });
  assert.deepEqual(parseConsent(stored({ version: COOKIE_POLICY_VERSION, at: 5, preferences: "sim" })), { version: COOKIE_POLICY_VERSION, at: 5, preferences: false });
  assert.deepEqual(parseConsent(stored({ version: COOKIE_POLICY_VERSION, at: 5 })), { version: COOKIE_POLICY_VERSION, at: 5, preferences: false }, "o que nao foi aceito fica desligado");
});

test("os opcionais ficam desligados ate a pessoa aceitar", () => {
  // Fora do navegador (e antes de qualquer escolha) nao ha consentimento.
  assert.equal(readConsent(), null);
  for (const category of OPTIONAL_CATEGORIES) {
    assert.equal(hasConsent(category), false);
    assert.equal(ACCEPT_ALL[category], true);
    assert.equal(REJECT_OPTIONAL[category], false);
  }
});

test("a lista do que e guardado cobre os necessarios e cada categoria opcional, com finalidade e duracao", () => {
  assert.deepEqual(COOKIE_GROUPS.map((group) => group.id), ["necessary", ...OPTIONAL_CATEGORIES]);
  for (const group of COOKIE_GROUPS) {
    assert.ok(group.items.length > 0, group.id);
    for (const item of group.items) assert.ok(item.name && item.purpose && item.duration, `${group.id}: ${item.name}`);
  }
  assert.ok(COOKIE_GROUPS[0].items.some((item) => item.name === "fm_cookies"), "o cookie da propria escolha esta declarado");
});
