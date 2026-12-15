"use client";

import { CheckCheck, ExternalLink, ShieldAlert, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import { useSession } from "@/components/auth-provider";
import { Hint } from "@/components/hint";
import { AdminOnly, EmptyState, Field, PageHeader, Spinner } from "@/components/shared";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { useMembers } from "@/hooks/use-clinic";
import { loadIntegrityData } from "@/lib/actions";
import { errorMessage } from "@/lib/firebase";
import { addDaysISO } from "@/lib/finance";
import { formatDateTime, todayISO } from "@/lib/format";
import { integrityAlerts, type IntegrityAlert, type Severity } from "@/lib/integrity";
import { cn } from "@/lib/utils";

const SEVERITY: Record<Severity, { label: string; style: string }> = {
  alta: { label: "Atenção", style: "border-destructive/50 bg-destructive/10" },
  media: { label: "Conferir", style: "border-warning/50 bg-warning/10" },
  baixa: { label: "Informativo", style: "border-border bg-muted/40" },
};
const REVIEWED_KEY = "fmrt-integrity-ok";

const readReviewed = (): string[] => {
  try {
    return JSON.parse(window.localStorage.getItem(REVIEWED_KEY) ?? "[]") as string[];
  } catch {
    return [];
  }
};

/**
 * Alertas de integridade: diferenca de caixa, desconto fora da curva, exclusoes em sequencia, mexidas fora do horario,
 * atendimento concluido sem pagamento e pagamento sem atendimento. Nada e calculado ate o administrador clicar em Verificar.
 */
function IntegrityContent() {
  const session = useSession();
  const { members } = useMembers();
  const [today] = useState(todayISO);
  const [from, setFrom] = useState(() => addDaysISO(todayISO(), -30));
  const [to, setTo] = useState(today);
  const [result, setResult] = useState<{ alerts: IntegrityAlert[]; auditAvailable: boolean; checked: string } | null>(null);
  const [loading, setLoading] = useState(false);
  const [reviewed, setReviewed] = useState(readReviewed);
  const [showReviewed, setShowReviewed] = useState(false);

  async function verify() {
    if (!from || !to || from > to) return void toast.error("Escolha um período válido.");
    setLoading(true);
    try {
      const data = await loadIntegrityData(session, { from, to });
      const alerts = integrityAlerts({
        today,
        appointments: data.appointments,
        transactions: data.transactions,
        cashDays: data.cashDays,
        audit: data.audit,
        quotes: data.quotes,
        members,
        movements: data.movements,
        costs: data.costs,
        clinic: { openTime: session.clinic.openTime, closeTime: session.clinic.closeTime, workDays: session.clinic.workDays },
      });
      setResult({ alerts, auditAvailable: data.auditAvailable, checked: formatDateTime(Date.now()) });
    } catch (error) {
      toast.error(errorMessage(error));
    }
    setLoading(false);
  }

  function markReviewed(id: string) {
    const next = [...reviewed, id];
    setReviewed(next);
    window.localStorage.setItem(REVIEWED_KEY, JSON.stringify(next));
  }

  const visible = (result?.alerts ?? []).filter((alert) => showReviewed || !reviewed.includes(alert.id));
  const count = (severity: Severity) => visible.filter((alert) => alert.severity === severity).length;

  return (
    <>
      <PageHeader title="Integridade" description="Sinais de que algo pode estar errado no caixa, nos pagamentos e nas alterações.">
        <Hint>
          Verifica: diferença de caixa (e caixa esquecido aberto), desconto muito acima da média, exclusões/estornos em sequência, alterações fora do horário (por quem não é
          administrador), atendimento concluído sem pagamento e pagamento sem atendimento. É um aviso para conferir, não uma acusação: cada alerta mostra o motivo e o link.
        </Hint>
      </PageHeader>

      <Card>
        <CardContent className="flex flex-wrap items-end gap-3">
          <Field label="De" className="w-full sm:w-auto">{(id) => <Input id={id} type="date" max={today} className="sm:w-40" value={from} onChange={(event) => setFrom(event.target.value)} />}</Field>
          <Field label="Até" className="w-full sm:w-auto">{(id) => <Input id={id} type="date" max={today} className="sm:w-40" value={to} onChange={(event) => setTo(event.target.value)} />}</Field>
          <div className="flex flex-wrap gap-1.5 pb-0.5">
            {([7, 30, 90] as const).map((days) => (
              <Button
                key={days}
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  setFrom(addDaysISO(today, -days));
                  setTo(today);
                }}
              >
                {days} dias
              </Button>
            ))}
          </div>
          <Button onClick={verify} disabled={loading} className="ml-auto">
            {loading ? <Spinner /> : <ShieldCheck />} Verificar
          </Button>
        </CardContent>
      </Card>

      {result === null ? (
        <EmptyState icon={ShieldAlert} title="Escolha o período e clique em Verificar" description="Nada é buscado antes disso, para a tela abrir leve." />
      ) : (
        <>
          {!result.auditAvailable && (
            <Alert>
              <ShieldAlert />
              <AlertDescription>Este acesso não lê a auditoria: as checagens de exclusões em sequência e de alterações fora do horário ficaram de fora.</AlertDescription>
            </Alert>
          )}
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <Badge variant="outline" className={SEVERITY.alta.style}>
              {count("alta")} atenção
            </Badge>
            <Badge variant="outline" className={SEVERITY.media.style}>
              {count("media")} conferir
            </Badge>
            <Badge variant="outline" className={SEVERITY.baixa.style}>
              {count("baixa")} informativo
            </Badge>
            <span className="text-xs text-muted-foreground">Verificado em {result.checked}.</span>
            {reviewed.length > 0 && (
              <label className="ml-auto flex items-center gap-2 text-xs">
                <input type="checkbox" checked={showReviewed} onChange={(event) => setShowReviewed(event.target.checked)} /> Mostrar já conferidos
              </label>
            )}
          </div>

          {visible.length === 0 ? (
            <EmptyState icon={ShieldCheck} title="Nenhum alerta" description="Tudo conferido neste período." />
          ) : (
            <ul className="grid gap-2">
              {visible.map((alert) => (
                <li key={alert.id} className={cn("flex flex-wrap items-center gap-3 rounded-xl border px-3 py-2.5", SEVERITY[alert.severity].style, reviewed.includes(alert.id) && "opacity-60")}>
                  <div className="min-w-0 basis-full grow sm:basis-0">
                    <p className="flex flex-wrap items-center gap-2 text-sm font-medium">
                      <Badge variant="outline" className="bg-background/60">
                        {SEVERITY[alert.severity].label}
                      </Badge>
                      {alert.title}
                    </p>
                    <p className="text-xs break-words text-muted-foreground">{alert.detail}</p>
                  </div>
                  {alert.href && (
                    <Button asChild size="sm" variant="outline">
                      <Link href={alert.href}>
                        <ExternalLink /> Abrir
                      </Link>
                    </Button>
                  )}
                  {!reviewed.includes(alert.id) && (
                    <Button size="sm" variant="ghost" onClick={() => markReviewed(alert.id)}>
                      <CheckCheck /> Conferido
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </>
  );
}

export default function IntegrityPage() {
  return (
    <AdminOnly>
      <IntegrityContent />
    </AdminOnly>
  );
}
