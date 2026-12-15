"use client";

import { CalendarCheck, Copy, Mail, MessageCircle, Package, Receipt, Send, UserX, Wallet } from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { useAuth, useSession } from "@/components/auth-provider";
import { LoadingBlock, Spinner } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useAppointmentsBetween, useProducts } from "@/hooks/use-clinic";
import { useList } from "@/hooks/use-realtime";
import { formatMoney, monthLabel, monthRange, shiftMonth } from "@/lib/format";
import { buildMonthlySummary, parseEmails, summaryText, summarySubject } from "@/lib/owner-summary";
import { whatsappLinkTo } from "@/lib/sms-client";
import type { Transaction } from "@/lib/types";
import { cn } from "@/lib/utils";

/** Pede ao servidor para mandar o resumo por e-mail (so o administrador). Devolve o texto para a mensagem na tela. */
export async function requestSummaryEmail(idToken: string, clinicId: string, to: "me" | "configured", month?: string): Promise<string> {
  const response = await fetch("/api/owner-summary", {
    method: "POST",
    headers: { Authorization: `Bearer ${idToken}`, "Content-Type": "application/json" },
    body: JSON.stringify({ clinicId, to, ...(month ? { month } : {}) }),
  });
  const data = (await response.json().catch(() => ({}))) as { error?: string; to?: string[] };
  if (!response.ok) throw new Error(data.error ?? "Não foi possível enviar o resumo.");
  return (data.to ?? []).join(", ");
}

function Tile({ icon: Icon, label, value, hint, tone }: { icon: typeof Wallet; label: string; value: string; hint?: string; tone?: "good" | "bad" }) {
  return (
    <div className="flex items-start gap-3 rounded-2xl border bg-card p-4">
      <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-accent text-accent-foreground">
        <Icon className="size-5" />
      </span>
      <div className="min-w-0">
        <p className="text-xs text-muted-foreground">{label}</p>
        <p className={cn("font-heading text-2xl font-semibold tabular-nums", tone === "bad" && "text-destructive")}>{value}</p>
        {hint && <p className={cn("text-xs break-words text-muted-foreground", tone === "good" && "text-success", tone === "bad" && "text-destructive")}>{hint}</p>}
      </div>
    </div>
  );
}

/**
 * Resumo do mes para o dono (aba do Financeiro): o que ele quer ver de relance, pronto para mandar por WhatsApp ou e-mail. O mesmo
 * calculo alimenta o e-mail automatico do dia 1 (Configuracoes).
 */
export function OwnerSummary({ month }: { month: string }) {
  const session = useSession();
  const { user } = useAuth();
  const { base, clinic } = session;
  const range = monthRange(month, 1);
  const before = monthRange(shiftMonth(month, -1), 1);
  const current = useList<Transaction>(`${base}/transactions`, { orderBy: "date", startAt: range.start, endAt: range.end });
  const previous = useList<Transaction>(`${base}/transactions`, { orderBy: "date", startAt: before.start, endAt: before.end });
  const appointments = useAppointmentsBetween(range.start, range.end);
  const { products, loading: loadingProducts } = useProducts();
  const [sending, setSending] = useState(false);
  const loading = current.loading || previous.loading || appointments.loading || loadingProducts;

  const summary = useMemo(
    () => buildMonthlySummary({ month, clinicName: clinic.name, transactions: current.data, previousTransactions: previous.data, appointments: appointments.data, products }),
    [month, clinic.name, current.data, previous.data, appointments.data, products],
  );

  if (loading) return <LoadingBlock />;

  const plain = summaryText(summary);
  const whatsapp = summaryText(summary, { bold: true });
  const phone = clinic.summaryPhone;
  const firstEmail = parseEmails(clinic.summaryEmails)[0] ?? "";
  const compare = summary.revenueChange === null ? undefined : `${summary.revenueChange > 0 ? "+" : summary.revenueChange < 0 ? "−" : ""}${Math.abs(summary.revenueChange)}% sobre ${monthLabel(shiftMonth(month, -1), "MMMM")}`;

  async function copy() {
    try {
      await navigator.clipboard.writeText(plain);
      toast.success("Resumo copiado.");
    } catch {
      toast.error("Não consegui copiar. Selecione o texto e copie à mão.");
    }
  }

  async function sendToMe() {
    if (!user) return;
    setSending(true);
    try {
      const to = await requestSummaryEmail(await user.getIdToken(), session.clinicId, "me", month);
      toast.success(`Resumo enviado para ${to}.`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível enviar.");
    }
    setSending(false);
  }

  return (
    <div className="grid gap-4">
      <Card>
        <CardHeader>
          <CardTitle className="first-letter:uppercase">Resumo de {monthLabel(month)}</CardTitle>
          <CardDescription>Os números do mês em um só lugar. Mande para o dono por WhatsApp ou e-mail com um toque.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <Tile icon={Wallet} label="Faturamento" value={formatMoney(summary.revenue)} hint={compare} tone={summary.revenueChange === null ? undefined : summary.revenueChange >= 0 ? "good" : "bad"} />
          <Tile icon={Receipt} label="Resultado" value={formatMoney(summary.profit)} hint={`Despesas pagas: ${formatMoney(summary.expense)}`} tone={summary.profit < 0 ? "bad" : undefined} />
          <Tile icon={CalendarCheck} label="Atendimentos concluídos" value={String(summary.completed)} hint={summary.cancelled > 0 ? `${summary.cancelled} cancelado(s)` : undefined} />
          <Tile icon={Receipt} label="Ticket médio" value={summary.averageTicket > 0 ? formatMoney(summary.averageTicket) : "—"} hint="Valor médio de cada atendimento pago no dia (sem pacotes e retornos)." />
          <Tile
            icon={UserX}
            label="Faltas"
            value={String(summary.noShows)}
            hint={summary.noShowRate !== null ? `${summary.noShowRate.toLocaleString("pt-BR")}% de quem estava agendado` : undefined}
            tone={summary.noShowRate !== null && summary.noShowRate >= 15 ? "bad" : undefined}
          />
          <Tile icon={Package} label="Estoque baixo" value={String(summary.lowStockCount)} hint={summary.lowStock.slice(0, 3).map((item) => item.name).join(", ") || "Nada abaixo do mínimo."} tone={summary.lowStockCount > 0 ? "bad" : undefined} />
        </CardContent>
      </Card>

      {(summary.topProcedures.length > 0 || summary.lowStock.length > 0) && (
        <div className="grid gap-4 md:grid-cols-2">
          {summary.topProcedures.length > 0 && (
            <Card size="sm">
              <CardHeader>
                <CardTitle className="text-base">Mais feitos no mês</CardTitle>
              </CardHeader>
              <CardContent>
                <ul className="grid gap-1.5 text-sm">
                  {summary.topProcedures.map((item) => (
                    <li key={item.name} className="flex justify-between gap-3">
                      <span className="min-w-0 break-words">{item.name}</span>
                      <span className="shrink-0 text-muted-foreground tabular-nums">
                        {item.count}x · {formatMoney(item.revenue)}
                      </span>
                    </li>
                  ))}
                </ul>
              </CardContent>
            </Card>
          )}
          {summary.lowStock.length > 0 && (
            <Card size="sm">
              <CardHeader>
                <CardTitle className="text-base">Para repor no estoque</CardTitle>
              </CardHeader>
              <CardContent>
                <ul className="grid gap-1.5 text-sm">
                  {summary.lowStock.map((item) => (
                    <li key={item.name} className="flex justify-between gap-3">
                      <span className="min-w-0 break-words">{item.name}</span>
                      <span className="shrink-0 text-muted-foreground tabular-nums">
                        {item.quantity.toLocaleString("pt-BR", { maximumFractionDigits: 3 })} de {item.minQuantity.toLocaleString("pt-BR", { maximumFractionDigits: 3 })} {item.unit}
                      </span>
                    </li>
                  ))}
                </ul>
              </CardContent>
            </Card>
          )}
        </div>
      )}

      <Card size="sm">
        <CardHeader>
          <CardTitle className="text-base">Enviar este resumo</CardTitle>
          <CardDescription>
            {phone ? "O WhatsApp abre já na conversa do dono, com o texto pronto." : "O WhatsApp abre para você escolher a conversa (para fixar o número do dono, vá em Configurações)."} O resumo automático do dia 1 também fica em
            Configurações.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-2">
          <Button asChild>
            <a href={phone ? whatsappLinkTo(phone, whatsapp) : `https://wa.me/?text=${encodeURIComponent(whatsapp)}`} target="_blank" rel="noreferrer">
              <MessageCircle /> Enviar por WhatsApp
            </a>
          </Button>
          <Button asChild variant="outline">
            <a href={`mailto:${firstEmail}?subject=${encodeURIComponent(summarySubject(summary))}&body=${encodeURIComponent(plain)}`}>
              <Mail /> Abrir no e-mail
            </a>
          </Button>
          <Button variant="outline" onClick={copy}>
            <Copy /> Copiar texto
          </Button>
          {session.canRelease && (
            <Button variant="ghost" onClick={sendToMe} disabled={sending}>
              {sending ? <Spinner /> : <Send />} Mandar para o meu e-mail
            </Button>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
