/**
 * Retornos: a volta que o cliente deve fazer depois de um procedimento. A regra vem do procedimento (em quantos dias voltar e
 * ate quando); a equipe acompanha, marca na agenda e registra com observacao quando o cliente nao consegue vir. Funcoes puras.
 */
import type { ClientReturn, Procedure, ReturnEvent } from "./types";

export const DEFAULT_RETURN_LIMIT_DAYS = 30;
const DAY_MS = 86_400_000;
const ISO = /^\d{4}-\d{2}-\d{2}$/;

/** "yyyy-MM-dd" mais N dias (em UTC: nao muda com horario de verao). */
export function addDaysIso(iso: string, days: number): string {
  const [year, month, day] = iso.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day) + days * DAY_MS).toISOString().slice(0, 10);
}

/** Dias de `from` ate `to` (negativo se `to` ja passou). */
export const daysBetween = (from: string, to: string): number => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS);

const br = (iso: string): string => iso.split("-").reverse().join("/");

export interface ReturnPlan {
  dueDate: string;
  limitDate: string;
  note?: string;
}

/** Aplica a regra do procedimento ao dia em que ele foi feito. Sem `returnDays` nao ha retorno. O prazo limite nunca e antes da data recomendada. */
export function returnPlan(procedure: Pick<Procedure, "returnDays" | "returnLimitDays" | "returnNote">, originDate: string): ReturnPlan | null {
  const days = Math.floor(procedure.returnDays ?? 0);
  if (!(days > 0) || !ISO.test(originDate)) return null;
  const limitDays = Math.max(days, Math.floor(procedure.returnLimitDays ?? DEFAULT_RETURN_LIMIT_DAYS));
  const note = procedure.returnNote?.trim();
  return { dueDate: addDaysIso(originDate, days), limitDate: addDaysIso(originDate, limitDays), ...(note ? { note } : {}) };
}

export type ReturnTone = "chegando" | "livre" | "ultimos" | "vencido" | "agendado" | "realizado" | "cancelado";

export interface ReturnState {
  tone: ReturnTone;
  label: string;
  /** Dias ate o prazo limite (negativo = ja passou). */
  daysToLimit: number;
}

/** Em que pe esta o retorno hoje (`today` = "yyyy-MM-dd"). */
export function returnState(ret: Pick<ClientReturn, "status" | "dueDate" | "limitDate" | "scheduledDate">, today: string): ReturnState {
  const daysToLimit = daysBetween(today, ret.limitDate);
  if (ret.status === "realizado") return { tone: "realizado", label: "Retorno realizado", daysToLimit };
  if (ret.status === "cancelado") return { tone: "cancelado", label: "Retorno cancelado", daysToLimit };
  if (ret.status === "agendado") return { tone: "agendado", label: `Agendado para ${br(ret.scheduledDate ?? ret.dueDate)}`, daysToLimit };
  if (daysToLimit < 0) return { tone: "vencido", label: `Prazo vencido há ${-daysToLimit} dia(s)`, daysToLimit };
  if (today < ret.dueDate) return { tone: "chegando", label: `Retorno a partir de ${br(ret.dueDate)}`, daysToLimit };
  if (daysToLimit <= 7) return { tone: "ultimos", label: daysToLimit === 0 ? "Último dia do prazo" : `Faltam ${daysToLimit} dia(s) para o prazo`, daysToLimit };
  return { tone: "livre", label: `Já pode voltar (prazo até ${br(ret.limitDate)})`, daysToLimit };
}

/**
 * Pede a atencao da equipe: retorno ainda sem data marcada que ja pode ser agendado (ou esta a poucos dias de poder) e cujo prazo
 * nao venceu ha mais de 30 dias (depois disso, e historico: a equipe encerra com a observacao).
 */
export function returnNeedsAttention(ret: Pick<ClientReturn, "status" | "dueDate" | "limitDate">, today: string, soonDays = 3): boolean {
  return ret.status === "pendente" && ret.dueDate <= addDaysIso(today, soonDays) && daysBetween(today, ret.limitDate) >= -30;
}

export interface ReturnContactInput {
  /** Observacao obrigatoria: o que aconteceu (ex.: "a cliente nao conseguiu vir por motivo de saude"). */
  note: string;
  /** Nova data recomendada para o retorno. */
  newDueDate?: string;
  /** Novo prazo limite (prorroga). */
  newLimitDate?: string;
}

export interface ReturnContactPlan {
  /** Mensagem de erro (em portugues) ou null. */
  error: string | null;
  /** Campos do retorno a atualizar. */
  patch: { dueDate?: string; limitDate?: string };
  /** Registros do historico a acrescentar (sem quem e quando: a acao completa). */
  events: Pick<ReturnEvent, "kind" | "note" | "date">[];
}

/** Valida e monta o que gravar quando a equipe registra um contato, remarca a data ou prorroga o prazo. */
export function planReturnContact(ret: Pick<ClientReturn, "dueDate" | "limitDate">, input: ReturnContactInput, today: string): ReturnContactPlan {
  const fail = (error: string): ReturnContactPlan => ({ error, patch: {}, events: [] });
  const note = input.note.trim();
  if (note.length < 3) return fail("Escreva a observação (pelo menos 3 letras): o que aconteceu e o que ficou combinado.");
  if (input.newDueDate && (!ISO.test(input.newDueDate) || input.newDueDate < today)) return fail("A nova data do retorno não pode ser no passado.");
  if (input.newLimitDate && (!ISO.test(input.newLimitDate) || input.newLimitDate <= ret.limitDate)) return fail(`O novo prazo precisa ser depois do prazo atual (${br(ret.limitDate)}).`);
  const limit = input.newLimitDate ?? ret.limitDate;
  if (input.newDueDate && input.newDueDate > limit) return fail(`A nova data passa do prazo limite (${br(limit)}). Prorrogue o prazo (com o adendo) ou escolha uma data até ele.`);

  const patch: ReturnContactPlan["patch"] = {};
  const events: ReturnContactPlan["events"] = [];
  if (input.newDueDate && input.newDueDate !== ret.dueDate) {
    patch.dueDate = input.newDueDate;
    events.push({ kind: "remarcado", date: input.newDueDate, note });
  }
  if (input.newLimitDate) {
    patch.limitDate = input.newLimitDate;
    events.push({ kind: "prorrogado", date: input.newLimitDate, note });
  }
  if (events.length === 0) events.push({ kind: "contato", note });
  return { error: null, patch, events };
}

/** Texto de um registro do historico, para a tela. */
export function returnEventText(event: Pick<ReturnEvent, "kind" | "note" | "date">): string {
  const date = event.date ? br(event.date) : "";
  const head: Record<ReturnEvent["kind"], string> = {
    criado: "Retorno previsto ao concluir o procedimento",
    agendado: `Retorno agendado${date ? ` para ${date}` : ""}`,
    contato: "Contato registrado",
    remarcado: `Nova data do retorno: ${date}`,
    prorrogado: `Prazo limite prorrogado até ${date}`,
    faltou: `Faltou ao retorno agendado${date ? ` de ${date}` : ""}`,
    realizado: "Retorno realizado",
    cancelado: "Retorno cancelado",
  };
  return `${head[event.kind]}${event.note ? `. ${event.note}` : ""}`;
}
