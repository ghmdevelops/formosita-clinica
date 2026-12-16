import assert from "node:assert/strict";
import { test } from "node:test";
import { AREAS, AREA_BY_KEY, SERVICE_AREAS, canAccess, describePermissionChange, hasManagement, isImplied, normalizePermissions, storedPermissions, type Permissions } from "./permissions.ts";

test("sem nenhuma liberacao salva, so o administrador tem tudo; os outros ficam com o basico e o apoio mantem so as Compras", () => {
  for (const area of AREAS) {
    assert.equal(canAccess(null, "admin", area.key), true, `admin: ${area.key}`);
    // O basico (Agenda, Extrato) vem ligado; o resto, so se o administrador liberar.
    for (const role of ["gerente", "recepcao", "profissional"] as const) assert.equal(canAccess(undefined, role, area.key), area.basic === true, `${role}: ${area.key}`);
    if (area.key !== "compras") assert.equal(canAccess(null, "apoio", area.key), false, `apoio: ${area.key}`);
  }
  assert.equal(canAccess(null, "apoio", "compras"), true, "compras e o basico do apoio");
  assert.equal(canAccess(null, "apoio", "clientes"), false);
  assert.equal(hasManagement(null, "gerente"), false);
  assert.equal(hasManagement(null, "admin"), true);
});

test("o basico (Agenda, Extrato) vem ligado e o administrador pode desligar por funcao", () => {
  const permissions: Permissions = { recepcao: { extrato: false }, profissional: { agenda: false, clientes: true } };
  assert.equal(canAccess(permissions, "recepcao", "extrato"), false);
  assert.equal(canAccess(permissions, "recepcao", "agenda"), true);
  assert.equal(canAccess(permissions, "profissional", "agenda"), false);
  assert.equal(canAccess(permissions, "profissional", "extrato"), true);
  assert.equal(canAccess(permissions, "gerente", "extrato"), true, "outra funcao nao herda o desligado");
  assert.equal(canAccess(permissions, "admin", "agenda"), true);
  // So o que foge do padrao e guardado: `false` no basico desligado; `true` (padrao) nao vai para o banco.
  assert.deepEqual(normalizePermissions({ recepcao: { extrato: false, agenda: true }, profissional: { agenda: false, clientes: true } }), { recepcao: { extrato: false }, profissional: { agenda: false, clientes: true } });
  assert.deepEqual(describePermissionChange(null, { recepcao: { extrato: false } }), ["Recepção: − Extrato de ganhos"]);
  assert.deepEqual(describePermissionChange({ recepcao: { extrato: false } }, {}), ["Recepção: + Extrato de ganhos"]);
});

test("a marca antiga 'atendimento' continua valendo para as quatro telas, que agora podem ser ligadas uma a uma", () => {
  const legacy: Permissions = { recepcao: { atendimento: true } };
  for (const key of SERVICE_AREAS) assert.equal(canAccess(legacy, "recepcao", key), true, key);
  assert.deepEqual(normalizePermissions(legacy), { recepcao: { chat: true, solicitacoes: true, espera: true, conversas: true } });
  assert.deepEqual(describePermissionChange(legacy, normalizePermissions(legacy)), [], "abrir a tela nao cria mudanca");
  // Com as quatro ligadas vai para o banco a marca antiga (as regras publicadas antes da divisao aceitam); com parte delas, as novas.
  assert.deepEqual(storedPermissions(normalizePermissions(legacy)), legacy);
  const partial: Permissions = { recepcao: { solicitacoes: true, conversas: true } };
  assert.deepEqual(storedPermissions(partial), partial);
  assert.equal(canAccess(partial, "recepcao", "solicitacoes"), true);
  assert.equal(canAccess(partial, "recepcao", "espera"), false);
  assert.deepEqual(describePermissionChange(legacy, partial), ["Recepção: − Agendar por chat, − Lista de espera"]);
});

test("excluir clientes e uma permissao propria, separada de ver os clientes", () => {
  assert.equal(canAccess({ recepcao: { clientes: true } }, "recepcao", "excluirClientes"), false);
  assert.equal(canAccess({ recepcao: { clientes: true, excluirClientes: true } }, "recepcao", "excluirClientes"), true);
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
