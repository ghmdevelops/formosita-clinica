"use client";

import { CalendarCheck, CalendarPlus, History, Megaphone, MessageCircle, Pin } from "lucide-react";
import Link from "next/link";
import { useState, useSyncExternalStore } from "react";
import { toast } from "sonner";
import { StatusBadge } from "@/components/agenda/appointment-details";
import { ChatPanel } from "@/components/chat-panel";
import { usePortal } from "@/components/portal-shell";
import { ConfirmDialog, EmptyState, Field, LoadingBlock, PageHeader, PhoneInput, SubmitButton } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useList } from "@/hooks/use-realtime";
import { exportMyData, patchItem, requestPrivacy } from "@/lib/actions";
import { errorMessage } from "@/lib/firebase";
import { downloadJson, formatDateLong, formatDateTime, formatMoney, todayISO } from "@/lib/format";
import { isValidPhone } from "@/lib/sms";
import type { ClientNotice, NoticePriority, PortalAppointment, WithId } from "@/lib/types";
import { Badge } from "@/components/ui/badge";

const NOTICE_LABEL: Record<NoticePriority, string> = { info: "Informativo", importante: "Importante", urgente: "Urgente" };

// "Visto ate": guardado neste aparelho para mostrar quantos avisos novos ha desde a ultima visita a aba.
const SEEN_KEY = "formosita:portal-notices-seen";
const SEEN_EVENT = "formosita:portal-notices-seen";

function subscribeSeen(onChange: () => void) {
  window.addEventListener("storage", onChange);
  window.addEventListener(SEEN_EVENT, onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener(SEEN_EVENT, onChange);
  };
}

function readSeen(): number {
  try {
    return Number(localStorage.getItem(SEEN_KEY) ?? 0);
  } catch {
    return 0;
  }
}

function markNoticesSeen(timestamp: number) {
  try {
    localStorage.setItem(SEEN_KEY, String(timestamp));
    window.dispatchEvent(new Event(SEEN_EVENT));
  } catch {
    // Armazenamento bloqueado: o contador apenas nao zera.
  }
}

function NoticeCards({ notices }: { notices: WithId<ClientNotice>[] }) {
  if (notices.length === 0) {
    return <EmptyState icon={Megaphone} title="Nenhum aviso" description="Os comunicados da clínica para os clientes aparecem aqui." />;
  }
  return (
    <>
      {notices.map((notice) => (
        <Card key={notice.id} size="sm">
          <CardHeader>
            <CardTitle className="flex flex-wrap items-center gap-2">
              {notice.pinned && <Pin className="size-4 text-primary" aria-label="Fixado" />}
              {notice.title}
              {notice.priority !== "info" && (
                <Badge variant={notice.priority === "urgente" ? "destructive" : "secondary"}>{NOTICE_LABEL[notice.priority]}</Badge>
              )}
            </CardTitle>
            <p className="text-xs text-muted-foreground">{formatDateTime(notice.createdAt)}</p>
          </CardHeader>
          <CardContent>
            <p className="text-sm whitespace-pre-line">{notice.body}</p>
          </CardContent>
        </Card>
      ))}
    </>
  );
}

function AppointmentCard({ item }: { item: WithId<PortalAppointment> }) {
  return (
    <Card size="sm">
      <CardContent className="grid gap-1.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="font-medium first-letter:uppercase">{formatDateLong(item.date)}</p>
          <StatusBadge status={item.status} />
        </div>
        <p className="text-sm">
          <span className="font-semibold tabular-nums">
            {item.start}–{item.end}
          </span>{" "}
          · {item.procedureName}
        </p>
        <p className="text-sm text-muted-foreground">
          Com {item.professionalName} · {formatMoney(item.price)}
        </p>
        {item.deposit ? (
          <p className="rounded-lg bg-muted px-2.5 py-1.5 text-xs text-muted-foreground">
            Sinal de reserva: <strong className="text-foreground">{formatMoney(item.deposit)}</strong> ·{" "}
            {item.depositPaid ? "recebido" : "pendente"} · é descontado do valor no dia do procedimento.
          </p>
        ) : null}
      </CardContent>
    </Card>
  );
}

function MyData() {
  const { base, uid, name, email, phone } = usePortal();
  const [form, setForm] = useState({ name, phone: phone ?? "" });
  const [pending, setPending] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (form.phone.trim() && !isValidPhone(form.phone)) {
      toast.error("Informe um celular válido, com DDD.");
      return;
    }
    setPending(true);
    try {
      await patchItem(`${base}/accounts/${uid}`, { name: form.name.trim(), phone: form.phone.trim() || null });
      toast.success("Dados atualizados.");
    } catch (error) {
      toast.error(errorMessage(error));
    }
    setPending(false);
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Meus dados</CardTitle>
        <CardDescription>Seu acesso mostra apenas os seus agendamentos e a conversa com a clínica.</CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={submit} className="grid max-w-md gap-4">
          <Field label="Nome">{(id) => <Input id={id} required minLength={2} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />}</Field>
          <Field label="Celular (WhatsApp)">
            {(id) => <PhoneInput id={id} value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />}
          </Field>
          <Field label="E-mail">{(id) => <Input id={id} value={email} disabled readOnly />}</Field>
          <SubmitButton pending={pending} className="justify-self-start">
            Salvar
          </SubmitButton>
        </form>

        <div className="mt-8 grid max-w-md gap-3 border-t pt-6">
          <p className="text-sm font-medium">Privacidade (LGPD)</p>
          <p className="text-sm text-muted-foreground">
            Você pode baixar uma cópia dos seus dados ou pedir a exclusão deles. Veja como cuidamos dos seus dados na{" "}
            <Link href="/privacidade" target="_blank" className="text-primary underline underline-offset-4">
              Política de Privacidade
            </Link>
            .
          </p>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              onClick={() =>
                exportMyData({ base, uid }).then(
                  (data) => downloadJson("meus-dados-formosita.json", data),
                  (error) => toast.error(errorMessage(error)),
                )
              }
            >
              Baixar meus dados
            </Button>
            <ConfirmDialog
              trigger={<Button variant="outline">Solicitar exclusão dos meus dados</Button>}
              title="Solicitar a exclusão dos seus dados?"
              description="A clínica recebe o pedido e responde no prazo da lei. Dados que a lei manda guardar (como registros financeiros) podem ser mantidos."
              confirmLabel="Enviar pedido"
              destructive
              onConfirm={() =>
                requestPrivacy({ base, uid, name, email }, "exclusao").then(
                  () => toast.success("Pedido enviado. A clínica entrará em contato."),
                  (error) => toast.error(errorMessage(error)),
                )
              }
            />
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

export default function PortalPage() {
  const { base, uid, name, clinicId } = usePortal();
  const { data, loading } = useList<PortalAppointment>(`${base}/portal/${uid}/appointments`);
  const [today] = useState(todayISO);
  const [tab, setTab] = useState("agenda");
  const noticesQuery = useList<ClientNotice>(`${base}/clientNotices`);
  const seen = useSyncExternalStore(subscribeSeen, readSeen, () => 0);

  const notices = [...noticesQuery.data].sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.createdAt - a.createdAt);
  const unreadNotices = notices.filter((notice) => notice.createdAt > seen).length;
  const changeTab = (value: string) => {
    setTab(value);
    if (value === "avisos" && notices.length > 0) markNoticesSeen(Math.max(...notices.map((notice) => notice.createdAt)));
  };

  const byDate = (a: PortalAppointment, b: PortalAppointment) => `${a.date}${a.start}`.localeCompare(`${b.date}${b.start}`);
  const open = (item: PortalAppointment) => item.status === "agendado" || item.status === "confirmado";
  const upcoming = data.filter((item) => open(item) && item.date >= today).sort(byDate);
  const done = data.filter((item) => item.status === "concluido").sort((a, b) => byDate(b, a));
  const others = data.filter((item) => !open(item) && item.status !== "concluido").sort((a, b) => byDate(b, a));
  const spent = done.reduce((sum, item) => sum + item.price, 0);

  return (
    <>
      <PageHeader title={`Olá, ${name.split(" ")[0]}`} description="Seus agendamentos, seu histórico e a conversa com a clínica.">
        <Button variant="outline" onClick={() => setTab("conversa")}>
          <MessageCircle /> Falar com a clínica
        </Button>
        <Button asChild>
          <Link href={`/agendar?c=${clinicId}`}>
            <CalendarPlus /> Pedir novo horário
          </Link>
        </Button>
      </PageHeader>

      <Tabs value={tab} onValueChange={changeTab}>
        <TabsList className="h-auto! w-full flex-wrap justify-start">
          <TabsTrigger value="agenda">Agendamentos</TabsTrigger>
          <TabsTrigger value="historico">Histórico</TabsTrigger>
          <TabsTrigger value="avisos">
            Avisos
            {unreadNotices > 0 && tab !== "avisos" && (
              <span className="ml-1.5 rounded-full bg-primary px-1.5 text-[10px] leading-4 font-semibold text-primary-foreground">{unreadNotices}</span>
            )}
          </TabsTrigger>
          <TabsTrigger value="conversa">Conversa</TabsTrigger>
          <TabsTrigger value="dados">Meus dados</TabsTrigger>
        </TabsList>

        <TabsContent value="avisos" className="grid gap-3">
          {noticesQuery.loading ? <LoadingBlock /> : <NoticeCards notices={notices} />}
        </TabsContent>

        <TabsContent value="agenda" className="grid gap-3">
          {loading ? (
            <LoadingBlock />
          ) : upcoming.length === 0 ? (
            <EmptyState
              icon={CalendarCheck}
              title="Nenhum horário marcado"
              description="Peça um horário pela página de agendamento. A clínica entra em contato para confirmar."
            >
              <Button asChild>
                <Link href={`/agendar?c=${clinicId}`}>Pedir um horário</Link>
              </Button>
            </EmptyState>
          ) : (
            upcoming.map((item) => <AppointmentCard key={item.id} item={item} />)
          )}
        </TabsContent>

        <TabsContent value="historico" className="grid gap-3">
          {loading ? (
            <LoadingBlock />
          ) : done.length === 0 && others.length === 0 ? (
            <EmptyState icon={History} title="Nada por aqui ainda" description="Os procedimentos que você já fez aparecem nesta lista." />
          ) : (
            <>
              {done.length > 0 && (
                <p className="text-sm text-muted-foreground">
                  {done.length} procedimento(s) realizado(s) · {formatMoney(spent)} no total
                </p>
              )}
              {done.map((item) => (
                <AppointmentCard key={item.id} item={item} />
              ))}
              {others.length > 0 && <p className="mt-2 text-sm font-medium text-muted-foreground">Cancelados e faltas</p>}
              {others.map((item) => (
                <AppointmentCard key={item.id} item={item} />
              ))}
            </>
          )}
        </TabsContent>

        <TabsContent value="conversa">
          <ChatPanel
            base={base}
            threadUid={uid}
            viewer="cliente"
            author={{ uid, name }}
            clientName={name}
            className="h-[calc(100dvh-18rem)] min-h-96"
          />
        </TabsContent>

        <TabsContent value="dados">
          <MyData />
        </TabsContent>
      </Tabs>
    </>
  );
}
