"use client";

import { Download, FileText, Printer } from "lucide-react";
import { useState } from "react";
import { useSession } from "@/components/auth-provider";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { downloadCsv, formatDate, formatInstallments, formatMoney, monthLabel } from "@/lib/format";
import { escapeHtml, printHtml } from "@/lib/print";
import { PAYMENT_LABEL, type Transaction, type WithId } from "@/lib/types";

const group = (items: Transaction[], type: Transaction["type"]) => {
  const totals = new Map<string, number>();
  for (const item of items) if (item.type === type && item.status === "pago") totals.set(item.category, (totals.get(item.category) ?? 0) + item.amount);
  return [...totals.entries()].sort((a, b) => b[1] - a[1]);
};

/** Relatorio do mes para o contador: DRE simples (receitas e despesas por categoria) e todos os lancamentos, em Excel (CSV) e PDF (imprimir). */
export function AccountantReport({ month, transactions }: { month: string; transactions: WithId<Transaction>[] }) {
  const { clinic } = useSession();
  const [open, setOpen] = useState(false);
  const income = group(transactions, "receita");
  const expense = group(transactions, "despesa");
  const incomeTotal = income.reduce((sum, [, value]) => sum + value, 0);
  const expenseTotal = expense.reduce((sum, [, value]) => sum + value, 0);
  const pending = (type: Transaction["type"]) => transactions.filter((item) => item.type === type && item.status === "pendente").reduce((sum, item) => sum + item.amount, 0);
  const reais = (cents: number) => (cents / 100).toFixed(2).replace(".", ",");

  function excel() {
    downloadCsv(`contador-${month}.csv`, [
      [`${clinic.name} - ${monthLabel(month)}`],
      [],
      ["DRE simplificada (valores pagos)"],
      ["Receitas por categoria", "Valor (R$)"],
      ...income.map(([category, value]) => [category, reais(value)]),
      ["Total de receitas", reais(incomeTotal)],
      [],
      ["Despesas por categoria", "Valor (R$)"],
      ...expense.map(([category, value]) => [category, reais(value)]),
      ["Total de despesas", reais(expenseTotal)],
      ["Resultado do mês", reais(incomeTotal - expenseTotal)],
      [],
      ["A receber (pendente)", reais(pending("receita"))],
      ["A pagar (pendente)", reais(pending("despesa"))],
      [],
      ["Data", "Tipo", "Categoria", "Descrição", "Forma", "Situação", "Valor (R$)"],
      ...transactions.map((item) => [
        formatDate(item.date),
        item.type,
        item.category,
        item.description,
        item.method ? [PAYMENT_LABEL[item.method], formatInstallments(item.installments, item.installmentValue)].filter(Boolean).join(" · ") : "",
        item.status,
        reais(item.type === "receita" ? item.amount : -item.amount),
      ]),
    ]);
  }

  function pdf() {
    const rows = (list: [string, number][]) => list.map(([category, value]) => `<tr><td>${escapeHtml(category)}</td><td class="n">${formatMoney(value)}</td></tr>`).join("");
    printHtml(
      `Relatório do contador - ${monthLabel(month)}`,
      `<h1>${escapeHtml(clinic.name)}</h1><p>Relatório do contador · ${escapeHtml(monthLabel(month))}</p>
       <h2>Receitas (pagas)</h2><table><tbody>${rows(income)}<tr class="total"><td>Total de receitas</td><td class="n">${formatMoney(incomeTotal)}</td></tr></tbody></table>
       <h2>Despesas (pagas)</h2><table><tbody>${rows(expense)}<tr class="total"><td>Total de despesas</td><td class="n">${formatMoney(expenseTotal)}</td></tr></tbody></table>
       <h2>Resultado</h2><table><tbody><tr class="total"><td>Resultado do mês</td><td class="n">${formatMoney(incomeTotal - expenseTotal)}</td></tr>
       <tr><td>A receber (pendente)</td><td class="n">${formatMoney(pending("receita"))}</td></tr><tr><td>A pagar (pendente)</td><td class="n">${formatMoney(pending("despesa"))}</td></tr></tbody></table>
       <h2>Lançamentos</h2><table><thead><tr><th>Data</th><th>Tipo</th><th>Categoria</th><th>Descrição</th><th>Situação</th><th class="n">Valor</th></tr></thead><tbody>${transactions
         .map(
           (item) =>
             `<tr><td>${formatDate(item.date)}</td><td>${item.type}</td><td>${escapeHtml(item.category)}</td><td>${escapeHtml(item.description)}</td><td>${item.status}</td><td class="n">${formatMoney(item.amount)}</td></tr>`,
         )
         .join("")}</tbody></table>`,
    );
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline">
          <FileText /> Relatório do contador
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Relatório do contador</DialogTitle>
          <DialogDescription className="first-letter:uppercase">{monthLabel(month)}</DialogDescription>
        </DialogHeader>
        <div className="grid gap-1 text-sm">
          <p className="flex justify-between">
            <span>Receitas pagas</span> <strong className="tabular-nums">{formatMoney(incomeTotal)}</strong>
          </p>
          <p className="flex justify-between">
            <span>Despesas pagas</span> <strong className="tabular-nums">{formatMoney(expenseTotal)}</strong>
          </p>
          <p className="flex justify-between border-t pt-1">
            <span>Resultado do mês</span> <strong className="tabular-nums">{formatMoney(incomeTotal - expenseTotal)}</strong>
          </p>
        </div>
        <p className="text-xs text-muted-foreground">Use o mês escolhido no Financeiro. O arquivo Excel abre direto no Excel e no Google Planilhas.</p>
        <div className="flex flex-wrap gap-2">
          <Button onClick={excel} disabled={transactions.length === 0}>
            <Download /> Baixar Excel (CSV)
          </Button>
          <Button variant="outline" onClick={pdf} disabled={transactions.length === 0}>
            <Printer /> Imprimir / salvar PDF
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
