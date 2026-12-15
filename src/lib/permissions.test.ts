import assert from "node:assert/strict";
import { test } from "node:test";
import { AREAS, AREA_BY_KEY, canAccess, describePermissionChange, hasManagement, isImplied, normalizePermissions, type Permissions } from "./permissions.ts";

test("sem nenhuma liberacao salva, so o administrador tem acesso; o apoio mantem so as Compras", () => {
  for (const area of AREAS) {
    assert.equal(canAccess(null, "admin", area.key), true, `admin: ${area.key}`);
    for (const role of ["gerente", "recepcao", "profissional"] as const) assert.equal(canAccess(undefined, role, area.key), false, `${role}: ${area.key}`);
  }
  assert.equal(canAccess(null, "apoio", "compras"), true, "compras e o basico do apoio");
  assert.equal(canAccess(null, "apoio", "clientes"), false);
  assert.equal(hasManagement(null, "gerente"), false);
  assert.equal(hasManagement(null, "admin"), true);
});

test("a funcao so acessa o que o administrador liberou, e as areas de gestao pedem a Gestao ligada", () => {
  const permissions: Permissions = { recepcao: { clientes: true, pagamentos: true, financeiro: true }, gerente: { gestao: true, financeiro: true, contas: true } };
  assert.equal(canAccess(permissions, "recepcao", "clientes"), true);
  assert.equal(canAccess(permissions, "recepcao", "pagamentos"), true);
  assert.equal(canAccess(permissions, "recepcao", "estoque"), false, "nao liberado");
  assert.equal(canAccess(permissions, "recepcao", "financeiro"), false, "gestao desligada: a marca de financeiro nao vale");
  assert.equal(hasManagement(permissions, "recepcao"), false);
  assert.equal(canAccess(permissions, "gerente", "financeiro"), true);
  assert.equal(canAccess(permissions, "gerente", "contas"), true);
  assert.equal(canAccess(permissions, "gerente", "folha"), false, "gestao ligada nao libera tudo: cada area e marcada");
  assert.equal(hasManagement(permissions, "gerente"), true);
  assert.equal(canAccess(permissions, "profissional", "clientes"), false, "outra funcao nao herda");
});

test("o apoio so recebe as areas que o banco deixa ele ler e nunca a gestao", () => {
  const permissions: Permissions = { apoio: { gestao: true, clientes: true, estoque: true, compras: false, financeiro: true } };
  assert.equal(canAccess(permissions, "apoio", "clientes"), false);
  assert.equal(canAccess(permissions, "apoio", "estoque"), false);
  assert.equal(canAccess(permissions, "apoio", "financeiro"), false);
  assert.equal(canAccess(permissions, "apoio", "compras"), true, "compras nunca sai do apoio");
  assert.equal(hasManagement(permissions, "apoio"), false);
  assert.ok(AREA_BY_KEY.compras.support && !AREA_BY_KEY.clientes.support);
});

test("normalizar deixa a escolha coerente e guarda so o que esta ligado", () => {
  const out = normalizePermissions({
    gerente: { gestao: true, financeiro: true, clientes: false },
    recepcao: { financeiro: true, clientes: true },
    apoio: { gestao: true, compras: true, clientes: true },
    profissional: {},
  });
  assert.deepEqual(out, { gerente: { gestao: true, financeiro: true }, recepcao: { clientes: true }, apoio: { compras: true } });
});

test("descreve o que mudou, por funcao, para a auditoria", () => {
  const before: Permissions = { recepcao: { clientes: true } };
  assert.deepEqual(describePermissionChange(before, { recepcao: { clientes: true, pagamentos: true }, gerente: { gestao: true, contas: true } }), [
    "Gerente: + Gestão, + Contas da empresa",
    "Recepção: + Pagamentos e caixa do dia",
  ]);
  assert.deepEqual(describePermissionChange(before, {}), ["Recepção: − Clientes"]);
  assert.deepEqual(describePermissionChange(before, before), []);
  assert.deepEqual(describePermissionChange(null, { profissional: { saude: true } }), ["Profissional: + Dados de saúde na ficha"]);
});

test("quem pede aprovacao ve a resposta: Pedidos de aprovacao vem junto com Pagamentos e com a Gestao", () => {
  assert.equal(canAccess({ recepcao: { pagamentos: true } }, "recepcao", "aprovacoes"), true, "recebe pagamento -> pede estorno -> ve a resposta");
  assert.equal(canAccess({ gerente: { gestao: true } }, "gerente", "aprovacoes"), true);
  assert.equal(canAccess({ recepcao: { clientes: true } }, "recepcao", "aprovacoes"), false, "sem pagamentos nem gestao, so se o administrador marcar");
  assert.equal(canAccess({ recepcao: { aprovacoes: true } }, "recepcao", "aprovacoes"), true);
  assert.equal(isImplied({ recepcao: { pagamentos: true } }, "recepcao", "aprovacoes"), true);
  assert.equal(isImplied({ recepcao: { pagamentos: true } }, "recepcao", "pagamentos"), false, "so a area de aprovacoes e derivada");
  assert.equal(isImplied({ apoio: { gestao: true, pagamentos: true } as never }, "apoio", "aprovacoes"), false, "apoio nunca");
  assert.equal(canAccess({ profissional: { pagamentos: true } }, "gerente", "aprovacoes"), false, "outra funcao nao herda");
});
