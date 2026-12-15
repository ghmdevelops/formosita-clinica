/** Pecas de seguranca dos pagamentos que nao dependem do banco: impressao digital (SHA-256) e mascara de chaves. */
import type { Transaction, WithId } from "./types";

/** SHA-256 em hexadecimal (64 caracteres). Usa a Web Crypto, presente nos navegadores (HTTPS) e no Node. */
export async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

/**
 * Impressao digital do livro-caixa de um mes: se qualquer lancamento (valor, data, tipo ou situacao) mudar depois do fechamento,
 * o resultado muda. Independe da ordem em que os lancamentos chegam.
 */
export async function ledgerDigest(transactions: Pick<WithId<Transaction>, "id" | "type" | "amount" | "date" | "status">[]): Promise<string> {
  const lines = [...transactions].sort((a, b) => a.id.localeCompare(b.id)).map((item) => `${item.id}|${item.type}|${item.amount}|${item.date}|${item.status}`);
  return sha256Hex(lines.join("\n"));
}

/** Esconde o meio de uma chave (Pix, e-mail, telefone) para mostrar em avisos sem expor tudo: "cl••••.com". */
export function maskKey(key: string | undefined | null): string {
  const value = (key ?? "").trim();
  if (!value) return "";
  if (value.length <= 6) return "••••";
  return `${value.slice(0, 2)}••••${value.slice(-4)}`;
}

export interface SecuritySettingsValues {
  approvalLimit?: number;
  idleMinutes?: number;
  require2fa?: boolean;
}

/** Formatadores injetados (dinheiro e os minutos de inatividade) para esta funcao nao depender de outros modulos. */
export interface SecurityFormat {
  money: (cents: number) => string;
  idleLimit: (setting?: number) => number;
  idleLabel: (minutes: number) => string;
}

/** O que mudou nas configuracoes de seguranca, em frases, e se alguma delas deixa o acesso MENOS protegido (vai para a auditoria e para o aviso). */
export function describeSecurityChange(before: SecuritySettingsValues, after: SecuritySettingsValues, { money, idleLimit, idleLabel }: SecurityFormat): { lines: string[]; weaker: boolean } {
  const lines: string[] = [];
  let weaker = false;
  const limit = (value: number) => (value <= 0 ? "desligada" : value === 1 ? "sempre (qualquer valor)" : `a partir de ${money(value)}`);
  const beforeLimit = before.approvalLimit ?? 0;
  const afterLimit = after.approvalLimit ?? 0;
  if (beforeLimit !== afterLimit) {
    lines.push(`aprovação do administrador: ${limit(beforeLimit)} → ${limit(afterLimit)}`);
    if (!afterLimit || (beforeLimit > 0 && afterLimit > beforeLimit)) weaker = true;
  }
  const beforeIdle = idleLimit(before.idleMinutes);
  const afterIdle = idleLimit(after.idleMinutes);
  if (beforeIdle !== afterIdle) {
    lines.push(`bloqueio por inatividade: ${idleLabel(beforeIdle)} → ${idleLabel(afterIdle)}`);
    if (!afterIdle || (beforeIdle > 0 && afterIdle > beforeIdle)) weaker = true;
  }
  const beforeTwo = before.require2fa === true;
  const afterTwo = after.require2fa === true;
  if (beforeTwo !== afterTwo) {
    lines.push(`verificação em duas etapas obrigatória: ${beforeTwo ? "sim" : "não"} → ${afterTwo ? "sim" : "não"}`);
    if (!afterTwo) weaker = true;
  }
  return { lines, weaker };
}
