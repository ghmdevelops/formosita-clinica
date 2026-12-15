import assert from "node:assert/strict";
import { test } from "node:test";
import { idleLabel, idleLimitMinutes } from "./idle.ts";
import { describeSecurityChange, ledgerDigest, maskKey, sha256Hex, type SecuritySettingsValues } from "./security.ts";

const tx = (id: string, amount: number, status: "pago" | "pendente" | "estornado" = "pago") => ({ id, type: "receita" as const, amount, date: "2026-11-05", status });

test("sha256Hex confere com um valor conhecido", async () => {
  assert.equal(await sha256Hex("abc"), "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
});

test("ledgerDigest nao depende da ordem e muda se qualquer lancamento mudar", async () => {
  const base = await ledgerDigest([tx("a", 100), tx("b", 200)]);
  assert.equal(base.length, 64);
  assert.equal(await ledgerDigest([tx("b", 200), tx("a", 100)]), base, "mesma coisa em outra ordem");
  assert.notEqual(await ledgerDigest([tx("a", 101), tx("b", 200)]), base, "valor mudou");
  assert.notEqual(await ledgerDigest([tx("a", 100), tx("b", 200, "estornado")]), base, "situacao mudou");
  assert.notEqual(await ledgerDigest([tx("a", 100)]), base, "lancamento sumiu");
  assert.notEqual(await ledgerDigest([tx("a", 100), tx("b", 200), tx("c", 1)]), base, "lancamento surgiu");
});

test("maskKey esconde o meio", () => {
  assert.equal(maskKey("clinica@pix.com.br"), "cl••••m.br");
  assert.equal(maskKey("12345"), "••••");
  assert.equal(maskKey("  "), "");
  assert.equal(maskKey(undefined), "");
});

test("descreve a mudanca de seguranca e aponta o que enfraquece o acesso", () => {
  const format = { money: (cents: number) => `R$ ${(cents / 100).toFixed(2)}`, idleLimit: idleLimitMinutes, idleLabel };
  const change = (before: SecuritySettingsValues, after: SecuritySettingsValues) => describeSecurityChange(before, after, format);
  assert.deepEqual(change({}, {}), { lines: [], weaker: false }, "sem mudanca");
  assert.deepEqual(change({ idleMinutes: 30 }, {}), { lines: [], weaker: false }, "padrao de 30 minutos e o mesmo que ausente");
  const stronger = change({}, { approvalLimit: 50_000, idleMinutes: 15, require2fa: true });
  assert.equal(stronger.weaker, false);
  assert.deepEqual(stronger.lines, ["aprovação do administrador: desligada → a partir de R$ 500.00", "bloqueio por inatividade: 30 minutos → 15 minutos", "verificação em duas etapas obrigatória: não → sim"]);
  assert.equal(change({ approvalLimit: 50_000 }, { approvalLimit: 0 }).weaker, true, "desligar a aprovacao enfraquece");
  assert.equal(change({ approvalLimit: 50_000 }, { approvalLimit: 90_000 }).weaker, true, "subir o limite enfraquece");
  assert.equal(change({ approvalLimit: 50_000 }, { approvalLimit: 20_000 }).weaker, false, "baixar o limite fortalece");
  assert.deepEqual(change({ approvalLimit: 50_000 }, { approvalLimit: 1 }), { lines: ["aprovação do administrador: a partir de R$ 500.00 → sempre (qualquer valor)"], weaker: false }, "sempre e a mais forte");
  assert.equal(change({ idleMinutes: 15 }, { idleMinutes: 0 }).weaker, true, "nunca encerrar enfraquece");
  assert.equal(change({ require2fa: true }, { require2fa: false }).weaker, true, "desligar as duas etapas enfraquece");
});