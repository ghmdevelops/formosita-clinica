"use client";

import { ChevronLeft, ChevronRight, Printer, Wallet } from "lucide-react";
import { useState } from "react";
import { useSession } from "@/components/auth-provider";
import { EmptyState, LoadingBlock, PageHeader } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useAppointmentsBetween, useMembers } from "@/hooks/use-clinic";
import { formatDate, formatMoney, monthLabel, monthRange, shiftMonth, todayISO } from "@/lib/format";
import { escapeHtml, printHtml } from "@/lib/print";
import { attends } from "@/lib/types";

/** Extrato de ganhos do mes: atendimentos concluidos, valores e comissao. Cada profissional ve o proprio; a gestao escolhe a pessoa. Imprime/salva em PDF. */
export default function StatementPage() {
  const { uid, isAdmin, clinic } = useSession();
  const { members } = useMembers();
  const [month, setMonth] = useState(() => todayISO().slice(0, 7));
  const [chosen, setChosen] = useState("");
  const professionalId = isAdmin ? chosen || uid : uid;
  const { start, end } = monthRange(month);
  const appointments = useAppointmentsBetween(start, end);

  const person = members.find((member) => member.id === professionalId);
  const rows = appointments.data
    .filter((item) => item.professionalId === professionalId && item.status === "concluido")
    .sort((a, b) => a.date.localeCompare(b.date) || a.start.localeCompare(b.start));
  const revenue = rows.reduce((sum, item) => sum + item.price, 0);
  const commission = rows.reduce((sum, item) => sum + (item.commission ?? 0), 0);

  function print() {
    printHtml(
      `Extrato de ganhos - ${person?.name ?? ""}`,
      `<h1>${escapeHtml(clinic.name)}</h1><p>Extrato de ganhos · ${escapeHtml(person?.name ?? "")} · ${escapeHtml(monthLabel(month))}</p>
       <table><thead><tr><th>Data</th><th>Cliente</th><th>Procedimento</th><th class="n">Valor</th><th class="n">Comissão</th></tr></thead><tbody>${rows
         .map(
           (item) =>
             `<tr><td>${formatDate(item.date)}</td><td>${escapeHtml(item.clientName)}</td><td>${escapeHtml(item.procedureName)}</td><td class="n">${formatMoney(item.price)}</td><td class="n">${formatMoney(item.commission ?? 0)}</td></tr>`,
         )
         .join("")}<tr class="total"><td colspan="3">Total (${rows.length} atendimento(s))</td><td class="n">${formatMoney(revenue)}</td><td class="n">${formatMoney(commission)}</td></tr></tbody></table>`,
    );
  }

  return (
    <>
      <PageHeader title="Extrato de ganhos" description="Atendimentos concluídos do mês, valores e comissão. Imprima ou salve em PDF para conferência.">
        {isAdmin && (
          <Select value={professionalId} onValueChange={setChosen}>
            <SelectTrigger className="w-52" aria-label="Profissional">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {members
                .filter((member) => member.active && attends(member))
                .map((member) => (
                  <SelectItem key={member.id} value={member.id}>
                    {member.name}
                  </SelectItem>
                ))}
            </SelectContent>
          </Select>
        )}
        <div className="flex items-center gap-1">
          <Button variant="outline" size="icon" aria-label="Mês anterior" onClick={() => setMonth(shiftMonth(month, -1))}>
            <ChevronLeft />
          </Button>
          <span className="min-w-32 text-center text-sm font-medium first-letter:uppercase">{monthLabel(month)}</span>
          <Button variant="outline" size="icon" aria-label="Próximo mês" onClick={() => setMonth(shiftMonth(month, 1))}>
            <ChevronRight />
          </Button>
        </div>
        <Button onClick={print} disabled={rows.length === 0}>
          <Printer /> Imprimir / PDF
        </Button>
      </PageHeader>

      {appointments.loading ? (
        <LoadingBlock />
      ) : rows.length === 0 ? (
        <EmptyState icon={Wallet} title="Nenhum atendimento concluído neste mês" description="Os atendimentos concluídos aparecem aqui com a comissão de cada um." />
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-3">
            <Card>
              <CardContent className="pt-4">
                <p className="text-sm text-muted-foreground">Atendimentos</p>
                <p className="text-2xl font-semibold">{rows.length}</p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="pt-4">
                <p className="text-sm text-muted-foreground">Receita gerada</p>
                <p className="text-2xl font-semibold tabular-nums">{formatMoney(revenue)}</p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="pt-4">
                <p className="text-sm text-muted-foreground">Comissão</p>
                <p className="text-2xl font-semibold tabular-nums">{formatMoney(commission)}</p>
              </CardContent>
            </Card>
          </div>
          <div className="grid gap-2">
            {rows.map((item) => (
              <div key={item.id} className="flex flex-wrap items-center gap-2 rounded-lg border bg-card px-3 py-2 text-sm">
                <span className="w-20 shrink-0 text-muted-foreground tabular-nums">{formatDate(item.date)}</span>
                <span className="min-w-0 flex-1 truncate">
                  {item.clientName} · {item.procedureName}
                </span>
                <span className="tabular-nums">{formatMoney(item.price)}</span>
                <span className="w-24 text-right font-semibold tabular-nums">{formatMoney(item.commission ?? 0)}</span>
              </div>
            ))}
          </div>
        </>
      )}
    </>
  );
}
