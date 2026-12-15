"use client";

import { Check, CheckCheck, Megaphone, MessageSquareText, Pin, PinOff, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { useSession } from "@/components/auth-provider";
import { ConfirmDialog, EmptyState, Field, LoadingBlock, PageHeader, SubmitButton } from "@/components/shared";
import { SmsQueueDialog, type SmsQueue } from "@/components/sms-queue";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { useMembers } from "@/hooks/use-clinic";
import { useList } from "@/hooks/use-realtime";
import { markNoticeRead, patchItem, publishNotice, removeItem } from "@/lib/actions";
import { errorMessage } from "@/lib/firebase";
import { formatDateTime } from "@/lib/format";
import { dateInSaoPaulo, noticesMessage, toE164BR } from "@/lib/sms";
import { AUDIENCE_LABEL, memberTitle, noticeIsFor, noticeVisible, type ClientNotice, type Notice, type NoticeAudience, type NoticePriority } from "@/lib/types";
import { cn } from "@/lib/utils";

const PRIORITY: Record<NoticePriority, { label: string; badge: string; card: string }> = {
  info: { label: "Informativo", badge: "border-chart-5/40 bg-chart-5/15", card: "" },
  importante: { label: "Importante", badge: "border-warning/40 bg-warning/15", card: "ring-warning/40" },
  urgente: { label: "Urgente", badge: "border-destructive/30 bg-destructive/10 text-destructive", card: "ring-destructive/40" },
};

function NoticeForm({ onDone, onSms }: { onDone: () => void; onSms: (queue: SmsQueue) => void }) {
  const session = useSession();
  const { members, activeIds } = useMembers();
  const [form, setForm] = useState({ title: "", body: "", priority: "info" as NoticePriority, pinned: false });
  const [audience, setAudience] = useState<NoticeAudience>("equipe");
  const [alsoSms, setAlsoSms] = useState(false);
  const [pending, setPending] = useState(false);
  const [chosen, setChosen] = useState<string[]>([]);
  const set = (patch: Partial<typeof form>) => setForm((prev) => ({ ...prev, ...patch }));
  const others = members.filter((member) => member.active && member.id !== session.uid);
  const picking = audience === "selecionados";
  const toTeam = audience !== "clientes";
  const withPhone = others.filter((member) => member.phone && toE164BR(member.phone) && (!picking || chosen.includes(member.id)));
  const toggle = (id: string, on: boolean) => setChosen((prev) => (on ? [...prev, id] : prev.filter((item) => item !== id)));

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (picking && chosen.length === 0) return void toast.error("Escolha pelo menos um funcionário para receber o aviso.");
    setPending(true);
    try {
      const notice = { ...form, title: form.title.trim(), body: form.body.trim() };
      await publishNotice(session, { ...notice, audience, ...(picking ? { recipients: chosen } : {}) }, activeIds);
      toast.success(
        audience === "clientes"
          ? "Aviso publicado para os clientes (aparece no painel de quem tem conta)."
          : audience === "todos"
            ? "Aviso publicado para a equipe e para os clientes."
            : picking
              ? `Aviso publicado para ${chosen.length} funcionário(s).`
              : "Aviso publicado. A equipe foi notificada.",
      );
      if (toTeam && alsoSms && withPhone.length > 0) {
        const text = noticesMessage(session.clinic.name, [notice], "novo aviso");
        onSms({
          title: "Avisar a equipe por SMS",
          items: withPhone.map((member) => ({ key: member.id, name: member.name, phone: member.phone as string, text })),
        });
      }
      onDone();
    } catch (error) {
      toast.error(errorMessage(error));
      setPending(false);
    }
  }

  return (
    <form onSubmit={submit} className="grid gap-4">
      <Field
        label="Quem recebe"
        hint="Para dar um recado diferente à equipe e aos clientes, publique dois avisos, um para cada público."
      >
        {(id) => (
          <Select value={audience} onValueChange={(value) => setAudience(value as NoticeAudience)}>
            <SelectTrigger id={id} className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {Object.entries(AUDIENCE_LABEL).map(([value, label]) => (
                <SelectItem key={value} value={value}>
                  {label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      </Field>
      {picking && (
        <fieldset className="grid gap-2 rounded-lg border bg-muted/30 p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <legend className="text-sm font-medium">
              Funcionários <span className="font-normal text-muted-foreground">· {chosen.length} de {others.length} escolhido(s)</span>
            </legend>
            <div className="flex gap-3 text-xs">
              <button type="button" className="text-primary underline-offset-4 hover:underline" onClick={() => setChosen(others.map((member) => member.id))}>
                Selecionar todos
              </button>
              <button type="button" className="text-muted-foreground underline-offset-4 hover:underline" onClick={() => setChosen([])}>
                Limpar
              </button>
            </div>
          </div>
          {others.length === 0 ? (
            <p className="text-sm text-muted-foreground">Não há outros funcionários ativos. Cadastre a equipe em Equipe.</p>
          ) : (
            <div className="grid max-h-56 gap-1 overflow-y-auto pr-1">
              {others.map((member) => (
                <label key={member.id} className={cn("flex cursor-pointer items-center gap-2.5 rounded-md border bg-background px-2.5 py-1.5 text-sm", chosen.includes(member.id) && "border-primary/60 bg-accent/40")}>
                  <Checkbox checked={chosen.includes(member.id)} onCheckedChange={(value) => toggle(member.id, value === true)} />
                  <span className="min-w-0 flex-1">
                    <span className="block font-medium break-words sm:truncate">{member.name}</span>
                    <span className="block text-xs break-words text-muted-foreground sm:truncate">{memberTitle(member)}</span>
                  </span>
                  {member.phone ? <Badge variant="secondary">Celular</Badge> : <span className="text-xs text-muted-foreground">sem celular</span>}
                </label>
              ))}
            </div>
          )}
          <p className="text-xs text-muted-foreground">Você sempre vê os avisos que publica. A gestão (administrador e gerente) acompanha todos os avisos.</p>
        </fieldset>
      )}
      <Field label="Título">{(id) => <Input id={id} required maxLength={80} value={form.title} onChange={(e) => set({ title: e.target.value })} />}</Field>
      <Field label="Mensagem">
        {(id) => <Textarea id={id} rows={5} required value={form.body} onChange={(e) => set({ body: e.target.value })} />}
      </Field>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label="Prioridade">
          {(id) => (
            <Select value={form.priority} onValueChange={(priority) => set({ priority: priority as NoticePriority })}>
              <SelectTrigger id={id} className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {Object.entries(PRIORITY).map(([value, { label }]) => (
                  <SelectItem key={value} value={value}>
                    {label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </Field>
        <Field label="Fixar no topo">{(id) => <Switch id={id} checked={form.pinned} onCheckedChange={(pinned) => set({ pinned })} />}</Field>
      </div>
      {toTeam && (
        <Field
          label={picking ? "Enviar também por SMS (escolhidos)" : "Enviar também por SMS (equipe)"}
          hint={
            withPhone.length > 0
              ? `${withPhone.length} pessoa(s) ${picking ? "escolhida(s)" : "da equipe"} com celular cadastrado: depois de publicar, o app de mensagens do seu celular abre com o texto pronto para cada uma.`
              : picking
                ? "Nenhum dos escolhidos tem celular cadastrado (Equipe → coluna Celular)."
                : "Ninguém da equipe tem celular cadastrado (Equipe → coluna Celular)."
          }
        >
          {(id) => <Switch id={id} checked={alsoSms} disabled={withPhone.length === 0} onCheckedChange={setAlsoSms} />}
        </Field>
      )}
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone}>
          Cancelar
        </Button>
        <SubmitButton pending={pending}>Publicar</SubmitButton>
      </DialogFooter>
    </form>
  );
}

/** Avisos publicados para os clientes (so o admin ve esta lista; os clientes leem no portal). */
function ClientNoticesSection() {
  const { base } = useSession();
  const { data, loading } = useList<ClientNotice>(`${base}/clientNotices`);
  const notices = [...data].sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.createdAt - a.createdAt);

  return (
    <section className="grid gap-3">
      <div>
        <h2 className="font-heading text-lg font-semibold">Avisos para os clientes</h2>
        <p className="text-sm text-muted-foreground">Aparecem na aba “Avisos” do painel de cada cliente que tem conta.</p>
      </div>
      {loading ? (
        <LoadingBlock />
      ) : notices.length === 0 ? (
        <p className="rounded-xl border border-dashed px-4 py-6 text-center text-sm text-muted-foreground">Nenhum aviso para clientes ainda.</p>
      ) : (
        notices.map((notice) => (
          <Card key={notice.id} className={PRIORITY[notice.priority].card}>
            <CardHeader>
              <CardTitle className="flex flex-wrap items-center gap-2 [overflow-wrap:anywhere]">
                {notice.pinned && <Pin className="size-4 text-primary" aria-label="Fixado" />}
                {notice.title}
                <Badge variant="outline" className={PRIORITY[notice.priority].badge}>
                  {PRIORITY[notice.priority].label}
                </Badge>
              </CardTitle>
              <p className="text-xs text-muted-foreground">
                {notice.authorName} · {formatDateTime(notice.createdAt)}
              </p>
            </CardHeader>
            <CardContent>
              <p className="break-words whitespace-pre-line">{notice.body}</p>
            </CardContent>
            <CardFooter className="justify-end">
              <ConfirmDialog
                trigger={
                  <Button variant="ghost" size="sm">
                    <Trash2 /> Excluir
                  </Button>
                }
                title="Excluir aviso para clientes?"
                description="Ele deixa de aparecer no painel dos clientes."
                confirmLabel="Excluir"
                destructive
                onConfirm={() =>
                  removeItem(`${base}/clientNotices/${notice.id}`).then(
                    () => toast.success("Aviso excluído."),
                    (error) => toast.error(errorMessage(error)),
                  )
                }
              />
            </CardFooter>
          </Card>
        ))
      )}
    </section>
  );
}

export default function NoticesPage() {
  const session = useSession();
  const { base, uid, isAdmin } = session;
  const { data, loading } = useList<Notice>(`${base}/notices`);
  const { members } = useMembers();
  const [creating, setCreating] = useState(false);
  const [smsQueue, setSmsQueue] = useState<SmsQueue | null>(null);

  const team = members.filter((member) => member.active);
  const notices = data
    .filter((notice) => noticeVisible(notice, uid, isAdmin))
    .sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.createdAt - a.createdAt);

  const act = (action: Promise<void>, message?: string) =>
    action.then(
      () => message && toast.success(message),
      (error) => toast.error(errorMessage(error)),
    );

  // Resumo dos avisos publicados hoje, por SMS (app de mensagens do seu celular) a todos da equipe que tem celular cadastrado.
  function sendTodayDigest() {
    const today = dateInSaoPaulo(Date.now());
    const todays = notices.filter((notice) => dateInSaoPaulo(notice.createdAt) === today);
    // Cada pessoa recebe so os avisos que sao para ela (os de funcionarios escolhidos nao vao para os demais).
    const items = team
      .filter((member) => member.phone && toE164BR(member.phone))
      .flatMap((member) => {
        const mine = todays.filter((notice) => noticeIsFor(notice, member.id));
        return mine.length ? [{ key: member.id, name: member.name, phone: member.phone as string, text: noticesMessage(session.clinic.name, mine), detail: `${mine.length} aviso(s)` }] : [];
      });
    if (todays.length === 0) return toast.info("Nenhum aviso foi publicado hoje.");
    if (items.length === 0) return toast.info("Ninguém da equipe tem celular cadastrado (Equipe → coluna Celular).");
    setSmsQueue({ title: "Avisos de hoje por SMS", items });
  }

  return (
    <>
      <PageHeader title="Avisos" description="Comunicados da clínica para toda a equipe. Confirme a leitura de cada um.">
        {isAdmin && (
          <>
            <Button variant="outline" onClick={sendTodayDigest}>
              <MessageSquareText /> SMS dos avisos de hoje
            </Button>
            <Button onClick={() => setCreating(true)}>
              <Plus /> Novo aviso
            </Button>
          </>
        )}
      </PageHeader>

      {loading ? (
        <LoadingBlock />
      ) : notices.length === 0 ? (
        <EmptyState icon={Megaphone} title="Nenhum aviso" description="Os comunicados publicados pela administração aparecem aqui." />
      ) : (
        <div className="grid gap-3">
          {notices.map((notice) => {
            const read = !!notice.readBy?.[uid];
            // Em aviso para funcionarios escolhidos, so eles contam para "lido por".
            const audience = notice.recipients ? team.filter((member) => notice.recipients?.[member.id]) : team;
            const readers = audience.filter((member) => notice.readBy?.[member.id]);
            const waiting = audience.filter((member) => !notice.readBy?.[member.id]);
            return (
              <Card key={notice.id} className={cn(PRIORITY[notice.priority].card, !read && "bg-accent/40")}>
                <CardHeader>
                  <CardTitle className="flex flex-wrap items-center gap-2 [overflow-wrap:anywhere]">
                    {notice.pinned && <Pin className="size-4 text-primary" aria-label="Fixado" />}
                    <span>{notice.title}</span>
                    <Badge variant="outline" className={PRIORITY[notice.priority].badge}>
                      {PRIORITY[notice.priority].label}
                    </Badge>
                    {!read && <Badge>Novo</Badge>}
                    {notice.recipients && (
                      <Badge variant="secondary" title={team.filter((member) => notice.recipients?.[member.id]).map((member) => member.name).join(", ")}>
                        Para {Object.keys(notice.recipients).length} pessoa(s)
                      </Badge>
                    )}
                  </CardTitle>
                  <p className="text-xs text-muted-foreground">
                    {notice.authorName} · {formatDateTime(notice.createdAt)}
                  </p>
                </CardHeader>
                <CardContent>
                  <p className="break-words whitespace-pre-line">{notice.body}</p>
                </CardContent>
                <CardFooter className="flex-wrap gap-2">
                  {read ? (
                    <span className="flex items-center gap-1.5 text-sm text-success">
                      <CheckCheck className="size-4" /> Você confirmou a leitura
                    </span>
                  ) : (
                    <Button size="sm" onClick={() => act(markNoticeRead(session, notice.id))}>
                      <Check /> Li e estou ciente
                    </Button>
                  )}
                  {isAdmin && (
                    <div className="ml-auto flex flex-wrap items-center gap-1">
                      <Popover>
                        <PopoverTrigger asChild>
                          <Button variant="ghost" size="sm">
                            Lido por {readers.length} de {audience.length}
                          </Button>
                        </PopoverTrigger>
                        <PopoverContent align="end" className="w-60 text-sm">
                          <p className="font-medium">Confirmaram</p>
                          <p className="text-muted-foreground">{readers.map((member) => member.name).join(", ") || "Ninguém ainda"}</p>
                          <p className="font-medium">Faltam</p>
                          <p className="text-muted-foreground">{waiting.map((member) => member.name).join(", ") || "Ninguém"}</p>
                        </PopoverContent>
                      </Popover>
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        aria-label={notice.pinned ? "Desafixar" : "Fixar no topo"}
                        onClick={() => act(patchItem(`${base}/notices/${notice.id}`, { pinned: !notice.pinned }))}
                      >
                        {notice.pinned ? <PinOff /> : <Pin />}
                      </Button>
                      <ConfirmDialog
                        trigger={
                          <Button variant="ghost" size="icon-sm" aria-label="Excluir aviso">
                            <Trash2 />
                          </Button>
                        }
                        title="Excluir aviso?"
                        description="O aviso e as confirmações de leitura serão removidos."
                        confirmLabel="Excluir"
                        destructive
                        onConfirm={() => act(removeItem(`${base}/notices/${notice.id}`), "Aviso excluído.")}
                      />
                    </div>
                  )}
                </CardFooter>
              </Card>
            );
          })}
        </div>
      )}

      {isAdmin && <ClientNoticesSection />}

      <Dialog open={creating} onOpenChange={setCreating}>
        <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Novo aviso</DialogTitle>
            <DialogDescription>Escolha quem recebe. A equipe é notificada; os clientes veem no painel deles.</DialogDescription>
          </DialogHeader>
          {creating && <NoticeForm onDone={() => setCreating(false)} onSms={setSmsQueue} />}
        </DialogContent>
      </Dialog>

      <SmsQueueDialog queue={smsQueue} onClose={() => setSmsQueue(null)} />
    </>
  );
}
