"use client";

import { Copy } from "lucide-react";
import { BookingQrCard } from "@/components/booking-qr-card";
import { InstallAppButton } from "@/components/install-app-button";
import { PrivacyAdminCard } from "@/components/privacy-admin-card";
import { useState } from "react";
import { toast } from "sonner";
import { useSession } from "@/components/auth-provider";
import { AdminOnly, Field, MoneyInput, PageHeader, SubmitButton } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { patchItem } from "@/lib/actions";
import { errorMessage } from "@/lib/firebase";
import { LOCK_MINUTES, toMinutes } from "@/lib/schedule";
import { appOrigin } from "@/lib/sms-client";
import { cn } from "@/lib/utils";

const WEEK_DAYS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
const SLOT_OPTIONS = [15, 30, 45, 60];

function SettingsContent() {
  const { base, clinic } = useSession();
  const [form, setForm] = useState({
    name: clinic.name,
    openTime: clinic.openTime,
    closeTime: clinic.closeTime,
    slotMinutes: clinic.slotMinutes,
    workDays: clinic.workDays ?? [],
    publicBooking: clinic.publicBooking ?? false,
    depositPct: String(clinic.depositPct ?? 0),
    noShowDepositPct: String(clinic.noShowDepositPct ?? 30),
    monthlyGoal: clinic.monthlyGoal ?? 0,
    pixKey: clinic.pixKey ?? "",
    pixName: clinic.pixName ?? "",
    pixCity: clinic.pixCity ?? "",
  });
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
      });
      toast.success("Configurações salvas.");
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
                  Com a chave preenchida, o sistema gera o QR Code e o “copia e cola” com o valor certo, no agendamento online e nos atendimentos. O dinheiro cai direto
                  na sua conta. Telefone: use +55 e o número (ex.: +5511985332879).
                </p>
                <div className="grid gap-3 sm:grid-cols-3">
                  <Field label="Chave Pix">{(id) => <Input id={id} value={form.pixKey} onChange={(e) => set({ pixKey: e.target.value })} />}</Field>
                  <Field label="Nome do recebedor">
                    {(id) => <Input id={id} maxLength={25} placeholder={clinic.name.slice(0, 25)} value={form.pixName} onChange={(e) => set({ pixName: e.target.value })} />}
                  </Field>
                  <Field label="Cidade">
                    {(id) => <Input id={id} maxLength={15} placeholder="Taboão da Serra" value={form.pixCity} onChange={(e) => set({ pixCity: e.target.value })} />}
                  </Field>
                </div>
              </div>
              {form.publicBooking && (
                <div className="grid gap-2 rounded-lg border bg-muted/40 p-3 text-sm">
                  <p className="font-medium">Link da página de agendamento</p>
                  <code className="rounded bg-background px-2 py-1 text-xs break-all">/agendar</code>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() =>
                        navigator.clipboard.writeText(`${appOrigin()}/agendar`).then(
                          () => toast.success("Link copiado. Divulgue no Instagram, WhatsApp e site."),
                          () => toast.error("Não foi possível copiar."),
                        )
                      }
                    >
                      <Copy /> Copiar link completo
                    </Button>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    É o mesmo endereço da aba “Agendar consulta” da tela de login. A página mostra os procedimentos e profissionais ativos e é atualizada
                    enquanto um administrador está com o sistema aberto.
                  </p>
                </div>
              )}
            </div>
          </CardContent>
          <CardFooter className="justify-end">
            <SubmitButton pending={pending}>Salvar configurações</SubmitButton>
          </CardFooter>
        </Card>
      </form>

      <BookingQrCard />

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
