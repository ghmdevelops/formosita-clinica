import assert from "node:assert/strict";
import { test } from "node:test";
import { buildDate, canRecoverFromStaleChunk, holdUpdates, isStaleChunkError } from "./app-update.ts";

test("o carimbo da versao comeca com a data e a hora (UTC) do build", () => {
  assert.equal(buildDate("20261216182313-local")?.toISOString(), "2026-12-16T18:23:13.000Z");
  assert.equal(buildDate("20270102030405-a1b2c3d4")?.toISOString(), "2027-01-02T03:04:05.000Z");
  assert.equal(buildDate("dev"), null);
  assert.equal(buildDate(""), null);
});

test("segurar a atualizacao devolve a funcao que solta (chamar duas vezes nao tem efeito)", () => {
  const release = holdUpdates();
  assert.equal(typeof release, "function");
  release();
  release();
});

test("reconhece a falha ao baixar um pedaco da versao antiga do site", () => {
  const chunk = Object.assign(new Error("Loading chunk 123 failed.\n(error: https://site/_next/static/chunks/123.js)"), { name: "ChunkLoadError" });
  assert.equal(isStaleChunkError(chunk), true);
  assert.equal(isStaleChunkError(new Error("Loading CSS chunk app-layout failed")), true);
  assert.equal(isStaleChunkError(new Error("Failed to load chunk /_next/static/chunks/abc.js from module 42")), true, "Turbopack");
  assert.equal(isStaleChunkError(new TypeError("Failed to fetch dynamically imported module: https://site/_next/static/chunks/x.js")), true, "Chrome");
  assert.equal(isStaleChunkError(new TypeError("error loading dynamically imported module")), true, "Firefox");
  assert.equal(isStaleChunkError(new TypeError("Importing a module script failed.")), true, "Safari");
  assert.equal(isStaleChunkError("ChunkLoadError: Loading chunk 7 failed"), true, "so o texto");
});

test("outros erros nao recarregam a tela", () => {
  assert.equal(isStaleChunkError(new Error("Cannot read properties of undefined (reading 'name')")), false);
  assert.equal(isStaleChunkError(new TypeError("Failed to fetch")), false, "internet caiu: nao e versao antiga");
  assert.equal(isStaleChunkError(null), false);
  assert.equal(isStaleChunkError(undefined), false);
  assert.equal(isStaleChunkError({ message: 42 }), false);
  // Fora do navegador nao ha o que recarregar.
  assert.equal(canRecoverFromStaleChunk(new Error("Loading chunk 1 failed")), false);
});
