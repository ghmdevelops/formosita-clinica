"use client";

import { AppVersion } from "@/components/app-version";
import { BookingLinkBlock } from "@/components/booking-qr-card";
import { Hint } from "@/components/hint";
import { InstallAppButton } from "@/components/install-app-button";
import { OnlineInstantSettings } from "@/components/online-instant-settings";
import { PrivacyAdminCard } from "@/components/privacy-admin-card";
import { ConsentTemplateSettings } from "@/components/consent/consent-template-settings";
import { OwnerSummarySettings } from "@/components/owner-summary-settings";
import { PermissionsSettings } from "@/components/permissions-settings";
import { SecuritySettings } from "@/components/security-settings";
import { useReauth } from "@/components/reauth-dialog";
import { useState } from "react";
import { toast } from "sonner";
import { useSession } from "@/components/auth-provider";
import { AdminOnly, Field, MoneyInput, PageHeader, SubmitButton } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { useMembers } from "@/hooks/use-clinic";
import { announcePixChange, patchItem } from "@/lib/actions";
import { DEFAULT_CREDIT_DAYS, DEFAULT_DEBIT_DAYS } from "@/lib/finance";
import { errorMessage } from "@/lib/firebase";
import { isTime } from "@/lib/online-booking";
import { LOCK_MINUTES, toMinutes } from "@/lib/schedule";
import { cn } from "@/lib/utils";

const WEEK_DAYS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
const SLOT_OPTIONS = [15, 30, 45, 60];

function SettingsContent() {
  const session = useSession();
  const { base, clinic } = session;
  const { adminIds } = useMembers();
  const { ask: confirmIdentity, dialog: reauthDialog } = useReauth("Trocar a chave Pix muda para onde vai o dinheiro dos sinais e pagamentos. Por segurança, digite sua senha para continuar.");
  const canEditPix = session.canRelease;
  const [form, setForm] = useState({
    name: clinic.name,
    openTime: clinic.openTime,
    closeTime: clinic.closeTime,
    slotMinutes: clinic.slotMinutes,
    workDays: clinic.workDays ?? [],
    publicBooking: clinic.publicBooking ?? false,
    onlineInstant: clinic.onlineInstant ?? false,
    onlineInstantStart: clinic.onlineInstantStart ?? "20:00",
    onlineInstantEnd: clinic.onlineInstantEnd ?? clinic.openTime,
    depositPct: String(clinic.depositPct ?? 0),
    noShowDepositPct: String(clinic.noShowDepositPct ?? 30),
    monthlyGoal: clinic.monthlyGoal ?? 0,
    pixKey: clinic.pixKey ?? "",
    pixName: clinic.pixName ?? "",
    pixCity: clinic.pixCity ?? "",
  });
  const [fees, setFees] = useState({
    debito: String(clinic.cardFees?.debito ?? ""),
    credito1: String(clinic.cardFees?.credito1 ?? ""),
    credito2a6: String(clinic.cardFees?.credito2a6 ?? ""),
    credito7a12: String(clinic.cardFees?.credito7a12 ?? ""),
    debitDays: String(clinic.cardDebitDays ?? DEFAULT_DEBIT_DAYS),
    creditDays: String(clinic.cardCreditDays ?? DEFAULT_CREDIT_DAYS),
  });
  const pct = (text: string) => Math.min(30, Math.max(0, Number(text.replace(",", ".")) || 0));
  const days = (text: string, fallback: number) => Math.min(60, Math.max(0, Math.round(Number(text) || fallback)));
  const [pending, setPending] = useState(false);
  const set = (patch: Partial<typeof form>) => setForm((prev) => ({ ...prev, ...patch }));

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const open = toMinutes(form.openTime);
    const close = toMinutes(form.closeTime);
    if (open % LOCK_MINUTES || close % LOCK_MINUTES) {
      toast.error("Use horários em intervalos de 15 minutos (ex.: 08:00, 08:15, 08:30).");
      return;
    }
    if (close <= open) {
      toast.error("O fechamento precisa ser depois da abertura.");
      return;
    }
    if (form.workDays.length === 0) {
      toast.error("Selecione pelo menos um dia de funcionamento.");
      return;
    }
    if (form.publicBooking && form.onlineInstant) {
      if (!isTime(form.onlineInstantStart) || !isTime(form.onlineInstantEnd)) {
        toast.error("Informe a hora em que a marcação na hora começa e a hora em que termina.");
        return;
      }
      if (form.onlineInstantStart === form.onlineInstantEnd) {
        toast.error("O início e o fim da marcação na hora não podem ser iguais.");
        return;
      }
    }
    const pixBefore = { pixKey: clinic.pixKey ?? "", pixName: clinic.pixName ?? "", pixCity: clinic.pixCity ?? "" };
    const pixAfter = { pixKey: form.pixKey.trim(), pixName: form.pixName.trim(), pixCity: form.pixCity.trim() };
    const pixChanged = pixBefore.pixKey !== pixAfter.pixKey || pixBefore.pixName !== pixAfter.pixName || pixBefore.pixCity !== pixAfter.pixCity;
    if (pixChanged) {
      if (!canEditPix) {
        toast.error("Só o administrador altera a chave Pix.");
        return;
      }
      if (!(await confirmIdentity())) return;
    }
    setPending(true);
    try {
      const depositPct = Math.min(100, Math.max(0, Number(form.depositPct.replace(",", ".")) || 0));
      const noShowDepositPct = Math.min(100, Math.max(0, Number(form.noShowDepositPct.replace(",", ".")) || 0));
      await patchItem(`${base}/info`, {
        ...form,
        name: form.name.trim(),
        workDays: [...form.workDays].sort(),
        depositPct,
        noShowDepositPct,
        monthlyGoal: form.monthlyGoal > 0 ? form.monthlyGoal : null,
        pixKey: form.pixKey.trim() || null,
        pixName: form.pixName.trim() || null,
        pixCity: form.pixCity.trim() || null,
        cardFees: { debito: pct(fees.debito), credito1: pct(fees.credito1), credito2a6: pct(fees.credito2a6), credito7a12: pct(fees.credito7a12) },
        cardDebitDays: days(fees.debitDays, DEFAULT_DEBIT_DAYS),
        cardCreditDays: days(fees.creditDays, DEFAULT_CREDIT_DAYS) || DEFAULT_CREDIT_DAYS,
      });
      if (pixChanged) await announcePixChange(session, pixBefore, pixAfter, adminIds.filter((id) => id !== session.uid));
      toast.success(pixChanged ? "Configurações salvas. Os outros administradores foram avisados da troca do Pix." : "Configurações salvas.");
    } catch (error) {
      toast.error(errorMessage(error));
    }
    setPending(false);
  }

  return (
    <>
      <PageHeader title="Configurações" description="Dados da clínica e funcionamento da agenda." />
      <form onSubmit={submit}>
        <Card className="max-w-2xl">
          <CardHeader>
            <CardTitle>Clínica e agenda</CardTitle>
            <CardDescription>O horário e o intervalo definem a grade da agenda e os horários oferecidos no chat.</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4">
            <Field label="Nome da clínica">
              {(id) => <Input id={id} required value={form.name} onChange={(e) => set({ name: e.target.value })} />}
            </Field>
            <div className="grid gap-4 sm:grid-cols-3">
              <Field label="Abre às">
                {(id) => <Input id={id} type="time" step={900} required value={form.openTime} onChange={(e) => set({ openTime: e.target.value })} />}
              </Field>
              <Field label="Fecha às">
                {(id) => <Input id={id} type="time" step={900} required value={form.closeTime} onChange={(e) => set({ closeTime: e.target.value })} />}
              </Field>
              <Field label="Intervalo da grade">
                {(id) => (
                  <Select value={String(form.slotMinutes)} onValueChange={(value) => set({ slotMinutes: Number(value) })}>
                    <SelectTrigger id={id} className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {SLOT_OPTIONS.map((minutes) => (
                        <SelectItem key={minutes} value={String(minutes)}>
                          {minutes} minutos
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              </Field>
            </div>
            <div className="grid gap-1.5">
              <p className="text-sm font-medium">Dias de funcionamento</p>
              <div className="flex flex-wrap gap-1.5">
                {WEEK_DAYS.map((label, day) => {
                  const selected = form.workDays.includes(day);
                  return (
                    <Button
                      key={label}
                      type="button"
                      variant={selected ? "default" : "outline"}
                      aria-pressed={selected}
                      className={cn("w-12", !selected && "text-muted-foreground")}
                      onClick={() => set({ workDays: selected ? form.workDays.filter((d) => d !== day) : [...form.workDays, day] })}
                    >
                      {label}
                    </Button>
                  );
                })}
              </div>
            </div>

            <div className="grid gap-4 border-t pt-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-sm font-medium">Receber pedidos de agendamento pela internet</p>
                  <p className="text-xs text-muted-foreground">
                    Os clientes escolhem procedimento, dia e um horário livre na página pública (e na aba “Agendar consulta” do login). Você recebe o pedido em
                    Solicitações e confirma por contato.
                  </p>
                </div>
                <Switch
                  checked={form.publicBooking}
                  onCheckedChange={(publicBooking) => set({ publicBooking })}
                  aria-label="Receber pedidos de agendamento pela internet"
                />
              </div>
              {form.publicBooking && (
                <OnlineInstantSettings
                  clinicId={session.clinicId}
                  enabled={form.onlineInstant}
                  start={form.onlineInstantStart}
                  end={form.onlineInstantEnd}
                  openTime={form.openTime}
                  onChange={set}
                />
              )}
              <Field
                label="Sinal de reserva (% do valor do procedimento)"
                hint="0 = sem sinal. Quando houver, o cliente é avisado de que o valor é descontado do pagamento no dia do procedimento."
              >
                {(id) => (
                  <Input
                    id={id}
                    inputMode="decimal"
                    className="w-28"
                    value={form.depositPct}
                    onChange={(e) => set({ depositPct: e.target.value })}
                  />
                )}
              </Field>
              <Field
                label="Sinal para quem já faltou (%)"
                hint="Ao agendar um cliente com falta no histórico, o sistema sugere este sinal, mesmo que o sinal geral seja 0."
              >
                {(id) => (
                  <Input id={id} inputMode="decimal" className="w-28" value={form.noShowDepositPct} onChange={(e) => set({ noShowDepositPct: e.target.value })} />
                )}
              </Field>
              <Field label="Meta de receita do mês" hint="Aparece como barra de progresso no Início (administração e gerência).">
                {(id) => <MoneyInput id={id} value={form.monthlyGoal} onChange={(monthlyGoal) => set({ monthlyGoal })} />}
              </Field>
              <div className="grid gap-3 rounded-lg border p-3">
                <p className="text-sm font-medium">Pix para cobrar sinal e saldo (opcional)</p>
                <p className="text-xs text-muted-foreground">
                  O sistema gera o QR Code e o “copia e cola” com o valor certo.
                  <Hint>Aparece no agendamento online e nos atendimentos, e o dinheiro cai direto na sua conta. Se a chave for o telefone, use +55 e o número (ex.: +5511985332879).</Hint>
                  {canEditPix ? (
                    <Hint>Por segurança, trocar a chave pede a sua senha de novo, fica na auditoria e os outros administradores recebem um aviso.</Hint>
                  ) : (
                    " Só o administrador altera a chave Pix (protege os sinais contra desvio)."
                  )}
                </p>
                <div className="grid gap-3 sm:grid-cols-3">
                  <Field label="Chave Pix">{(id) => <Input id={id} disabled={!canEditPix} value={form.pixKey} onChange={(e) => set({ pixKey: e.target.value })} />}</Field>
                  <Field label="Nome do recebedor">
                    {(id) => <Input id={id} disabled={!canEditPix} maxLength={25} placeholder={clinic.name.slice(0, 25)} value={form.pixName} onChange={(e) => set({ pixName: e.target.value })} />}
                  </Field>
                  <Field label="Cidade">
                    {(id) => <Input id={id} disabled={!canEditPix} maxLength={15} placeholder="Taboão da Serra" value={form.pixCity} onChange={(e) => set({ pixCity: e.target.value })} />}
                  </Field>
                </div>
              </div>
              <div className="grid gap-3 rounded-lg border p-3">
                <p className="text-sm font-medium">Maquininha de cartão (taxas e prazos)</p>
                <p className="text-xs text-muted-foreground">
                  Informe as taxas do contrato com a operadora.
                  <Hint>Cada recebimento no cartão passa a gravar a taxa: o lucro do Financeiro sai líquido e o fluxo de caixa mostra quando e quanto cai de verdade. Vale para os pagamentos registrados daqui em diante.</Hint>
                </p>
                <div className="grid gap-3 sm:grid-cols-2 md:grid-cols-4">
                  {(
                    [
                      ["debito", "Débito (%)"],
                      ["credito1", "Crédito à vista (%)"],
                      ["credito2a6", "Crédito 2 a 6x (%)"],
                      ["credito7a12", "Crédito 7 a 12x (%)"],
                    ] as const
                  ).map(([key, label]) => (
                    <Field key={key} label={label}>
                      {(id) => <Input id={id} inputMode="decimal" placeholder="0" value={fees[key]} onChange={(e) => setFees((prev) => ({ ...prev, [key]: e.target.value }))} />}
                    </Field>
                  ))}
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field label="Débito cai em (dias)" hint="Normalmente 1 (D+1).">
                    {(id) => <Input id={id} inputMode="numeric" value={fees.debitDays} onChange={(e) => setFees((prev) => ({ ...prev, debitDays: e.target.value }))} />}
                  </Field>
                  <Field label="Cada parcela do crédito cai a cada (dias)" hint="Normalmente 30. Use 1 se você antecipa os recebíveis.">
                    {(id) => <Input id={id} inputMode="numeric" value={fees.creditDays} onChange={(e) => setFees((prev) => ({ ...prev, creditDays: e.target.value }))} />}
                  </Field>
                </div>
              </div>
              {form.publicBooking && <BookingLinkBlock />}
            </div>
          </CardContent>
          <CardFooter className="justify-end">
            <SubmitButton pending={pending}>Salvar configurações</SubmitButton>
          </CardFooter>
        </Card>
      </form>

      {reauthDialog}

      <SecuritySettings />

      {session.canRelease && <PermissionsSettings />}

      {session.canRelease && <OwnerSummarySettings />}

      <ConsentTemplateSettings />

      <PrivacyAdminCard />

      <Card className="max-w-2xl">
        <CardHeader>
          <CardTitle>Instalar o aplicativo</CardTitle>
          <CardDescription>
            Este sistema é um PWA: funciona como aplicativo no celular, no tablet e no computador, sem loja de apps.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-3">
          <div className="justify-self-start">
            <InstallAppButton />
          </div>
          <ul className="grid list-disc gap-1 pl-5 text-sm text-muted-foreground">
            <li>Android e computador (Chrome/Edge): menu do navegador → “Instalar aplicativo”.</li>
            <li>iPhone e iPad (Safari): botão Compartilhar → “Adicionar à Tela de Início”.</li>
            <li>Para receber alertas no aparelho, abra o sino no topo e toque em “Ativar notificações”.</li>
          </ul>
          <AppVersion />
        </CardContent>
      </Card>
    </>
  );
}

export default function SettingsPage() {
  return (
    <AdminOnly>
      <SettingsContent />
    </AdminOnly>
  );
}
