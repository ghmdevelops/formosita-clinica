/**
 * Alertas de integridade: sinais de que algo pode estar errado (ou foi mexido sem cuidado) no caixa, nos pagamentos e nas
 * alteracoes. Funcoes puras sobre dados de um periodo; a tela so busca os dados quando o administrador pede.
 */
import type { Appointment, AuditEntry, CashDay, Member, Quote, StockMovement, Transaction, WithId } from "./types";

export type Severity = "alta" | "media" | "baixa";
export type AlertKind = "caixa" | "caixa-aberto" | "desconto" | "exclusoes" | "fora-do-horario" | "sem-pagamento" | "pagamento-sem-atendimento" | "estornos" | "pix" | "retroativo" | "seguranca" | "estoque";

export interface IntegrityAlert {
  /** Estavel (para marcar como conferido). */
  id: string;
  severity: Severity;
  kind: AlertKind;
  title: string;
  detail: string;
  /** Quando aconteceu (ms), para ordenar. */
  at: number;
  href?: string;
}

export interface IntegrityInput {
  /** "yyyy-MM-dd" de hoje. */
  today: string;
  appointments: WithId<Appointment>[];
  transactions: WithId<Transaction>[];
  cashDays: WithId<CashDay>[];
  audit: WithId<AuditEntry>[];
  quotes: WithId<Quote>[];
  members: WithId<Member>[];
  clinic: { openTime: string; closeTime: string; workDays: number[] };
  /** Movimentacoes de estoque do periodo e o custo de cada produto (centavos): retiradas manuais e uso acima do padrao. */
  movements?: WithId<StockMovement>[];
  costs?: Map<string, number>;
}

const money = (cents: number) => (cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const brDate = (iso: string) => iso.split("-").reverse().slice(0, 2).join("/");
const dayMs = (iso: string) => Date.parse(`${iso}T12:00:00Z`);
const toMinutes = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));

/** Data, minutos do dia e dia da semana de um instante, no horario de Sao Paulo. */
export function saoPaulo(at: number): { date: string; minutes: number; weekday: number } {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23", weekday: "short" })
      .formatToParts(new Date(at))
      .map((part) => [part.type, part.value]),
  );
  const weekdays = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  return { date: `${parts.year}-${parts.month}-${parts.day}`, minutes: Number(parts.hour) * 60 + Number(parts.minute), weekday: weekdays.indexOf(parts.weekday) };
}

const DELETING = /^(Excluiu|Estornou|Cancelou despesa|Esvaziou a lixeira|Desfez pagamento)/;
const BURST_MS = 30 * 60_000;
const BURST_MIN = 3;
/** Pagamento lancado com data pelo menos assim tantos dias antes do dia do lancamento vira alerta. */
const RETRO_DAYS = 4;
/** Retirada de estoque esperando a conferencia ha pelo menos tantos dias vira alerta; tantas retiradas fora do padrao da mesma pessoa tambem. */
const STOCK_REVIEW_DAYS = 2;
const STOCK_FREQUENT = 3;

export function integrityAlerts(input: IntegrityInput): IntegrityAlert[] {
  const alerts: IntegrityAlert[] = [];
  const add = (alert: IntegrityAlert) => void alerts.push(alert);
  const memberName = (uid: string) => input.members.find((member) => member.id === uid)?.name ?? "Alguém";

  // 1) Caixa: diferenca no fechamento e caixas esquecidos abertos.
  for (const day of input.cashDays) {
    const date = day.id.slice(0, 10);
    if (day.closedAt) {
      const difference = day.difference ?? (day.countedCash ?? 0) - (day.expectedCash ?? 0);
      if (difference !== 0) {
        add({
          id: `caixa-${day.id}`,
          severity: Math.abs(difference) >= 5000 ? "alta" : "media",
          kind: "caixa",
          title: `${difference < 0 ? "Falta" : "Sobra"} de ${money(Math.abs(difference))} no caixa de ${brDate(date)}`,
          detail: `${day.closedByName ?? day.openedByName}: ${day.justification ? `“${day.justification}”` : "sem justificativa"}${day.recounts ? ` · recontou ${day.recounts}x` : ""}`,
          at: day.closedAt,
          href: "/pagamentos",
        });
      } else if ((day.recounts ?? 0) >= 2) {
        add({ id: `caixa-recontagem-${day.id}`, severity: "baixa", kind: "caixa", title: `Caixa de ${brDate(date)} recontado ${day.recounts} vezes`, detail: `${day.closedByName ?? day.openedByName} contou de novo depois de ver a diferença.`, at: day.closedAt, href: "/pagamentos" });
      }
    } else if (date < input.today) {
      add({ id: `caixa-aberto-${day.id}`, severity: "media", kind: "caixa-aberto", title: `Caixa de ${brDate(date)} ficou aberto`, detail: `Aberto por ${day.openedByName} e nunca fechado: o dinheiro da gaveta não foi conferido.`, at: day.openedAt, href: "/pagamentos" });
    }
  }

  // 2) Descontos muito acima da media (orcamentos e atendimentos com desconto).
  const discounts = [
    ...input.quotes.filter((quote) => quote.discount).map((quote) => ({ id: `quote-${quote.id}`, pct: (quote.discount ?? 0) / (quote.total + (quote.discount ?? 0)), amount: quote.discount ?? 0, who: quote.createdByName ?? memberName(quote.createdBy), what: `orçamento de ${quote.clientName}`, at: quote.createdAt, href: "/orcamentos" })),
    ...input.appointments
      .filter((appointment) => appointment.discount && appointment.price > 0)
      .map((appointment) => ({ id: `apt-${appointment.id}`, pct: (appointment.discount ?? 0) / appointment.price, amount: appointment.discount ?? 0, who: appointment.professionalName, what: `atendimento de ${appointment.clientName}`, at: appointment.completedAt ?? appointment.createdAt, href: `/agenda?data=${appointment.date}&abrir=${appointment.id}` })),
  ];
  const mean = discounts.reduce((sum, item) => sum + item.pct, 0) / Math.max(discounts.length, 1);
  for (const item of discounts) {
    const outlier = discounts.length >= 3 ? item.pct >= mean * 2 && item.pct - mean >= 0.1 : item.pct >= 0.3;
    if (!outlier) continue;
    add({
      id: `desconto-${item.id}`,
      severity: item.pct >= 0.4 ? "alta" : "media",
      kind: "desconto",
      title: `Desconto de ${Math.round(item.pct * 100)}% (${money(item.amount)}) em ${item.what}`,
      detail: `${item.who}. A média dos descontos do período é ${Math.round(mean * 100)}%.`,
      at: item.at,
      href: item.href,
    });
  }

  // 3) Exclusoes/estornos em sequencia pela mesma pessoa.
  const byUser = new Map<string, WithId<AuditEntry>[]>();
  for (const entry of input.audit.filter((item) => DELETING.test(item.action)).sort((a, b) => a.at - b.at)) byUser.set(entry.userId, [...(byUser.get(entry.userId) ?? []), entry]);
  for (const [uid, entries] of byUser) {
    let start = 0;
    for (let end = 0; end < entries.length; end++) {
      while (entries[end].at - entries[start].at > BURST_MS) start++;
      if (end - start + 1 === BURST_MIN) {
        const burst = entries.slice(start);
        const count = burst.filter((item) => item.at - entries[start].at <= BURST_MS).length;
        add({
          id: `exclusoes-${uid}-${entries[start].at}`,
          severity: count >= 5 ? "alta" : "media",
          kind: "exclusoes",
          title: `${memberName(uid)} apagou/estornou ${count}+ itens em 30 minutos`,
          detail: burst.slice(0, 4).map((item) => `${item.action}: ${item.target}`).join(" · "),
          at: entries[start].at,
          href: "/auditoria",
        });
        start = end + 1; // um alerta por rajada
      }
    }
  }

  // 4) Alteracoes fora do horario da clinica (por quem nao e administrador), agrupadas por pessoa e dia.
  const open = toMinutes(input.clinic.openTime) - 60;
  const close = toMinutes(input.clinic.closeTime) + 120;
  const off = new Map<string, { uid: string; date: string; entries: WithId<AuditEntry>[] }>();
  for (const entry of input.audit) {
    if (input.members.find((member) => member.id === entry.userId)?.role === "admin") continue;
    const when = saoPaulo(entry.at);
    const outside = when.minutes < open || when.minutes > close || !input.clinic.workDays.includes(when.weekday);
    if (!outside) continue;
    const key = `${entry.userId}-${when.date}`;
    off.set(key, { uid: entry.userId, date: when.date, entries: [...(off.get(key)?.entries ?? []), entry] });
  }
  for (const [key, group] of off) {
    const financial = group.entries.some((entry) => entry.area === "Financeiro");
    add({
      id: `fora-${key}`,
      severity: financial ? "alta" : "media",
      kind: "fora-do-horario",
      title: `${memberName(group.uid)} mexeu no sistema fora do horário em ${brDate(group.date)} (${group.entries.length}x)`,
      detail: group.entries.slice(0, 4).map((entry) => `${entry.action}: ${entry.target}`).join(" · "),
      at: group.entries[0].at,
      href: "/auditoria",
    });
  }

  // 5) Atendimento concluido sem pagamento (de dias anteriores).
  for (const appointment of input.appointments) {
    if (appointment.status !== "concluido" || appointment.date >= input.today) continue;
    const owed = appointment.price - (appointment.discount ?? 0) - (appointment.deposit && appointment.depositPaid ? appointment.deposit : 0) - (appointment.paidAmount ?? 0);
    if (appointment.paymentStatus === "pago" || owed <= 0) continue;
    const late = Math.round((dayMs(input.today) - dayMs(appointment.date)) / 86_400_000);
    add({
      id: `sem-pagamento-${appointment.id}`,
      severity: late > 7 ? "alta" : "media",
      kind: "sem-pagamento",
      title: `${appointment.clientName}: atendimento concluído sem pagamento (${money(owed)})`,
      detail: `${appointment.procedureName} em ${brDate(appointment.date)} com ${appointment.professionalName} · há ${late} dia(s).`,
      at: dayMs(appointment.date),
      href: "/pagamentos",
    });
  }

  // 6) Pagamento sem atendimento: de atendimento que nao consta concluido, ou receita de procedimento sem atendimento ligado.
  const byId = new Map(input.appointments.map((appointment) => [appointment.id, appointment]));
  for (const transaction of input.transactions) {
    if (transaction.type !== "receita" || transaction.status === "estornado") continue;
    const appointment = transaction.appointmentId ? byId.get(transaction.appointmentId) : undefined;
    if (appointment && appointment.status !== "concluido" && transaction.category !== "Sinais de reserva") {
      add({ id: `pag-sem-atend-${transaction.id}`, severity: "alta", kind: "pagamento-sem-atendimento", title: `Pagamento de ${money(transaction.amount)} de atendimento ${appointment.status}`, detail: `${appointment.clientName} · ${appointment.procedureName} em ${brDate(appointment.date)}. Lançado por ${memberName(transaction.createdBy)}.`, at: transaction.createdAt, href: "/financeiro" });
    } else if (!transaction.appointmentId && transaction.category === "Procedimentos") {
      add({ id: `pag-manual-${transaction.id}`, severity: "media", kind: "pagamento-sem-atendimento", title: `Receita de procedimento sem atendimento: ${money(transaction.amount)}`, detail: `${transaction.description || "Sem descrição"} em ${brDate(transaction.date)}. Lançado por ${memberName(transaction.createdBy)}.`, at: transaction.createdAt, href: "/financeiro" });
    }
  }

  // 7) Muitos estornos da mesma pessoa no periodo.
  const reversals = new Map<string, number>();
  for (const transaction of input.transactions) if (transaction.status === "estornado" && transaction.reversal) reversals.set(transaction.reversal.by, (reversals.get(transaction.reversal.by) ?? 0) + 1);
  for (const [uid, count] of reversals) {
    if (count >= 3) add({ id: `estornos-${uid}`, severity: "media", kind: "estornos", title: `${memberName(uid)} fez ${count} estornos no período`, detail: "Confira os motivos em Financeiro (lançamentos estornados mostram quem, quando e por quê).", at: Date.now(), href: "/financeiro" });
  }

  // 8) Chave Pix da clinica alterada (desvia o dinheiro dos sinais): sempre merece uma conferencia.
  for (const entry of input.audit) {
    if (entry.action !== "Alterou a chave Pix") continue;
    add({ id: `pix-${entry.id}`, severity: "alta", kind: "pix", title: `Chave Pix da clínica alterada por ${entry.userName || memberName(entry.userId)} em ${brDate(saoPaulo(entry.at).date)}`, detail: entry.detail ?? "Confirme que a troca foi combinada.", at: entry.at, href: "/auditoria" });
  }

  // 9) Pagamento lancado com data de varios dias antes: pode ser esquecimento, mas tambem e jeito de mexer em mes ja conferido.
  for (const transaction of input.transactions) {
    if (transaction.type !== "receita" || transaction.status === "estornado") continue;
    const entered = saoPaulo(transaction.createdAt).date;
    const days = Math.round((dayMs(entered) - dayMs(transaction.date)) / 86_400_000);
    if (days < RETRO_DAYS) continue;
    add({
      id: `retroativo-${transaction.id}`,
      severity: days >= 15 ? "alta" : "media",
      kind: "retroativo",
      title: `Pagamento de ${money(transaction.amount)} lançado em ${brDate(entered)} com data de ${brDate(transaction.date)} (${days} dias antes)`,
      detail: `${transaction.description || transaction.category}. Lançado por ${memberName(transaction.createdBy)}.`,
      at: transaction.createdAt,
      href: "/financeiro",
    });
  }

  // 10) Seguranca do acesso mudada (aprovacao em dupla, inatividade, duas etapas): enfraquecer a protecao e grave.
  for (const entry of input.audit) {
    if (!/^(Enfraqueceu|Alterou) a segurança do acesso$/.test(entry.action)) continue;
    const weaker = entry.action.startsWith("Enfraqueceu");
    add({
      id: `seguranca-${entry.id}`,
      severity: weaker ? "alta" : "media",
      kind: "seguranca",
      title: `${weaker ? "Segurança do acesso enfraquecida" : "Segurança do acesso alterada"} por ${entry.userName || memberName(entry.userId)} em ${brDate(saoPaulo(entry.at).date)}`,
      detail: entry.detail ?? "Confirme que a mudança foi combinada.",
      at: entry.at,
      href: "/auditoria",
    });
  }

  // 11) Estoque: retirada esperando conferencia ha dias, e pessoas que retiram ou usam acima do padrao com frequencia.
  const stock = (input.movements ?? []).filter((movement) => movement.type === "saida");
  for (const movement of stock) {
    if (movement.review !== "pendente") continue;
    const days = Math.round((dayMs(input.today) - dayMs(saoPaulo(movement.createdAt).date)) / 86_400_000);
    if (days < STOCK_REVIEW_DAYS) continue;
    add({
      id: `estoque-pendente-${movement.id}`,
      severity: days >= 7 ? "alta" : "media",
      kind: "estoque",
      title: `Retirada de ${movement.quantity} de ${movement.productName} por ${movement.userName} espera conferência há ${days} dias`,
      detail: movement.justification ?? movement.reason,
      at: movement.createdAt,
      href: "/estoque",
    });
  }
  const events = new Map<string, { name: string; count: number; value: number }>();
  for (const movement of stock) {
    const manual = !movement.appointmentId && !movement.purchaseId;
    const over = movement.expected !== undefined && movement.quantity > movement.expected + 0.0005;
    if (!manual && !over) continue;
    const base = manual ? movement.quantity : movement.quantity - (movement.expected ?? 0);
    const entry = events.get(movement.userId) ?? { name: movement.userName, count: 0, value: 0 };
    events.set(movement.userId, { name: entry.name, count: entry.count + 1, value: entry.value + Math.round((input.costs?.get(movement.productId) ?? 0) * base) });
  }
  for (const [uid, entry] of events) {
    if (entry.count < STOCK_FREQUENT) continue;
    add({
      id: `estoque-frequente-${uid}`,
      severity: entry.count >= STOCK_FREQUENT * 2 ? "alta" : "media",
      kind: "estoque",
      title: `${entry.name} fez ${entry.count} retiradas fora do padrão no período${entry.value ? ` (${money(entry.value)} em custo)` : ""}`,
      detail: "Retiradas manuais e usos acima da ficha padrão dos procedimentos. Veja em Estoque → Controle de uso.",
      at: Date.now(),
      href: "/estoque",
    });
  }

  const rank: Record<Severity, number> = { alta: 0, media: 1, baixa: 2 };
  return alerts.sort((a, b) => rank[a.severity] - rank[b.severity] || b.at - a.at);
}
