"use client";

import { Clock, Copy, MessageSquareShare, Send, Trash2, UserCheck } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { useSession } from "@/components/auth-provider";
import { ClientForm } from "@/components/clients/client-form";
import { ConfirmDialog, Field, PhoneInput, Spinner } from "@/components/shared";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { useList } from "@/hooks/use-realtime";
import { createIntakeLink, removeItem } from "@/lib/actions";
import { errorMessage } from "@/lib/firebase";
import { formatDate, formatDateTime } from "@/lib/format";
import { intakeMessage, intakeUrl, isValidPhone } from "@/lib/sms";
import { appOrigin, sendSingleSms } from "@/lib/sms-client";
import type { IntakeLink, WithId } from "@/lib/types";

/** Gera a ficha, monta o link e envia por SMS (ou abre o app de mensagens se nao houver provedor configurado). */
export function IntakeSendDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const session = useSession();
  const [form, setForm] = useState({ name: "", phone: "", email: "" });
  const [pending, setPending] = useState<"sms" | "link" | null>(null);

  const bind = (key: keyof typeof form) => ({
    value: form[key],
    onChange: (event: React.ChangeEvent<HTMLInputElement>) => setForm((prev) => ({ ...prev, [key]: event.target.value })),
  });

  async function submit(mode: "sms" | "link") {
    if (form.name.trim().length < 2 || !isValidPhone(form.phone)) {
      toast.error("Informe o nome e um celular válido, com DDD.");
      return;
    }
    setPending(mode);
    try {
      const token = await createIntakeLink(session, form);
      const url = intakeUrl(appOrigin(), session.clinicId, token);
      if (mode === "link") {
        await navigator.clipboard.writeText(url).catch(() => undefined);
        toast.success("Link copiado. Cole no WhatsApp ou onde preferir.");
      } else {
        const outcome = await sendSingleSms(session, "cliente", form.phone, intakeMessage(session.clinic.name, form.name, url));
        toast.success(outcome === "enviado" ? `SMS enviado para ${form.name.split(" ")[0]}.` : "Sem SMS automático ativado: abrimos o WhatsApp com a mensagem pronta (e copiamos o texto). É só enviar.");
      }
      setForm({ name: "", phone: "", email: "" });
      onOpenChange(false);
    } catch (error) {
      toast.error(errorMessage(error));
    }
    setPending(null);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Enviar ficha de cadastro</DialogTitle>
          <DialogDescription>
            A pessoa recebe um link por SMS, completa os próprios dados e eles voltam para você revisar e cadastrar. O link vale 7 dias.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-4">
          <Field label="Nome">{(id) => <Input id={id} autoComplete="off" {...bind("name")} />}</Field>
          <Field label="Celular">{(id) => <PhoneInput id={id} {...bind("phone")} />}</Field>
          <Field label="E-mail (opcional)">{(id) => <Input id={id} type="email" {...bind("email")} />}</Field>
        </div>
        <DialogFooter>
          <Button type="button" variant="outline" disabled={pending !== null} onClick={() => submit("link")}>
            {pending === "link" ? <Spinner /> : <Copy />} Só gerar link
          </Button>
          <Button type="button" disabled={pending !== null} onClick={() => submit("sms")}>
            {pending === "sms" ? <Spinner /> : <Send />} Enviar por SMS
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Fichas aguardando revisao (a pessoa ja preencheu) e fichas enviadas que ainda nao voltaram. */
export function IntakePanel() {
  const session = useSession();
  const { base } = session;
  const filled = useList<IntakeLink>(`${base}/intakeLinks`, { orderBy: "status", equalTo: "preenchido" });
  const waiting = useList<IntakeLink>(`${base}/intakeLinks`, { orderBy: "status", equalTo: "enviado" });
  const [reviewing, setReviewing] = useState<WithId<IntakeLink> | null>(null);
  const [now] = useState(Date.now);

  const received = [...filled.data].sort((a, b) => (b.response?.filledAt ?? 0) - (a.response?.filledAt ?? 0));
  const pendingLinks = [...waiting.data].sort((a, b) => b.createdAt - a.createdAt);
  if (received.length === 0 && pendingLinks.length === 0) return null;

  const remove = (token: string, message: string) =>
    removeItem(`${base}/intakeLinks/${token}`).then(
      () => toast.success(message),
      (error) => toast.error(errorMessage(error)),
    );

  async function resend(link: WithId<IntakeLink>) {
    try {
      const url = intakeUrl(appOrigin(), session.clinicId, link.id);
      const outcome = await sendSingleSms(session, "cliente", link.phone, intakeMessage(session.clinic.name, link.name, url));
      toast.success(outcome === "enviado" ? "SMS reenviado." : "Sem SMS automático ativado: abrimos o WhatsApp com a mensagem pronta (e copiamos o texto). É só enviar.");
    } catch (error) {
      toast.error(errorMessage(error));
    }
  }

  return (
    <>
      {received.length > 0 && (
        <Card className="ring-primary/30">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <UserCheck className="size-4 text-primary" /> Fichas recebidas
              <Badge>{received.length}</Badge>
            </CardTitle>
            <CardDescription>Essas pessoas já preencheram o cadastro. Revise os dados e conclua.</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-2">
            {received.map((link) => (
              <div key={link.id} className="flex flex-wrap items-center gap-2 rounded-lg border px-3 py-2">
                <div className="min-w-0 flex-1 text-sm">
                  <p className="truncate font-medium">{link.response?.name ?? link.name}</p>
                  <p className="truncate text-xs text-muted-foreground">
                    {link.response?.phone ?? link.phone}
                    {link.response?.filledAt ? ` · enviada em ${formatDateTime(link.response.filledAt)}` : ""}
                  </p>
                </div>
                <ConfirmDialog
                  trigger={
                    <Button variant="ghost" size="icon-sm" aria-label="Descartar ficha">
                      <Trash2 />
                    </Button>
                  }
                  title="Descartar esta ficha?"
                  description="Os dados enviados pela pessoa serão apagados e ela não entra na lista de clientes."
                  confirmLabel="Descartar"
                  destructive
                  onConfirm={() => remove(link.id, "Ficha descartada.")}
                />
                <Button size="sm" onClick={() => setReviewing(link)}>
                  Revisar e cadastrar
                </Button>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      {pendingLinks.length > 0 && (
        <Card size="sm">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Clock className="size-4 text-muted-foreground" /> Aguardando preenchimento
              <Badge variant="secondary">{pendingLinks.length}</Badge>
            </CardTitle>
          </CardHeader>
          <CardContent className="grid gap-1.5">
            {pendingLinks.map((link) => (
              <div key={link.id} className="flex flex-wrap items-center gap-2 text-sm">
                <span className="min-w-0 flex-1 truncate">
                  <span className="font-medium">{link.name}</span>{" "}
                  <span className="text-muted-foreground">
                    · {link.phone} · {link.expiresAt < now ? "expirada" : `vale até ${formatDate(new Date(link.expiresAt).toISOString().slice(0, 10))}`}
                  </span>
                </span>
                <Button variant="outline" size="sm" onClick={() => resend(link)}>
                  <MessageSquareShare /> Reenviar
                </Button>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label="Copiar link"
                  onClick={() =>
                    navigator.clipboard.writeText(intakeUrl(appOrigin(), session.clinicId, link.id)).then(
                      () => toast.success("Link copiado."),
                      () => toast.error("Não foi possível copiar."),
                    )
                  }
                >
                  <Copy />
                </Button>
                <ConfirmDialog
                  trigger={
                    <Button variant="ghost" size="icon-sm" aria-label="Excluir ficha">
                      <Trash2 />
                    </Button>
                  }
                  title="Excluir este link?"
                  description="O link enviado deixa de funcionar."
                  confirmLabel="Excluir"
                  destructive
                  onConfirm={() => remove(link.id, "Link excluído.")}
                />
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      <Dialog open={reviewing !== null} onOpenChange={(value) => !value && setReviewing(null)}>
        <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Revisar ficha</DialogTitle>
            <DialogDescription>Confira os dados enviados pela pessoa e salve para cadastrar como cliente.</DialogDescription>
          </DialogHeader>
          {reviewing && (
            <ClientForm
              client={null}
              intakeToken={reviewing.id}
              initial={{
                name: reviewing.response?.name ?? reviewing.name,
                phone: reviewing.response?.phone ?? reviewing.phone,
                email: reviewing.response?.email ?? reviewing.email,
                birthDate: reviewing.response?.birthDate,
                notes: reviewing.response?.notes,
              }}
              onDone={() => setReviewing(null)}
            />
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
