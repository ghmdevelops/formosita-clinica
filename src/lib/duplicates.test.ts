import assert from "node:assert/strict";
import { test } from "node:test";
import { duplicateGroups, findMatches, groupKey, phoneKey } from "./duplicates.ts";
import type { Client, WithId } from "./types.ts";

const client = (id: string, name: string, phone: string, createdAt = 1): WithId<Client> => ({ id, name, phone, createdAt });

test("phoneKey iguala formatos, pais e o nono digito", () => {
  assert.equal(phoneKey("(11) 98533-2879"), phoneKey("11985332879"));
  assert.equal(phoneKey("+55 11 98533-2879"), phoneKey("(11) 98533-2879"));
  assert.equal(phoneKey("(11) 8533-2879"), phoneKey("(11) 98533-2879"), "com e sem o 9 extra");
  assert.notEqual(phoneKey("(11) 98533-2879"), phoneKey("(21) 98533-2879"), "DDD diferente nao e o mesmo numero");
  assert.equal(phoneKey("123"), "", "curto demais nao compara");
});

test("findMatches avisa telefone igual e nome igual (sem acento nem caixa), ignorando a propria ficha", () => {
  const list = [client("a", "Ana Souza", "(11) 98533-2879"), client("b", "Maria Lima", "(21) 90000-0000"), client("c", "ANA  SOUZA", "(31) 91111-1111")];
  const found = findMatches({ name: "Ana Souza", phone: "11985332879" }, list);
  assert.deepEqual(
    found.map((item) => [item.client.id, item.reasons]),
    [
      ["a", ["telefone", "nome"]],
      ["c", ["nome"]],
    ],
  );
  assert.deepEqual(findMatches({ name: "Ana Souza", phone: "11985332879" }, list, "a").map((item) => item.client.id), ["c"]);
  assert.deepEqual(findMatches({ name: "Joana", phone: "11 90000-1111" }, list), []);
  assert.deepEqual(findMatches({ name: "Jo", phone: "" }, [client("x", "Jo", "")]), [], "nome muito curto e sem telefone nao casa");
});

test("duplicateGroups junta quem divide telefone ou nome e ordena da ficha mais antiga", () => {
  const groups = duplicateGroups([
    client("1", "Ana Souza", "(11) 98533-2879", 30),
    client("2", "Ana S.", "11985332879", 10),
    client("3", "ana souza", "(21) 97777-7777", 20),
    client("4", "Bia", "(31) 95555-5555", 5),
  ]);
  assert.equal(groups.length, 1);
  assert.deepEqual(groups[0].clients.map((item) => item.id), ["2", "3", "1"], "antiga primeiro; 2 e 1 por telefone, 3 e 1 por nome");
  assert.deepEqual(groups[0].reasons.sort(), ["nome", "telefone"]);
  assert.equal(groupKey(groups[0]), "1|2|3");
  assert.deepEqual(duplicateGroups([client("1", "Ana", "(11) 98533-2879"), client("2", "Bia", "(21) 97777-7777")]), []);
});
