import assert from "node:assert/strict";
import { test } from "node:test";
import { groupSecret, isMfaRequired, mfaErrorMessage, normalizeCode, validCode } from "./mfa.ts";

test("reconhece o pedido de segundo fator e traduz os erros", () => {
  assert.equal(isMfaRequired({ code: "auth/multi-factor-auth-required" }), true);
  assert.equal(isMfaRequired({ code: "auth/wrong-password" }), false);
  assert.equal(isMfaRequired(null), false);
  assert.match(mfaErrorMessage({ code: "auth/invalid-verification-code" }) ?? "", /Código incorreto/);
  assert.match(mfaErrorMessage({ code: "auth/operation-not-allowed" }) ?? "", /Autenticação multifator/);
  assert.equal(mfaErrorMessage({ code: "auth/network-request-failed" }), null, "outros erros seguem para a mensagem padrao");
  assert.equal(mfaErrorMessage(new Error("x")), null);
});

test("codigo: so digitos, 6 no maximo", () => {
  assert.equal(normalizeCode("123 456"), "123456");
  assert.equal(normalizeCode("12-34ab56789"), "123456");
  assert.equal(validCode("123 456"), true);
  assert.equal(validCode("12345"), false);
  assert.equal(validCode(""), false);
});

test("chave manual em blocos de 4", () => {
  assert.equal(groupSecret("ABCDEFGHIJKLMNOP"), "ABCD EFGH IJKL MNOP");
  assert.equal(groupSecret("ABCD EFGH IJ"), "ABCD EFGH IJ");
});
