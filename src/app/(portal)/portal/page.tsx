"use client";

import { CalendarCheck, CalendarPlus, History, Megaphone, MessageCircle, Pin } from "lucide-react";
import Link from "next/link";
import { useState, useSyncExternalStore } from "react";
import { FlowerWatermark } from "@/components/brand-mark";
import { ChatPanel } from "@/components/chat-panel";
import { PortalAppointmentCard, PortalRequestCard } from "@/components/portal/appointment-card";
import { PortalProfile } from "@/components/portal/profile";
import { usePortal } from "@/components/portal-shell";
import { EmptyState, LoadingBlock } from "@/components/shared";
import { ClientAvatar } from "@/components/user-avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useList, useValue } from "@/hooks/use-realtime";
import { storePreference } from "@/lib/cookie-consent";
import { formatDateTime, formatMoney, todayISO } from "@/lib/format";
import type { Account, ChatThread, ClientNotice, NoticePriority, PortalAppointment, PortalRequest, WithId } from "@/lib/types";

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

// Sem os cookies de preferencias a marca vale so enquanto a tela esta aberta (nada e guardado no aparelho).
let seenThisVisit = 0;

function readSeen(): number {
  try {
    return Math.max(seenThisVisit, Number(localStorage.getItem(SEEN_KEY) ?? 0));
  } catch {
    return seenThisVisit;
  }
}

function markNoticesSeen(timestamp: number) {
  seenThisVisit = timestamp;
  storePreference(SEEN_KEY, String(timestamp));
  window.dispatchEvent(new Event(SEEN_EVENT));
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
            <CardTitle className="flex flex-wrap items-center gap-2 [overflow-wrap:anywhere]">
              {notice.pinned && <Pin className="size-4 shrink-0 text-primary" aria-label="Fixado" />}
              {notice.title}
              {notice.priority !== "info" && (
                <Badge variant={notice.priority === "urgente" ? "destructive" : "secondary"}>{NOTICE_LABEL[notice.priority]}</Badge>
              )}
            </CardTitle>
            <p className="text-xs text-muted-foreground">{formatDateTime(notice.createdAt)}</p>
          </CardHeader>
          <CardContent>
            <p className="text-sm break-words whitespace-pre-line">{notice.body}</p>
          </CardContent>
        </Card>
      ))}
    </>
  );
}

export default function PortalPage() {
  const { base, uid, name, clinicId } = usePortal();
  const { data, loading } = useList<PortalAppointment>(`${base}/portal/${uid}/appointments`);
  const requests = useList<PortalRequest>(`${base}/portal/${uid}/requests`);
  const account = useValue<Account>(`${base}/accounts/${uid}`).data;
  const thread = useValue<ChatThread>(`${base}/chats/${uid}`).data;
  const [today] = useState(todayISO);
  const [now] = useState(Date.now);
  const [tab, setTab] = useState("agenda");
  // Mensagem ja escrita na conversa (duvida, remarcar, cancelar). O id forca o campo a recomecar a cada atalho.
  const [prefill, setPrefill] = useState<{ id: number; text: string }>({ id: 0, text: "" });
  const ask = (text: string) => {
    setPrefill((previous) => ({ id: previous.id + 1, text }));
    setTab("conversa");
  };
  const unreadChat = thread?.unreadClient ?? 0;
  // Pedidos ainda sem resposta (ou recusados) dos ultimos 45 dias; os confirmados ja aparecem como atendimento.
  const pendingRequests = requests.data
    .filter((item) => item.status !== "confirmado" && now - item.createdAt < 45 * 86_400_000)
    .sort((a, b) => b.createdAt - a.createdAt);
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
      <section className="relative overflow-hidden rounded-3xl border border-border/70 bg-card p-4 sm:p-5">
        <div aria-hidden className="pointer-events-none absolute -top-24 -right-16 size-60 rounded-full bg-primary/15 blur-3xl" />
        <FlowerWatermark className="-right-12 -bottom-20 size-64 text-leaf opacity-[0.11] sm:hidden dark:opacity-[0.1]" />
        <div className="relative flex flex-wrap items-center gap-3">
          <button type="button" onClick={() => setTab("dados")} aria-label="Abrir meu perfil" className="rounded-full focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none">
            <ClientAvatar base={base} uid={uid} name={name} avatar={account?.avatar} className="size-12 text-base" />
          </button>
          <div className="min-w-0 flex-1">
            <h1 className="truncate font-heading text-xl font-semibold">Olá, {name.split(" ")[0]}</h1>
            <p className="text-sm text-muted-foreground">Seus agendamentos, quem vai atender você e a conversa com a clínica.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => ask("")}>
              <MessageCircle /> Falar com a clínica
            </Button>
            <Button asChild>
              <Link href={`/agendar?c=${clinicId}`}>
                <CalendarPlus /> Pedir novo horário
              </Link>
            </Button>
          </div>
        </div>
      </section>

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
          <TabsTrigger value="conversa">
            Conversa
            {unreadChat > 0 && tab !== "conversa" && (
              <span className="ml-1.5 rounded-full bg-primary px-1.5 text-[10px] leading-4 font-semibold text-primary-foreground">{unreadChat}</span>
            )}
          </TabsTrigger>
          <TabsTrigger value="dados">Meu perfil</TabsTrigger>
        </TabsList>

        <TabsContent value="avisos" className="grid gap-3">
          {noticesQuery.loading ? <LoadingBlock /> : <NoticeCards notices={notices} />}
        </TabsContent>

        <TabsContent value="agenda" className="grid gap-3">
          {pendingRequests.map((item) => (
            <PortalRequestCard key={item.id} item={item} onAsk={ask} />
          ))}
          {loading ? (
            <LoadingBlock />
          ) : upcoming.length === 0 ? (
            pendingRequests.length === 0 && (
              <EmptyState icon={CalendarCheck} title="Nenhum horário marcado" description="Peça um horário pela página de agendamento. A clínica responde por aqui e confirma com você.">
                <Button asChild>
                  <Link href={`/agendar?c=${clinicId}`}>Pedir um horário</Link>
                </Button>
              </EmptyState>
            )
          ) : (
            upcoming.map((item) => <PortalAppointmentCard key={item.id} item={item} onAsk={ask} />)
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
                <PortalAppointmentCard key={item.id} item={item} onAsk={ask} />
              ))}
              {others.length > 0 && <p className="mt-2 text-sm font-medium text-muted-foreground">Cancelados e faltas</p>}
              {others.map((item) => (
                <PortalAppointmentCard key={item.id} item={item} onAsk={ask} />
              ))}
            </>
          )}
        </TabsContent>

        <TabsContent value="conversa">
          <ChatPanel
            key={prefill.id}
            initialText={prefill.text}
            base={base}
            threadUid={uid}
            viewer="cliente"
            author={{ uid, name }}
            clientName={name}
            className="h-[calc(100dvh-18rem)] min-h-96"
          />
        </TabsContent>

        <TabsContent value="dados">
          <PortalProfile />
        </TabsContent>
      </Tabs>
    </>
  );
}
