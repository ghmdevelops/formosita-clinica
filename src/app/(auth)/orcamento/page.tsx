"use client";

import { ref, serverTimestamp, update } from "firebase/database";
import { CircleAlert, CircleCheck, FileText } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { PixQr } from "@/components/pix-qr";
import { AuthHeader, LoadingBlock, Spinner } from "@/components/shared";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { useValue } from "@/hooks/use-realtime";
import { errorMessage, firebase } from "@/lib/firebase";
import { formatDate, formatMoney } from "@/lib/format";
import type { PublicBooking, Quote } from "@/lib/types";

function QuoteView({ clinicId, token }: { clinicId: string; token: string }) {
  const quote = useValue<Quote>(`clinics/${clinicId}/quotes/${token}`);
  const pub = useValue<PublicBooking>(`publicBooking/${clinicId}`).data;
  const [pending, setPending] = useState<"aprovar" | "recusar" | null>(null);
  const [error, setError] = useState("");
  const [now] = useState(Date.now);

  async function answer(choice: "aprovar" | "recusar") {
    setPending(choice);
    setError("");
    try {
      await update(ref(firebase().db, `clinics/${clinicId}/quotes/${token}`), {
        status: choice === "aprovar" ? "aprovado" : "recusado",
        response: { choice, at: serverTimestamp() },
      });
    } catch (cause) {
      setError(errorMessage(cause));
    }
    setPending(null);
  }

  const data = quote.data;
  if (quote.loading) return <LoadingBlock />;
  if (!data || data.status === "cancelado") {
    return (
      <Alert variant="destructive">
        <CircleAlert />
        <AlertDescription>Este orçamento não está mais disponível. Fale com a clínica.</AlertDescription>
      </Alert>
    );
  }
  const expired = data.validUntil < now && data.status === "enviado";
  const subtotal = data.items.reduce((sum, item) => sum + item.price, 0);

  if (data.status === "aprovado" || data.status === "agendado") {
    return (
      <div className="grid gap-4">
        <div className="grid gap-3 rounded-2xl border bg-card p-5">
          <div className="flex size-11 items-center justify-center rounded-full bg-success/10 text-success">
            <CircleCheck className="size-5" />
          </div>
          <h2 className="font-heading text-xl font-semibold">Orçamento aprovado!</h2>
          <p className="text-sm text-muted-foreground">
            {data.status === "agendado" ? "Seu horário já foi reservado. A clínica entrará em contato para confirmar os detalhes." : "A clínica vai entrar em contato para combinar o melhor horário."}
          </p>
          {!!data.depositAmount && (
            <p className="rounded-lg bg-muted px-3 py-2 text-sm">
              Para reservar o horário pedimos um <strong>sinal de {formatMoney(data.depositAmount)}</strong>, descontado do valor total.
            </p>
          )}
        </div>
        {!!data.depositAmount && pub?.pixKey && (
          <PixQr
            label={`Se preferir, pague o sinal agora pelo Pix (${formatMoney(data.depositAmount)})`}
            pix={{ key: pub.pixKey, name: pub.pixName ?? data.clinicName, city: pub.pixCity ?? "Brasil", amount: data.depositAmount, txid: "ORCAMENTO" }}
          />
        )}
      </div>
    );
  }
  if (data.status === "recusado") {
    return (
      <div className="grid gap-2 rounded-2xl border bg-card p-5">
        <h2 className="font-heading text-xl font-semibold">Resposta enviada</h2>
        <p className="text-sm text-muted-foreground">Tudo bem! Se mudar de ideia, é só falar com a clínica.</p>
      </div>
    );
  }

  return (
    <div className="grid gap-5">
      {error && (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}
      <div className="grid gap-3 rounded-2xl border bg-card p-5">
        <div className="flex items-center gap-3">
          <div className="flex size-11 shrink-0 items-center justify-center rounded-full bg-accent text-accent-foreground">
            <FileText className="size-5" />
          </div>
          <div className="min-w-0 break-words">
            <p className="font-medium">{data.clinicName}</p>
            <p className="text-sm text-muted-foreground">Orçamento para {data.clientName}</p>
          </div>
        </div>
        <ul className="grid gap-1.5 border-t pt-3 text-sm">
          {data.items.map((item, index) => (
            <li key={`${item.procedureId}-${index}`} className="flex items-baseline justify-between gap-3">
              <span className="min-w-0 break-words">
                {item.name} <span className="text-xs text-muted-foreground">· {item.durationMin} min</span>
              </span>
              <span className="shrink-0 tabular-nums">{formatMoney(item.price)}</span>
            </li>
          ))}
        </ul>
        {!!data.discount && (
          <div className="flex justify-between border-t pt-2 text-sm">
            <span className="text-muted-foreground">Subtotal</span>
            <span className="tabular-nums">{formatMoney(subtotal)}</span>
          </div>
        )}
        {!!data.discount && (
          <div className="flex justify-between text-sm text-success">
            <span>Desconto</span>
            <span className="tabular-nums">− {formatMoney(data.discount)}</span>
          </div>
        )}
        <div className="flex justify-between border-t pt-2 text-base font-semibold">
          <span>Total</span>
          <span className="tabular-nums">{formatMoney(data.total)}</span>
        </div>
        {!!data.depositAmount && <p className="text-sm text-muted-foreground">Para reservar o horário: sinal de {formatMoney(data.depositAmount)}, descontado do total.</p>}
        {data.notes && <p className="rounded-lg bg-muted px-3 py-2 text-sm break-words">{data.notes}</p>}
        <p className={expired ? "text-sm font-medium text-destructive" : "text-sm text-muted-foreground"}>
          {expired ? "Este orçamento venceu." : `Válido até ${formatDate(new Date(data.validUntil).toISOString().slice(0, 10))}.`}
        </p>
      </div>
      {expired ? (
        <Alert>
          <CircleAlert />
          <AlertDescription>Fale com a clínica para renovar o orçamento.</AlertDescription>
        </Alert>
      ) : (
        <div className="grid gap-2">
          <Button className="h-11 text-base" disabled={pending !== null} onClick={() => answer("aprovar")}>
            {pending === "aprovar" && <Spinner />} Aprovar orçamento
          </Button>
          <Button variant="ghost" className="h-11" disabled={pending !== null} onClick={() => answer("recusar")}>
            {pending === "recusar" && <Spinner />} Não tenho interesse
          </Button>
        </div>
      )}
    </div>
  );
}

function QuoteContent() {
  const params = useSearchParams();
  const clinicId = params.get("c") ?? "";
  const token = params.get("t") ?? "";
  const valid = /^[\w-]{10,40}$/.test(clinicId) && /^[a-z0-9]{16,40}$/.test(token);
  return (
    <>
      <AuthHeader title="Seu orçamento" description="Veja os valores e aprove em 1 toque. A clínica agenda com você em seguida." />
      <div className="mt-8">
        {valid ? (
          <QuoteView key={token} clinicId={clinicId} token={token} />
        ) : (
          <Alert variant="destructive">
            <CircleAlert />
            <AlertDescription>Link incompleto. Abra o endereço exatamente como recebeu.</AlertDescription>
          </Alert>
        )}
      </div>
    </>
  );
}

export default function QuotePage() {
  return (
    <Suspense fallback={<LoadingBlock />}>
      <QuoteContent />
    </Suspense>
  );
}
