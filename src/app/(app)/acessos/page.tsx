"use client";

import { Download, Fingerprint, ListFilter, LogIn, UserSearch } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { SessionsList, type SessionRow } from "@/components/access/sessions-list";
import { useSession } from "@/components/auth-provider";
import { Hint } from "@/components/hint";
import { EmptyState, Field, LoadingBlock, PageHeader, ReleaseOnly, Spinner } from "@/components/shared";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useMembers } from "@/hooks/use-clinic";
import { useClock } from "@/hooks/use-clock";
import { useValue } from "@/hooks/use-realtime";
import { fetchAccessLog, revokeSessions, SESSION_KEY } from "@/lib/actions";
import { catalogKey } from "@/lib/catalog";
import { errorMessage } from "@/lib/firebase";
import { addDaysISO } from "@/lib/finance";
import { downloadCsv, formatDateTime, todayISO } from "@/lib/format";
import type { AccessEntry, SessionRecord, WithId } from "@/lib/types";

const ALL = "todos";
const startOfDay = (iso: string) => new Date(`${iso}T00:00:00`).getTime();
const endOfDay = (iso: string) => new Date(`${iso}T23:59:59.999`).getTime();

/** Aparelhos conectados agora: o administrador ve todos e encerra qualquer um (o aparelho sai sozinho). */
function ActiveSessions() {
  const session = useSession();
  const { members } = useMembers();
  const clock = useClock(60_000);
  const [showEnded, setShowEnded] = useState(false);
  const all = useValue<Record<string, Record<string, SessionRecord>>>(`${session.base}/sessions`);
  const [currentSid] = useState(() => window.localStorage.getItem(SESSION_KEY) ?? undefined);

  const nameOf = (uid: string) => members.find((member) => member.id === uid)?.name ?? "Pessoa removida";
  const rows: SessionRow[] = Object.entries(all.data ?? {})
    .flatMap(([uid, sessions]) => Object.entries(sessions ?? {}).map(([sid, record]) => ({ uid, sid, person: nameOf(uid), record })))
    .filter((row) => showEnded || !row.record.revokedAt)
    .sort((a, b) => b.record.lastSeenAt - a.record.lastSeenAt);
  const people = [...new Set(rows.filter((row) => !row.record.revokedAt).map((row) => row.uid))];

  async function revoke(targets: SessionRow[], label: string) {
    try {
      await revokeSessions(session, targets.map(({ uid, sid }) => ({ uid, sid })), label);
      toast.success(targets.length === 1 ? "Sessão encerrada: o aparelho sai sozinho." : `${targets.length} sessões encerradas.`);
    } catch (error) {
      toast.error(errorMessage(error));
    }
  }

  if (all.loading) return <LoadingBlock />;
  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-center gap-3">
        <p className="text-sm text-muted-foreground">
          {rows.filter((row) => !row.record.revokedAt).length} aparelho(s) com sessão aberta em {people.length} pessoa(s).
          <Hint>
            Cada navegador ou celular que entra no sistema vira uma sessão. Ao encerrar, o aparelho sai sozinho em instantes (se estiver com o sistema aberto) ou assim que for
            aberto de novo. O lugar é aproximado (pelo endereço de internet) e o IP aparece sem o final.
          </Hint>
        </p>
        <label className="ml-auto flex items-center gap-2 text-sm">
          <input type="checkbox" checked={showEnded} onChange={(event) => setShowEnded(event.target.checked)} /> Mostrar encerradas
        </label>
      </div>
      {people.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {people.map((uid) => (
            <Button key={uid} size="sm" variant="outline" onClick={() => void revoke(rows.filter((row) => row.uid === uid && !row.record.revokedAt), `todas de ${nameOf(uid)}`)}>
              Encerrar todas de {nameOf(uid).split(" ")[0]}
            </Button>
          ))}
        </div>
      )}
      <SessionsList rows={rows} currentSid={currentSid} now={clock.getTime()} onRevoke={(targets) => void revoke(targets, `${targets[0].person ?? ""} (${targets[0].record.device})`)} />
    </div>
  );
}

/** Registro de acessos: entradas no sistema e fichas de clientes abertas. So busca quando clica em Listar. */
function AccessLog() {
  const session = useSession();
  const { members } = useMembers();
  const [today] = useState(todayISO);
  const [from, setFrom] = useState(today);
  const [to, setTo] = useState(today);
  const [kind, setKind] = useState(ALL);
  const [user, setUser] = useState(ALL);
  const [text, setText] = useState("");
  const [rows, setRows] = useState<WithId<AccessEntry>[] | null>(null);
  const [shown, setShown] = useState(100);
  const [loading, setLoading] = useState(false);

  async function list() {
    if (!from || !to || from > to) return void toast.error("Escolha um período válido.");
    setLoading(true);
    try {
      setRows(await fetchAccessLog(session, { from: startOfDay(from), to: endOfDay(to) }));
      setShown(100);
    } catch (error) {
      toast.error(errorMessage(error));
    }
    setLoading(false);
  }

  const needle = catalogKey(text);
  const filtered = (rows ?? []).filter(
    (row) =>
      (kind === ALL || row.kind === kind) &&
      (user === ALL || row.userId === user) &&
      (!needle || catalogKey(`${row.userName} ${row.target ?? ""} ${row.device ?? ""} ${row.location ?? ""}`).includes(needle)),
  );
  const people = [...new Map([...members.map((member) => [member.id, member.name] as const), ...(rows ?? []).map((row) => [row.userId, row.userName] as const)]).entries()];
  const what = (row: AccessEntry) => (row.kind === "login" ? "Entrou no sistema" : `Abriu a ficha de ${row.target ?? "cliente"}`);

  return (
    <div className="grid gap-3">
      <Card>
        <CardContent className="grid gap-3">
          <div className="flex flex-wrap items-end gap-3">
            <Field label="De" className="w-full sm:w-auto">{(id) => <Input id={id} type="date" max={today} className="sm:w-40" value={from} onChange={(event) => setFrom(event.target.value)} />}</Field>
            <Field label="Até" className="w-full sm:w-auto">{(id) => <Input id={id} type="date" max={today} className="sm:w-40" value={to} onChange={(event) => setTo(event.target.value)} />}</Field>
            <div className="flex flex-wrap gap-1.5 pb-0.5">
              {(
                [
                  ["Hoje", 0],
                  ["7 dias", 7],
                  ["30 dias", 30],
                ] as const
              ).map(([label, days]) => (
                <Button
                  key={label}
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setFrom(addDaysISO(today, -days));
                    setTo(today);
                  }}
                >
                  {label}
                </Button>
              ))}
            </div>
            <Button onClick={list} disabled={loading} className="ml-auto">
              {loading ? <Spinner /> : <ListFilter />} Listar
            </Button>
            {rows && rows.length > 0 && (
              <Button
                variant="outline"
                onClick={() =>
                  downloadCsv(`acessos-${from}-a-${to}.csv`, [
                    ["Data e hora", "Quem", "O que", "Aparelho", "Lugar", "IP"],
                    ...filtered.map((row) => [formatDateTime(row.at), row.userName, what(row), row.device ?? "", row.location ?? "", row.ip ?? ""]),
                  ])
                }
              >
                <Download /> CSV
              </Button>
            )}
          </div>
          <p className="text-xs text-muted-foreground">Só o período escolhido é buscado, e só quando você clica em Listar.</p>
        </CardContent>
      </Card>

      {rows === null ? (
        <EmptyState icon={UserSearch} title="Escolha o período" description="Veja quem entrou no sistema e quem abriu a ficha de cada cliente." />
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <Input className="max-w-xs" placeholder="Buscar no resultado" aria-label="Buscar no resultado" value={text} onChange={(event) => setText(event.target.value)} />
            <Select value={kind} onValueChange={setKind}>
              <SelectTrigger className="w-full sm:w-44" aria-label="Filtrar por tipo">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>Entradas e fichas</SelectItem>
                <SelectItem value="login">Só entradas</SelectItem>
                <SelectItem value="ficha">Só fichas abertas</SelectItem>
              </SelectContent>
            </Select>
            <Select value={user} onValueChange={setUser}>
              <SelectTrigger className="w-full sm:w-48" aria-label="Filtrar por pessoa">
                <SelectValue />
              </SelectTrigger>
              <SelectContent className="max-w-[calc(100vw-2rem)]">
                <SelectItem value={ALL}>Todas as pessoas</SelectItem>
                {people.map(([id, name]) => (
                  <SelectItem key={id} value={id}>
                    {name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <span className="text-sm text-muted-foreground">
              {filtered.length} de {rows.length} registro(s)
            </span>
          </div>
          {filtered.length === 0 ? (
            <EmptyState icon={Fingerprint} title="Nenhum registro" description="Nada neste período e com estes filtros." />
          ) : (
            <div className="rounded-xl border bg-card">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Quando</TableHead>
                    <TableHead>Quem</TableHead>
                    <TableHead>O que fez</TableHead>
                    <TableHead className="hidden md:table-cell">Aparelho e lugar</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filtered.slice(0, shown).map((row) => (
                    <TableRow key={row.id}>
                      <TableCell className="text-xs whitespace-nowrap text-muted-foreground tabular-nums">{formatDateTime(row.at)}</TableCell>
                      <TableCell className="font-medium whitespace-normal break-words">{row.userName}</TableCell>
                      <TableCell className="whitespace-normal break-words">
                        <span className="flex flex-wrap items-center gap-1.5">
                          {row.kind === "login" ? <LogIn className="size-4 text-muted-foreground" /> : <UserSearch className="size-4 text-muted-foreground" />}
                          {what(row)}
                          {row.kind === "login" && <Badge variant="secondary">acesso</Badge>}
                        </span>
                        <span className="block text-xs text-muted-foreground md:hidden">{[row.device, row.location].filter(Boolean).join(" · ")}</span>
                      </TableCell>
                      <TableCell className="hidden text-xs whitespace-normal break-words text-muted-foreground md:table-cell">{[row.device, row.location, row.ip ? `IP ${row.ip}` : ""].filter(Boolean).join(" · ") || "—"}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
              {filtered.length > shown && (
                <div className="border-t p-3 text-center">
                  <Button variant="outline" onClick={() => setShown((value) => value + 100)}>
                    Mostrar mais {Math.min(100, filtered.length - shown)}
                  </Button>
                </div>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}

export default function AccessPage() {
  return (
    <ReleaseOnly>
      <PageHeader title="Acessos" description="Quem está conectado, de onde, e quem abriu a ficha de cada cliente." />
      <Tabs defaultValue="sessoes">
        <TabsList className="max-sm:h-auto! max-sm:flex-wrap max-sm:justify-start">
          <TabsTrigger value="sessoes">Aparelhos conectados</TabsTrigger>
          <TabsTrigger value="registro">Registro de acessos</TabsTrigger>
        </TabsList>
        <TabsContent value="sessoes">
          <ActiveSessions />
        </TabsContent>
        <TabsContent value="registro">
          <AccessLog />
        </TabsContent>
      </Tabs>
    </ReleaseOnly>
  );
}
