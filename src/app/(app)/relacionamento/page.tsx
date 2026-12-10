"use client";

import { addDays } from "date-fns";
import { Cake, MessageCircle, MessageSquareText, UserRoundX } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { useSession } from "@/components/auth-provider";
import { EmptyState, LoadingBlock, PageHeader } from "@/components/shared";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useAppointmentsBetween, useClients } from "@/hooks/use-clinic";
import { errorMessage } from "@/lib/firebase";
import { formatDate, toISODate, todayISO } from "@/lib/format";
import { birthdayMessage, comebackMessage, toE164BR } from "@/lib/sms";
import { appOrigin, sendSingleSms } from "@/lib/sms-client";
import type { Client, WithId } from "@/lib/types";

/** Aniversariantes do mes e clientes que sumiram (sem atendimento ha 60/90 dias), com mensagem pronta por WhatsApp ou SMS. */
export default function RelationshipPage() {
  const session = useSession();
  const { clients, loading } = useClients();
  const [today] = useState(todayISO);
  const [range] = useState(() => ({ start: toISODate(addDays(new Date(), -365)), end: todayISO() }));
  const visits = useAppointmentsBetween(range.start, range.end);
  const [days, setDays] = useState<60 | 90>(60);
  const [busy, setBusy] = useState<string | null>(null);

  const month = today.slice(5, 7);
  const birthdays = clients
    .filter((client) => client.birthDate?.slice(5, 7) === month)
    .sort((a, b) => (a.birthDate ?? "").slice(8).localeCompare((b.birthDate ?? "").slice(8)));

  const lastVisit = new Map<string, string>();
  for (const item of visits.data) {
    if (item.status === "concluido" && item.date > (lastVisit.get(item.clientId) ?? "")) lastVisit.set(item.clientId, item.date);
  }
  const cutoff = toISODate(addDays(new Date(), -days));
  const gone = clients
    .flatMap((client) => {
      const last = lastVisit.get(client.id);
      return last && last < cutoff ? [{ client, last }] : [];
    })
    .sort((a, b) => a.last.localeCompare(b.last));

  const whatsapp = (client: WithId<Client>, text: string) => {
    const phone = toE164BR(client.phone);
    if (!phone) return void toast.error("Este cliente não tem um celular válido.");
    window.open(`https://wa.me/${phone.replace(/\D/g, "")}?text=${encodeURIComponent(text)}`, "_blank", "noopener");
  };
  async function sms(client: WithId<Client>, text: string) {
    setBusy(client.id);
    try {
      const outcome = await sendSingleSms(session, "cliente", client.phone, text);
      toast.success(outcome === "enviado" ? "SMS enviado." : "Sem SMS automático ativado: abrimos o WhatsApp com a mensagem pronta (e copiamos o texto). É só enviar.");
    } catch (error) {
      toast.error(errorMessage(error));
    }
    setBusy(null);
  }

  const actions = (client: WithId<Client>, text: string) => (
    <div className="flex gap-1.5">
      <Button variant="outline" size="sm" onClick={() => whatsapp(client, text)}>
        <MessageCircle /> WhatsApp
      </Button>
      <Button variant="outline" size="sm" disabled={busy === client.id} onClick={() => sms(client, text)}>
        <MessageSquareText /> SMS
      </Button>
    </div>
  );

  return (
    <>
      <PageHeader title="Relacionamento" description="Aniversariantes do mês e clientes que não voltam: mensagem pronta para enviar em um toque." />
      {loading ? (
        <LoadingBlock />
      ) : (
        <Tabs defaultValue="aniversarios">
          <TabsList>
            <TabsTrigger value="aniversarios">Aniversariantes{birthdays.length > 0 && ` (${birthdays.length})`}</TabsTrigger>
            <TabsTrigger value="sumidos">Clientes sumidos{gone.length > 0 && ` (${gone.length})`}</TabsTrigger>
          </TabsList>

          <TabsContent value="aniversarios" className="grid gap-2">
            {birthdays.length === 0 ? (
              <EmptyState icon={Cake} title="Nenhum aniversariante neste mês" description="A data de nascimento é obrigatória no cadastro, então eles aparecem aqui automaticamente." />
            ) : (
              birthdays.map((client) => {
                const isToday = client.birthDate?.slice(5) === today.slice(5);
                return (
                  <div key={client.id} className="flex flex-wrap items-center gap-2 rounded-lg border bg-card px-3 py-2 text-sm">
                    <span className="w-14 shrink-0 font-medium tabular-nums">{client.birthDate && formatDate(client.birthDate, "dd/MM")}</span>
                    <span className="min-w-0 flex-1 truncate">{client.name}</span>
                    {isToday && <Badge>Hoje!</Badge>}
                    {actions(client, birthdayMessage(session.clinic.name, client.name))}
                  </div>
                );
              })
            )}
          </TabsContent>

          <TabsContent value="sumidos" className="grid gap-2">
            <div className="flex gap-2" role="group" aria-label="Sem atendimento há">
              {([60, 90] as const).map((value) => (
                <Button key={value} size="sm" variant={days === value ? "default" : "outline"} aria-pressed={days === value} onClick={() => setDays(value)}>
                  Há mais de {value} dias
                </Button>
              ))}
            </div>
            {visits.loading ? (
              <LoadingBlock />
            ) : gone.length === 0 ? (
              <EmptyState icon={UserRoundX} title="Ninguém sumiu" description={`Todos os clientes com atendimento nos últimos 12 meses voltaram há menos de ${days} dias.`} />
            ) : (
              gone.map(({ client, last }) => (
                <div key={client.id} className="flex flex-wrap items-center gap-2 rounded-lg border bg-card px-3 py-2 text-sm">
                  <span className="min-w-0 flex-1 truncate">{client.name}</span>
                  <span className="text-muted-foreground">Último atendimento em {formatDate(last)}</span>
                  {actions(client, comebackMessage(session.clinic.name, client.name, `${appOrigin()}/agendar?c=${session.clinicId}`))}
                </div>
              ))
            )}
          </TabsContent>
        </Tabs>
      )}
    </>
  );
}
