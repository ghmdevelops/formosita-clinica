import assert from "node:assert/strict";
import { test } from "node:test";
import { PASSWORD_MIN, passwordScore, suggestEmail } from "./signup-checks.ts";

test("forca da senha: curta ou obvia e fraca; tamanho e variedade sobem a nota", () => {
  assert.equal(passwordScore(""), 0);
  assert.equal(passwordScore("abc"), 1, "curta");
  assert.equal(passwordScore("a".repeat(PASSWORD_MIN - 1) ), 1);
  for (const weak of ["12345678", "aaaaaaaa", "senha1234", "password1", "qwertyuiop", "87654321"]) assert.equal(passwordScore(weak), 1, weak);
  assert.equal(passwordScore("abcdefghij"), 1, "sequencia obvia");
  assert.equal(passwordScore("florverde"), 1, "so letras minusculas");
  assert.equal(passwordScore("florverde7"), 2, "letras e numeros");
  assert.equal(passwordScore("FlorVerde7"), 3, "maiusculas, minusculas e numeros");
  assert.equal(passwordScore("FlorVerde7!"), 4, "com simbolo");
  assert.equal(passwordScore("flor verde no jardim"), 4, "frase longa");
});

test("sugestao de e-mail: corrige so o dominio digitado errado", () => {
  assert.equal(suggestEmail("maria@gmial.com"), "maria@gmail.com");
  assert.equal(suggestEmail("  Maria.Silva@HOTMAIL.CON "), "Maria.Silva@hotmail.com");
  assert.equal(suggestEmail("joao@gmail.com.br"), "joao@gmail.com");
  assert.equal(suggestEmail("ana@yahoo.com.b"), "ana@yahoo.com.br");
  assert.equal(suggestEmail("maria@gmail.com"), null, "certo: nada a sugerir");
  assert.equal(suggestEmail("maria@empresa.com.br"), null, "dominio desconhecido nao e erro");
  assert.equal(suggestEmail("maria"), null);
  assert.equal(suggestEmail("@gmial.com"), null, "sem a parte antes do @");
  assert.equal(suggestEmail(""), null);
});
