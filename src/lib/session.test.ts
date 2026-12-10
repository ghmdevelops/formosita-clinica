import assert from "node:assert/strict";
import { test } from "node:test";
import { ago, describeDevice, maskIp, sessionState } from "./session.ts";

test("describeDevice reconhece navegador e sistema", () => {
  assert.equal(describeDevice("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"), "Chrome · Windows");
  assert.equal(describeDevice("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0"), "Edge · Windows");
  assert.equal(describeDevice("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1"), "Safari · iPhone");
  assert.equal(describeDevice("Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/131.0.0.0 Mobile Safari/537.36"), "Chrome · Android");
  assert.equal(describeDevice("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Gecko/20100101 Firefox/133.0"), "Firefox · macOS");
  assert.equal(describeDevice(""), "Navegador · sistema desconhecido");
});

test("maskIp esconde o final do endereco", () => {
  assert.equal(maskIp("189.12.34.56"), "189.12.34.x");
  assert.equal(maskIp("2804:14c:aa12:3456::1"), "2804:14c:aa12::");
  assert.equal(maskIp("nao-e-ip"), "");
  assert.equal(maskIp(""), "");
});

test("sessionState e ago", () => {
  const now = 1_000_000_000;
  assert.equal(sessionState({ lastSeenAt: now - 60_000 }, now), "ativa");
  assert.equal(sessionState({ lastSeenAt: now - 3 * 3_600_000 }, now), "ativa", "ate 24 h ainda conta como sessao aberta");
  assert.equal(sessionState({ lastSeenAt: now - 30 * 3_600_000 }, now), "inativa");
  assert.equal(sessionState({ lastSeenAt: now, revokedAt: now }, now), "encerrada");
  assert.equal(ago(now - 30_000, now), "agora");
  assert.equal(ago(now - 5 * 60_000, now), "há 5 min");
  assert.equal(ago(now - 3 * 3_600_000, now), "há 3 h");
  assert.equal(ago(now - 2 * 86_400_000, now), "há 2 dias");
});
