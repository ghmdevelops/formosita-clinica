"use client";

import dynamic from "next/dynamic";

/** Guarda o lugar do grafico enquanto ele carrega (a pagina nao da salto quando ele aparece). */
function Placeholder() {
  return <div aria-hidden className="h-56 w-full animate-pulse rounded-lg bg-muted/40" />;
}

/**
 * Os graficos de components/charts/money-charts.tsx, carregados so depois que a tela abre (`ssr: false`): o `recharts` sai do primeiro
 * carregamento do Inicio e do Financeiro, que e o que mais pesa para abrir o app no celular.
 */
export const IncomeExpenseChart = dynamic(() => import("./money-charts").then((module) => module.IncomeExpenseChart), { ssr: false, loading: Placeholder });
export const DailyIncomeChart = dynamic(() => import("./money-charts").then((module) => module.DailyIncomeChart), { ssr: false, loading: Placeholder });
