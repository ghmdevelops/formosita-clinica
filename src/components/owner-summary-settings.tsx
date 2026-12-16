"use client";

import { Send } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { useAuth, useSession } from "@/components/auth-provider";
import { requestSummaryEmail } from "@/components/finance/owner-summary";
import { Hint } from "@/components/hint";
import { Field, PhoneInput, Spinner, SubmitButton } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { useList } from "@/hooks/use-realtime";
import { patchItem } from "@/lib/actions";
import { errorMessage } from "@/lib/firebase";
import { formatDateTime, formatPhone, monthLabel } from "@/lib/format";
import { invalidEmails } from "@/lib/owner-summary";
import { digitsOnly, isValidPhone } from "@/lib/sms";

interface SummaryLogEntry {
  at: number;
  to?: string;
  error?: string;
}

/**
 * Configuracoes do resumo mensal do dono (so o administrador): e-mail automatico no dia 1 e o WhatsApp do dono para o botao de enviar.
 * O calculo e o texto estao em lib/owner-summary.ts; o envio, nas rotas /api/owner-summary e /api/cron/owner-summary.
 */
export function OwnerSummarySettings() {
  const session = useSession();
  const { user } = useAuth();
  const { base, clinic } = session;
  const log = useList<SummaryLogEntry>(`${base}/summaryLog`);
  const [enabled, setEnabled] = useState(clinic.summaryEnabled ?? false);
  const [emails, setEmails] = useState(clinic.summaryEmails ?? "");
  const [phone, setPhone] = useState(formatPhone(clinic.summaryPhone ?? ""));
  const [pending, setPending] = useState(false);
  const [sending, setSending] = useState(false);

  const last = [...log.data].sort((a, b) => b.id.localeCompare(a.id))[0];

  async function save(event: React.FormEvent) {
    event.preventDefault();
    const wrong = invalidEmails(emails);
    if (wrong.length > 0) return void toast.error(`E-mail inválido: ${wrong.join(", ")}.`);
    if (phone.trim() && !isValidPhone(phone)) return void toast.error("WhatsApp inválido. Use o DDD, ex.: (11) 90000-0000.");
    setPending(true);
    try {
      await patchItem(`${base}/info`, { summaryEnabled: enabled, summaryEmails: emails.trim() || null, summaryPhone: digitsOnly(phone) || null });
      toast.success(enabled ? "Salvo. O resumo chega por e-mail no dia 1 de cada mês." : "Salvo. O envio automático está desligado.");
    } catch (error) {
      toast.error(errorMessage(error));
    }
    setPending(false);
  }

  async function sendNow() {
    if (!user) return;
    setSending(true);
    try {
      const to = await requestSummaryEmail(await user.getIdToken(), session.clinicId, "configured");
      toast.success(`Resumo do mês passado enviado para ${to}.`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível enviar.");
    }
    setSending(false);
  }

  return (
    <form onSubmit={save}>
      <Card className="max-w-2xl">
        <CardHeader>
          <CardTitle>Resumo mensal do dono</CardTitle>
          <CardDescription>
            Faturamento, atendimentos, ticket médio, faltas e estoque baixo do mês, sem precisar abrir o sistema.
            <Hint>
              No dia 1 de cada mês, de manhã (horário de Brasília), o sistema manda por e-mail o resumo do mês que acabou. O WhatsApp não tem envio automático: o botão “Enviar por WhatsApp” do Financeiro abre a conversa com o texto
              pronto. O e-mail automático precisa do serviço de e-mail ligado na hospedagem (veja o README).
            </Hint>
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-sm font-medium">Enviar o resumo por e-mail todo mês</p>
              <p className="text-xs text-muted-foreground">Sempre do mês anterior, no dia 1.</p>
            </div>
            <Switch checked={enabled} onCheckedChange={setEnabled} aria-label="Enviar o resumo mensal por e-mail" />
          </div>
          <Field label="Receber em" hint="Um ou mais e-mails, separados por vírgula. Vazio = o e-mail dos donos e sócios marcados em Equipe.">
            {(id) => <Input id={id} type="text" inputMode="email" autoComplete="off" placeholder="dono@suaclinica.com.br" value={emails} onChange={(event) => setEmails(event.target.value)} />}
          </Field>
          <Field label="WhatsApp do dono (opcional)" hint="O botão “Enviar por WhatsApp” já abre a conversa com este número.">
            {(id) => <PhoneInput id={id} value={phone} onChange={(event) => setPhone(event.target.value)} />}
          </Field>
          {last && (
            <p className={last.error ? "text-sm text-destructive" : "text-sm text-muted-foreground"}>
              Último envio automático: <span className="first-letter:uppercase">{monthLabel(last.id)}</span> ·{" "}
              {last.error ? `falhou (${last.error})` : `enviado para ${last.to} em ${formatDateTime(last.at)}`}.
            </p>
          )}
        </CardContent>
        <CardFooter className="flex-wrap justify-between gap-2">
          <Button type="button" variant="outline" onClick={sendNow} disabled={sending || pending}>
            {sending ? <Spinner /> : <Send />} Enviar o do mês passado agora
          </Button>
          <SubmitButton pending={pending}>Salvar</SubmitButton>
        </CardFooter>
      </Card>
    </form>
  );
}
