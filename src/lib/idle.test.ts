import assert from "node:assert/strict";
import { test } from "node:test";
import { IDLE_DEFAULT_MINUTES, idleLabel, idleLimitMinutes, idleState } from "./idle.ts";

const MIN = 60_000;

test("padrao de 30 minutos quando a clinica nao configurou; zero desliga", () => {
  assert.equal(idleLimitMinutes(undefined), IDLE_DEFAULT_MINUTES);
  assert.equal(idleLimitMinutes(15), 15);
  assert.equal(idleLimitMinutes(0), 0);
  assert.equal(idleLimitMinutes(-3), IDLE_DEFAULT_MINUTES);
});

test("ativo, aviso nos ultimos 60 segundos e expirado", () => {
  const last = 1_000_000;
  assert.deepEqual(idleState(last + 10 * MIN, last, 30), { status: "ativo" });
  assert.deepEqual(idleState(last + 29 * MIN - 1, last, 30), { status: "ativo" });
  assert.deepEqual(idleState(last + 29 * MIN, last, 30), { status: "aviso", secondsLeft: 60 });
  assert.deepEqual(idleState(last + 29 * MIN + 30_000, last, 30), { status: "aviso", secondsLeft: 30 });
  assert.deepEqual(idleState(last + 30 * MIN, last, 30), { status: "expirado" });
  assert.deepEqual(idleState(last + 5 * 60 * MIN, last, 30), { status: "expirado" }, "computador que dormiu");
  assert.deepEqual(idleState(last + 999 * MIN, last, 0), { status: "ativo" }, "desligado");
});

test("relogio adiantado nao derruba a sessao e limite curto nao avisa o tempo todo", () => {
  assert.deepEqual(idleState(1_000, 5_000_000, 30), { status: "ativo" }, "ultima atividade no futuro");
  assert.deepEqual(idleState(0, 0, 1), { status: "ativo" }, "1 minuto: no inicio ainda esta ativo");
  assert.deepEqual(idleState(31_000, 0, 1), { status: "aviso", secondsLeft: 29 }, "1 minuto: avisa so na segunda metade");
});

test("rotulos", () => {
  assert.equal(idleLabel(0), "Nunca");
  assert.equal(idleLabel(15), "15 minutos");
  assert.equal(idleLabel(60), "1 hora");
  assert.equal(idleLabel(120), "2 horas");
});
