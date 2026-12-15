/**
 * Pagamento e salarios da equipe: salario base do mes (a conta "Salario" ligada a pessoa em Contas da empresa), comissoes dos
 * atendimentos concluidos, descontos lancados e o liquido. Funcoes puras; valores em centavos.
 */
import type { BillOccurrence } from "./bills";
import type { Appointment, Bill, Member, PaymentMethod, SalaryDiscount, WithId } from "./types";

export interface PayrollRow {
  member: WithId<Member>;
  /** Conta do salario neste mes (se a pessoa tem). */
  occurrence?: BillOccurrence;
  /** Salario base do mes. */
  base: number;
  /** Comissoes dos atendimentos concluidos no mes. */
  commission: number;
  /** Descontos ativos do mes. */
  discounts: WithId<SalaryDiscount>[];
  discountTotal: number;
  /** Descontos que a pessoa ainda nao marcou como "estou ciente". */
  unacknowledged: number;
  /** base + comissao - descontos, nunca abaixo de zero. */
  net: number;
}

export function payrollRows(params: {
  members: WithId<Member>[];
  /** Ocorrencias das contas do mes (billOccurrences). So as de categoria "salario" com pessoa contam. */
  occurrences: BillOccurrence[];
  appointments: Pick<Appointment, "professionalId" | "status" | "commission">[];
  discounts: WithId<SalaryDiscount>[];
  month: string;
}): PayrollRow[] {
  return params.members
    .map((member) => {
      const occurrence = params.occurrences.find((item) => item.bill.category === "salario" && item.bill.memberId === member.id && item.month === params.month);
      const base = occurrence?.amount ?? 0;
      const commission = params.appointments.filter((item) => item.professionalId === member.id && item.status === "concluido").reduce((sum, item) => sum + (item.commission ?? 0), 0);
      const discounts = params.discounts.filter((item) => item.memberId === member.id && item.month === params.month && item.status === "ativo").sort((a, b) => a.createdAt - b.createdAt);
      const discountTotal = discounts.reduce((sum, item) => sum + item.amount, 0);
      return { member, occurrence, base, commission, discounts, discountTotal, unacknowledged: discounts.filter((item) => !item.ackAt).length, net: Math.max(0, base + commission - discountTotal) };
    })
    .filter((row) => row.member.active || row.base || row.commission || row.discountTotal)
    .sort((a, b) => a.member.name.localeCompare(b.member.name, "pt-BR"));
}

export function payrollTotals(rows: PayrollRow[]) {
  return rows.reduce(
    (total, row) => ({ base: total.base + row.base, commission: total.commission + row.commission, discounts: total.discounts + row.discountTotal, net: total.net + row.net }),
    { base: 0, commission: 0, discounts: 0, net: 0 },
  );
}

/** Descontos de uma pessoa em todos os meses (para o extrato dela), do mais novo para o mais antigo. */
export function discountsOf(discounts: WithId<SalaryDiscount>[], memberId: string): WithId<SalaryDiscount>[] {
  return discounts.filter((item) => item.memberId === memberId).sort((a, b) => b.createdAt - a.createdAt);
}

/* ------------------------------- Salario base da pessoa (conta "Salario") ------------------------------- */

export interface SalaryInput {
  /** Centavos por mes. 0 = sem salario fixo (encerra a conta que existir). */
  amount: number;
  /** Dia do pagamento (1 a 31). */
  dueDay: number;
  payMethod?: PaymentMethod;
  /** Dados para pagar: chave Pix, banco, agencia e conta. So a gestao ve. */
  payInfo?: string;
  notes?: string;
  /** Mes em que o salario comeca a valer ("yyyy-MM"); so vale ao criar. */
  fromMonth?: string;
}

/** A conta de salario ativa da pessoa (a mais recente, se houver mais de uma). */
export function findSalaryBill(bills: WithId<Bill>[], memberId: string): WithId<Bill> | undefined {
  return bills.filter((bill) => bill.category === "salario" && bill.memberId === memberId && bill.active).sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0))[0];
}

/**
 * Mes em que um salario novo comeca a valer: se o dia do pagamento deste mes ja passou, o mes que vem (assim o sistema nao acusa
 * atraso de um salario que acabou de ser configurado). `today` e "yyyy-MM-dd".
 */
export function suggestStartMonth(today: string, dueDay: number): string {
  const month = today.slice(0, 7);
  if (Number(today.slice(8, 10)) <= dueDay) return month;
  const [year, number] = month.split("-").map(Number);
  return number === 12 ? `${year + 1}-01` : `${year}-${String(number + 1).padStart(2, "0")}`;
}

export interface SalaryChange {
  /** Conta existente a alterar; null = criar uma nova. */
  id: string | null;
  /** Conta nova inteira, ou so os campos que mudaram (null apaga o campo). */
  data: Record<string, unknown>;
  kind: "criado" | "alterado" | "encerrado" | "igual";
}

const clean = (text: string | undefined, max: number) => (text ?? "").trim().slice(0, max);
const salaryName = (name: string) => `Salário · ${name}`.slice(0, 80);

/** O que gravar em `bills` para o salario da pessoa ficar como o formulario pede (so o que mudou, nas contas que ja existem). */
export function salaryChange(params: { member: { id: string; name: string }; input: SalaryInput; existing?: WithId<Bill>; today: string; by: string; now: number }): SalaryChange {
  const { member, input, existing } = params;
  const payInfo = clean(input.payInfo, 200);
  const notes = clean(input.notes, 300);
  if (!existing) {
    if (!(input.amount > 0)) return { id: null, data: {}, kind: "igual" };
    return {
      id: null,
      kind: "criado",
      data: {
        name: salaryName(member.name),
        category: "salario",
        amount: Math.round(input.amount),
        startDate: `${input.fromMonth ?? suggestStartMonth(params.today, input.dueDay)}-01`,
        recurrence: "monthly",
        dueDay: input.dueDay,
        memberId: member.id,
        memberName: member.name.slice(0, 80),
        ...(input.payMethod ? { payMethod: input.payMethod } : {}),
        ...(payInfo ? { payInfo } : {}),
        ...(notes ? { notes } : {}),
        active: true,
        createdBy: params.by,
        createdAt: params.now,
      },
    };
  }
  if (!(input.amount > 0)) return existing.active ? { id: existing.id, data: { active: false }, kind: "encerrado" } : { id: existing.id, data: {}, kind: "igual" };
  const data: Record<string, unknown> = {};
  const amount = Math.round(input.amount);
  if (existing.amount !== amount) data.amount = amount;
  if (existing.dueDay !== input.dueDay) data.dueDay = input.dueDay;
  if ((existing.payMethod ?? null) !== (input.payMethod ?? null)) data.payMethod = input.payMethod ?? null;
  if ((existing.payInfo ?? "") !== payInfo) data.payInfo = payInfo || null;
  if ((existing.notes ?? "") !== notes) data.notes = notes || null;
  if (existing.memberName !== member.name.slice(0, 80)) {
    data.memberName = member.name.slice(0, 80);
    data.name = salaryName(member.name);
  }
  if (!existing.active) data.active = true;
  return { id: existing.id, data, kind: Object.keys(data).length ? "alterado" : "igual" };
}
