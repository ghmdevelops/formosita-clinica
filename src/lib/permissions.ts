/**
 * Permissoes por funcao: o administrador define, em Configuracoes, o que cada funcao (gerente, recepcao, profissional, apoio) pode
 * acessar alem do basico. Quem tem a mesma funcao segue igual. O administrador sempre acessa tudo. Funcoes puras; o banco reforca as
 * travas de gestao (dinheiro, estoque, procedimentos, configuracoes) e a de dados de saude (database.rules.json).
 *
 * O BASICO (sempre liberado): Inicio, Agenda, Extrato, Avisos, Pendencias e Meu perfil. O acesso "apoio" tem so Inicio, Avisos,
 * Pendencias, Compras e Meu perfil. Sem nenhuma liberacao salva, todos os nao-administradores ficam so com o basico.
 */
import type { Role } from "./types";

export type ConfigurableRole = Exclude<Role, "admin">;
export const CONFIGURABLE_ROLES: ConfigurableRole[] = ["gerente", "recepcao", "profissional", "apoio"];
export const ROLE_NAME: Record<ConfigurableRole, string> = { gerente: "Gerente", recepcao: "Recepção", profissional: "Profissional", apoio: "Apoio" };

export type AreaKey =
  | "balcao"
  | "atendimento"
  | "retornos"
  | "orcamentos"
  | "clientes"
  | "saude"
  | "pacotes"
  | "relacionamento"
  | "pagamentos"
  | "aprovacoes"
  | "estoque"
  | "compras"
  | "fornecedores"
  | "financeiro"
  | "contas"
  | "folha"
  | "procedimentos"
  | "avaliacoes"
  | "integridade"
  | "lixeira"
  | "configuracoes";

export interface AreaInfo {
  key: AreaKey;
  label: string;
  help: string;
  group: string;
  /** Area de gestao: so vale com a "Gestao" ligada para a funcao (o banco libera o dinheiro, o estoque e as configuracoes). */
  management?: boolean;
  /** Pode ser liberada ao acesso "apoio" (que nao le clientes nem pedidos no banco). */
  support?: boolean;
}

export const AREAS: AreaInfo[] = [
  { key: "balcao", label: "Balcão da recepção", help: "Chegadas, fila de espera e rotina do dia.", group: "Atendimento" },
  { key: "atendimento", label: "Solicitações, espera, conversas e agendar por chat", help: "Pedidos de horário do site, lista de espera, conversas com clientes e o assistente de agendamento.", group: "Atendimento" },
  { key: "retornos", label: "Retornos", help: "Quem precisa voltar depois de um procedimento.", group: "Atendimento" },
  { key: "orcamentos", label: "Orçamentos", help: "Propostas com validade e link para o cliente aprovar.", group: "Atendimento" },
  { key: "clientes", label: "Clientes", help: "Lista e ficha de contato, histórico e termos assinados (sem os dados de saúde).", group: "Clientes" },
  { key: "saude", label: "Dados de saúde na ficha", help: "Alergias, medicamentos, condições e anamnese do cliente. É dado sensível (LGPD): libere só a quem atende.", group: "Clientes" },
  { key: "pacotes", label: "Pacotes e sessões", help: "Venda de pacotes e saldo de sessões.", group: "Clientes" },
  { key: "relacionamento", label: "Relacionamento", help: "Aniversariantes e clientes sumidos, com mensagem pronta.", group: "Clientes" },
  { key: "pagamentos", label: "Pagamentos e caixa do dia", help: "Receber, abrir e fechar o caixa, sangria e suprimento.", group: "Dinheiro" },
  { key: "aprovacoes", label: "Pedidos de aprovação", help: "Ver os próprios pedidos ao administrador e a resposta (ok ou o motivo). Já vem junto com Pagamentos e com a Gestão.", group: "Dinheiro" },
  { key: "estoque", label: "Estoque", help: "Saldo, entradas e saídas dos produtos.", group: "Estoque e compras" },
  { key: "compras", label: "Compras de material", help: "Solicitar compras com justificativa.", group: "Estoque e compras", support: true },
  { key: "fornecedores", label: "Fornecedores", help: "Contatos, compras feitas e histórico de preços pagos a cada fornecedor.", group: "Estoque e compras", management: true },
  { key: "financeiro", label: "Financeiro e inadimplências", help: "Receitas, despesas, fluxo de caixa, fechamento do mês e quem está devendo.", group: "Gestão", management: true },
  { key: "contas", label: "Contas da empresa", help: "Luz, água, aluguel, salários e outras contas.", group: "Gestão", management: true },
  { key: "folha", label: "Pagamento e salários da equipe", help: "Salário, comissões e descontos de cada pessoa.", group: "Gestão", management: true },
  { key: "procedimentos", label: "Procedimentos e preços", help: "Cadastro dos procedimentos, preços, retorno e termo.", group: "Gestão", management: true },
  { key: "avaliacoes", label: "Avaliações dos clientes", help: "Notas e comentários.", group: "Gestão", management: true },
  { key: "integridade", label: "Integridade", help: "Alertas de diferenças e fraudes.", group: "Gestão", management: true },
  { key: "lixeira", label: "Lixeira", help: "Restaurar o que foi excluído.", group: "Gestão", management: true },
  { key: "configuracoes", label: "Configurações da clínica", help: "Horário, Pix, taxas e segurança (a segurança e o termo seguem só do administrador).", group: "Gestão", management: true },
];

export const AREA_BY_KEY = Object.fromEntries(AREAS.map((area) => [area.key, area])) as Record<AreaKey, AreaInfo>;
export const AREA_GROUPS = [...new Set(AREAS.map((area) => area.group))];

/** O que uma funcao liberou: `gestao` (controles de gestao) e as areas marcadas. So valores verdadeiros sao guardados. */
export type RolePermissions = { gestao?: boolean } & Partial<Record<AreaKey, boolean>>;
export type Permissions = Partial<Record<ConfigurableRole, RolePermissions>>;

const isConfigurable = (role: Role): role is ConfigurableRole => role !== "admin";

/** A funcao tem os controles de gestao (aprovar compras, estornar, ajustar estoque...)? O administrador sempre tem; o apoio nunca. */
export function hasManagement(permissions: Permissions | null | undefined, role: Role): boolean {
  if (role === "admin") return true;
  return role !== "apoio" && permissions?.[role]?.gestao === true;
}

/**
 * Area que vem junto com outra, sem precisar marcar: quem pede aprovacao ao administrador (estorno, sangria, pagar conta) precisa
 * ver a resposta, entao "Pedidos de aprovacao" acompanha a Gestao e Pagamentos.
 */
export function isImplied(permissions: Permissions | null | undefined, role: Role, area: AreaKey): boolean {
  if (area !== "aprovacoes" || role === "admin" || role === "apoio") return false;
  return permissions?.[role]?.gestao === true || permissions?.[role]?.pagamentos === true;
}

/** A funcao pode abrir esta area? O administrador sempre pode. As areas de gestao pedem a "Gestao" ligada; o apoio so recebe as marcadas como `support`. */
export function canAccess(permissions: Permissions | null | undefined, role: Role, area: AreaKey): boolean {
  if (role === "admin") return true;
  if (!isConfigurable(role)) return false;
  const info = AREA_BY_KEY[area];
  if (role === "apoio") return info.support === true && (area === "compras" || permissions?.apoio?.[area] === true);
  if (isImplied(permissions, role, area)) return true;
  if (permissions?.[role]?.[area] !== true) return false;
  return !info.management || hasManagement(permissions, role);
}

/** Deixa a escolha coerente: sem "Gestao" nao ha area de gestao, e o apoio so guarda o que pode ter. Guarda so o que esta ligado. */
export function normalizePermissions(input: Permissions): Permissions {
  const out: Permissions = {};
  for (const role of CONFIGURABLE_ROLES) {
    const source = input[role] ?? {};
    const gestao = role !== "apoio" && source.gestao === true;
    const next: RolePermissions = {};
    if (gestao) next.gestao = true;
    for (const area of AREAS) {
      if (source[area.key] !== true) continue;
      if (role === "apoio" && !area.support) continue;
      if (area.management && !gestao) continue;
      next[area.key] = true;
    }
    if (Object.keys(next).length) out[role] = next;
  }
  return out;
}

/** Linhas para a auditoria e o aviso aos outros administradores: o que mudou em cada funcao. Vazio = nada mudou. */
export function describePermissionChange(before: Permissions | null | undefined, after: Permissions): string[] {
  const a = normalizePermissions(before ?? {});
  const b = normalizePermissions(after);
  const lines: string[] = [];
  for (const role of CONFIGURABLE_ROLES) {
    const keys: (AreaKey | "gestao")[] = ["gestao", ...AREAS.map((area) => area.key)];
    const name = (key: AreaKey | "gestao") => (key === "gestao" ? "Gestão" : AREA_BY_KEY[key].label);
    const added = keys.filter((key) => b[role]?.[key] === true && a[role]?.[key] !== true).map(name);
    const removed = keys.filter((key) => a[role]?.[key] === true && b[role]?.[key] !== true).map(name);
    if (added.length || removed.length) lines.push(`${ROLE_NAME[role]}: ${[...added.map((label) => `+ ${label}`), ...removed.map((label) => `− ${label}`)].join(", ")}`);
  }
  return lines;
}
