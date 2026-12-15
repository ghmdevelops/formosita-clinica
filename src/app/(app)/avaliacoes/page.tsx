"use client";

import { Check, Eye, EyeOff, Star } from "lucide-react";
import { toast } from "sonner";
import { useSession } from "@/components/auth-provider";
import { EmptyState, LoadingBlock, PageHeader, StatCard } from "@/components/shared";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { useList } from "@/hooks/use-realtime";
import { patchItem, publishReview } from "@/lib/actions";
import { errorMessage } from "@/lib/firebase";
import { formatDate, formatDateTime } from "@/lib/format";
import type { ReviewLink, WithId } from "@/lib/types";
import { cn } from "@/lib/utils";

const Stars = ({ value }: { value: number }) => (
  <span className="flex" aria-label={`${value} de 5 estrelas`}>
    {[1, 2, 3, 4, 5].map((star) => (
      <Star key={star} className={cn("size-4", star <= value ? "fill-amber-400 text-amber-400" : "text-muted-foreground/40")} />
    ))}
  </span>
);

/** Avaliacoes dos clientes apos o atendimento: media, alerta de notas baixas e publicacao de depoimentos autorizados no site. */
export default function ReviewsPage() {
  const session = useSession();
  const { base } = session;
  const { data, loading } = useList<ReviewLink>(`${base}/reviewLinks`, { orderBy: "status", equalTo: "respondido" });

  const reviews = data.filter((item) => item.response).sort((a, b) => (b.response?.at ?? 0) - (a.response?.at ?? 0));
  const average = reviews.length ? reviews.reduce((sum, item) => sum + (item.response?.rating ?? 0), 0) / reviews.length : 0;
  const low = reviews.filter((item) => (item.response?.rating ?? 5) <= 3 && !item.handled);

  const act = (action: Promise<unknown>, message: string) =>
    action.then(
      () => toast.success(message),
      (error) => toast.error(errorMessage(error)),
    );
  const publish = (item: WithId<ReviewLink>, show: boolean) => act(publishReview(session, item.id, show ? item : null), show ? "Depoimento publicado no site." : "Depoimento removido do site.");

  return (
    <>
      <PageHeader title="Avaliações" description="O que os clientes acharam do atendimento. Notas baixas pedem retorno; as autorizadas podem virar depoimento no site." />
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <StatCard title="Nota média" value={reviews.length ? average.toFixed(1).replace(".", ",") : "—"} hint={`${reviews.length} avaliação(ões)`} icon={Star} tone="success" />
        <StatCard title="Notas baixas a tratar" value={String(low.length)} hint="3 estrelas ou menos" icon={Star} tone={low.length ? "destructive" : "success"} />
      </div>
      {loading ? (
        <LoadingBlock />
      ) : reviews.length === 0 ? (
        <EmptyState icon={Star} title="Nenhuma avaliação ainda" description="Em um atendimento concluído, use “Pedir avaliação por SMS”. As respostas aparecem aqui." />
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {reviews.map((item) => {
            const response = item.response;
            if (!response) return null;
            const needsAttention = response.rating <= 3 && !item.handled;
            return (
              <Card key={item.id} className={needsAttention ? "ring-destructive/40" : undefined}>
                <CardHeader>
                  <CardTitle className="flex flex-wrap items-center gap-2 [overflow-wrap:anywhere]">
                    {item.clientName} <Stars value={response.rating} />
                    {needsAttention && <Badge variant="destructive">Entrar em contato</Badge>}
                    {item.published && <Badge variant="secondary">No site</Badge>}
                  </CardTitle>
                </CardHeader>
                <CardContent className="grid gap-1 text-sm">
                  <p>
                    {item.procedureName} · {formatDate(item.date)} · com {item.professionalName}
                  </p>
                  {response.comment ? <p className="break-words text-muted-foreground">“{response.comment}”</p> : <p className="text-muted-foreground">Sem comentário.</p>}
                  <p className="text-xs text-muted-foreground">
                    Respondida em {formatDateTime(response.at)} · {response.publicOk ? "autorizou exibir no site" : "não autorizou exibir no site"}
                  </p>
                </CardContent>
                <CardFooter className="flex-wrap justify-end gap-2">
                  {response.rating <= 3 && !item.handled && (
                    <Button variant="outline" size="sm" onClick={() => act(patchItem(`${base}/reviewLinks/${item.id}`, { handled: true }), "Marcada como tratada.")}>
                      <Check /> Já tratei
                    </Button>
                  )}
                  {response.publicOk && response.rating >= 4 && !item.published && (
                    <Button size="sm" onClick={() => publish(item, true)}>
                      <Eye /> Exibir no site
                    </Button>
                  )}
                  {item.published && (
                    <Button variant="outline" size="sm" onClick={() => publish(item, false)}>
                      <EyeOff /> Ocultar do site
                    </Button>
                  )}
                </CardFooter>
              </Card>
            );
          })}
        </div>
      )}
    </>
  );
}
