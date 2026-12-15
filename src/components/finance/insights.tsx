"use client";

import { CircleAlert, Info, TrendingUp, TriangleAlert, type LucideIcon } from "lucide-react";
import Link from "next/link";
import type { Insight, InsightTone } from "@/lib/finance";
import { cn } from "@/lib/utils";

const TONE: Record<InsightTone, { icon: LucideIcon; box: string; iconColor: string }> = {
  danger: { icon: CircleAlert, box: "border-destructive/40 bg-destructive/10", iconColor: "text-destructive" },
  warning: { icon: TriangleAlert, box: "border-warning/40 bg-warning/10", iconColor: "text-warning-foreground" },
  success: { icon: TrendingUp, box: "border-success/40 bg-success/10", iconColor: "text-success" },
  info: { icon: Info, box: "bg-muted/40", iconColor: "text-muted-foreground" },
};

/** Avisos de gestao (meses superados, perdas, inadimplencia, estoque). `limit` corta a lista nos mais importantes. */
export function InsightsList({ insights, limit, className }: { insights: Insight[]; limit?: number; className?: string }) {
  const shown = limit ? insights.slice(0, limit) : insights;
  if (shown.length === 0) {
    return <p className={cn("rounded-lg border border-dashed px-3 py-6 text-center text-sm text-muted-foreground", className)}>Sem avisos por enquanto.</p>;
  }
  return (
    <ul className={cn("grid gap-2", className)}>
      {shown.map((item) => {
        const { icon: Icon, box, iconColor } = TONE[item.tone];
        const body = (
          <>
            <Icon className={cn("mt-0.5 size-4 shrink-0", iconColor)} />
            <span className="min-w-0 flex-1 text-sm break-words">
              <span className="block font-medium">{item.title}</span>
              <span className="text-muted-foreground">{item.text}</span>
            </span>
          </>
        );
        return (
          <li key={item.id}>
            {item.href ? (
              <Link href={item.href} className={cn("flex items-start gap-2.5 rounded-lg border px-3 py-2.5 hover:brightness-95", box)}>
                {body}
              </Link>
            ) : (
              <div className={cn("flex items-start gap-2.5 rounded-lg border px-3 py-2.5", box)}>{body}</div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
