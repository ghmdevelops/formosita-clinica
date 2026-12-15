/**
 * Aprovacao do administrador: regras de quem precisa de aprovacao, quem decide e quem conclui. So o ADMINISTRADOR aprova ou
 * recusa; os demais pedem e recebem a resposta (ok, ou o motivo). Funcoes puras; quem de fato impede a fraude sao as regras do
 * banco (database.rules.json), que conferem o pedido aprovado em cada gravacao.
 */
import type { Approval, ApprovalType, Role, WithId } from "./types";

export const APPROVAL_LABEL: Record<ApprovalType, string> = { estorno: "Estorno", despesa: "Pagamento", sangria: "Sangria" };

/** Depois de aprovado, o pedido vale por 48 horas (as regras do banco tambem conferem). */
export const APPROVAL_VALID_MS = 48 * 60 * 60 * 1000;

/** Pede aprovacao do administrador? So com o limite ligado, a partir dele, e so para quem nao e administrador. */
export function approvalNeeded(limit: number | undefined, role: Role, amount: number): boolean {
  return !!limit && limit > 0 && role !== "admin" && amount >= limit;
}

export function approvalExpiresAt(approval: Pick<Approval, "decidedAt">): number | undefined {
  return typeof approval.decidedAt === "number" ? approval.decidedAt + APPROVAL_VALID_MS : undefined;
}

/** Aprovado e ainda dentro do prazo. */
export function approvalUsable(approval: Pick<Approval, "status" | "decidedAt">, now: number): boolean {
  const until = approvalExpiresAt(approval);
  return approval.status === "aprovado" && until !== undefined && now <= until;
}

/** Decide so o administrador (`isApprover`), e nunca o proprio pedido. */
export function canDecide(approval: Pick<Approval, "status" | "requestedBy">, uid: string, isApprover: boolean): boolean {
  return isApprover && approval.status === "pendente" && approval.requestedBy !== uid;
}

/** Conclui o pedido aprovado quem pediu; no estorno, o administrador tambem (quem pediu pode nem ter acesso para estornar). */
export function canExecute(approval: Pick<Approval, "status" | "decidedAt" | "requestedBy" | "type">, uid: string, isApprover: boolean, now: number): boolean {
  return approvalUsable(approval, now) && (approval.requestedBy === uid || (isApprover && approval.type === "estorno"));
}

export interface ApprovalGroups {
  /** Para o administrador decidir (pedidos de outras pessoas). */
  toDecide: WithId<Approval>[];
  /** Aprovados e prontos para concluir por mim. */
  toRun: WithId<Approval>[];
  /** Meus pedidos ainda em aberto (pendentes ou aprovados). */
  mine: WithId<Approval>[];
  /** Encerrados: recusados, cancelados, usados, ou aprovados que perderam a validade. */
  history: WithId<Approval>[];
}

export function groupApprovals(list: WithId<Approval>[], uid: string, isApprover: boolean, now: number): ApprovalGroups {
  // So o administrador enxerga todos os pedidos; os demais veem so os proprios (e a resposta do administrador).
  const sorted = list.filter((item) => isApprover || item.requestedBy === uid).sort((a, b) => b.requestedAt - a.requestedAt);
  const groups: ApprovalGroups = { toDecide: [], toRun: [], mine: [], history: [] };
  for (const item of sorted) {
    const open = item.status === "pendente" || approvalUsable(item, now);
    if (!open) groups.history.push(item);
    else if (canDecide(item, uid, isApprover)) groups.toDecide.push(item);
    else if (canExecute(item, uid, isApprover, now)) groups.toRun.push(item);
    if (open && item.requestedBy === uid && !groups.toRun.includes(item)) groups.mine.push(item);
  }
  return groups;
}

/** Pedido ainda em aberto para este alvo (evita pedir duas vezes a mesma coisa). */
export function openApprovalFor(list: WithId<Approval>[], type: ApprovalType, targetId: string, now: number): WithId<Approval> | undefined {
  return list.find((item) => item.type === type && item.targetId === targetId && (item.status === "pendente" || approvalUsable(item, now)));
}

const STATUS_TEXT: Record<Approval["status"], string> = {
  pendente: "Aguardando o administrador",
  aprovado: "Aprovado, falta concluir",
  recusado: "Recusado pelo administrador",
  cancelado: "Cancelado por quem pediu",
  usado: "Concluído",
};

export function approvalStatusText(approval: Pick<Approval, "status" | "decidedAt">, now: number): string {
  if (approval.status === "aprovado" && !approvalUsable(approval, now)) return "Aprovado, mas venceu (48 horas)";
  return STATUS_TEXT[approval.status];
}

const brDate = (iso: string) => iso.split("-").reverse().join("/");
const METHOD_TEXT: Record<string, string> = { pix: "Pix", credito: "cartão de crédito", debito: "cartão de débito", dinheiro: "dinheiro" };

/** O que acontece quando o pedido for concluido, em uma frase (para quem aprova ler). */
export function approvalDetail(approval: Pick<Approval, "type" | "reason" | "payload">): string {
  const p = approval.payload ?? {};
  const text = (key: string) => (typeof p[key] === "string" ? (p[key] as string) : "");
  const method = METHOD_TEXT[text("method")];
  if (approval.type === "sangria") return `Retirar da gaveta do caixa${text("date") ? ` de ${brDate(text("date"))}` : ""}${approval.reason ? `. Motivo: ${approval.reason}` : ""}`;
  if (approval.type === "estorno") return `${text("via") === "conta" ? "Desfazer o pagamento da conta e estornar a despesa" : "Estornar o lançamento"}${approval.reason ? `. Motivo: ${approval.reason}` : ""}`;
  switch (text("kind")) {
    case "conta":
      return `Pagar a conta${text("paidDate") ? ` em ${brDate(text("paidDate"))}` : ""}${method ? ` (${method})` : ""}${text("note") ? `. ${text("note")}` : ""}`;
    case "lancamento":
      return `Lançar a despesa${text("category") ? ` em ${text("category")}` : ""}${text("date") ? ` com data de ${brDate(text("date"))}` : ""}${method ? ` (${method})` : ""}`;
    case "quitar":
      return "Marcar a despesa a pagar como paga";
    case "compra":
      return "Receber a compra no estoque e lançar a despesa";
    default:
      return approval.reason ?? "";
  }
}

/** Pedido em aberto para pagar esta conta neste mes (evita pedir duas vezes). */
export function openBillApproval(list: WithId<Approval>[], billId: string, month: string, now: number): WithId<Approval> | undefined {
  return list.find((item) => item.type === "despesa" && item.payload?.kind === "conta" && item.payload.billId === billId && item.payload.month === month && (item.status === "pendente" || approvalUsable(item, now)));
}

/** Pedido em aberto para receber esta compra (evita pedir duas vezes). */
export function openPurchaseApproval(list: WithId<Approval>[], purchaseId: string, now: number): WithId<Approval> | undefined {
  return list.find((item) => item.type === "despesa" && item.payload?.kind === "compra" && item.payload.purchaseId === purchaseId && (item.status === "pendente" || approvalUsable(item, now)));
}

/** Como a aprovacao do administrador esta ligada: desligada, a partir de um valor, ou sempre (qualquer valor = limite de R$ 0,01). */
export type ApprovalMode = "off" | "value" | "always";

export const approvalMode = (limit: number | undefined): ApprovalMode => (!limit || limit <= 0 ? "off" : limit === 1 ? "always" : "value");

/** Limite (centavos) a gravar para o modo escolhido. No modo "valor" o minimo e R$ 0,02 (R$ 0,01 e o "sempre"). */
export const approvalLimitFor = (mode: ApprovalMode, value: number): number => (mode === "off" ? 0 : mode === "always" ? 1 : value);
