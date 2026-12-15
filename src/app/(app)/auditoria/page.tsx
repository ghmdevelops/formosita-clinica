"use client";

import { Download, ListFilter, ScrollText, Search } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { useSession } from "@/components/auth-provider";
import { Hint } from "@/components/hint";
import { EmptyState, Field, PageHeader, ReleaseOnly, Spinner } from "@/components/shared";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useMembers } from "@/hooks/use-clinic";
import { fetchAudit } from "@/lib/actions";
import { catalogKey } from "@/lib/catalog";
import { addDaysISO } from "@/lib/finance";
import { downloadCsv, formatDateTime, todayISO } from "@/lib/format";
import { errorMessage } from "@/lib/firebase";
import { AUDIT_AREAS, type AuditEntry, type WithId } from "@/lib/types";

const ALL = "todos";
const PAGE = 100;
const LIMIT = 1000;

const startOfDay = (iso: string) => new Date(`${iso}T00:00:00`).getTime();
const endOfDay = (iso: string) => new Date(`${iso}T23:59:59.999`).getTime();

/**
 * Auditoria: quem fez o que (clientes, agenda, financeiro, estoque, equipe...). NADA carrega ao abrir: escolha o periodo
 * e clique em "Listar" para buscar so o que esta salvo naquele intervalo (uma leitura, sem ficar ouvindo o banco).
 */
function AuditContent() {
  const session = useSession();
  const { members } = useMembers();
  const [today] = useState(todayISO);
  const [from, setFrom] = useState(today);
  const [to, setTo] = useState(today);
  const [area, setArea] = useState(ALL);
  const [user, setUser] = useState(ALL);
  const [text, setText] = useState("");
  const [rows, setRows] = useState<WithId<AuditEntry>[] | null>(null);
  const [shown, setShown] = useState(PAGE);
  const [loading, setLoading] = useState(false);

  const preset = (days: number) => {
    setFrom(addDaysISO(today, -days));
    setTo(today);
  };

  async function list() {
    if (!from || !to || from > to) return void toast.error("Escolha um período válido (a data inicial vem antes da final).");
    setLoading(true);
    try {
      setRows(await fetchAudit(session, { from: startOfDay(from), to: endOfDay(to) }, LIMIT));
      setShown(PAGE);
    } catch (error) {
      toast.error(errorMessage(error));
    }
    setLoading(false);
  }

  const needle = catalogKey(text);
  const filtered = (rows ?? []).filter(
    (row) =>
      (area === ALL || (row.area ?? "Outros") === area) &&
      (user === ALL || row.userId === user) &&
      (!needle || catalogKey(`${row.action} ${row.target} ${row.detail ?? ""} ${row.userName}`).includes(needle)),
  );
  const people = [...new Map([...members.map((member) => [member.id, member.name] as const), ...(rows ?? []).map((row) => [row.userId, row.userName] as const)]).entries()];

  function exportCsv() {
    downloadCsv(`auditoria-${from}-a-${to}.csv`, [
      ["Data e hora", "Quem", "Área", "Ação", "Sobre", "Detalhe"],
      ...filtered.map((row) => [formatDateTime(row.at), row.userName, row.area ?? "Outros", row.action, row.target, row.detail ?? ""]),
    ]);
  }

  return (
    <>
      <PageHeader title="Auditoria" description="Quem fez o que no sistema. Escolha o período e clique em Listar.">
        {rows && rows.length > 0 && (
          <Button variant="outline" onClick={exportCsv}>
            <Download /> Baixar CSV ({filtered.length})
          </Button>
        )}
      </PageHeader>

      <Card>
        <CardContent className="grid gap-3">
          <div className="flex flex-wrap items-end gap-3">
            <Field label="De" className="w-full sm:w-auto">{(id) => <Input id={id} type="date" max={today} className="sm:w-40" value={from} onChange={(event) => setFrom(event.target.value)} />}</Field>
            <Field label="Até" className="w-full sm:w-auto">{(id) => <Input id={id} type="date" max={today} className="sm:w-40" value={to} onChange={(event) => setTo(event.target.value)} />}</Field>
            <div className="flex flex-wrap gap-1.5 pb-0.5">
              {[
                ["Hoje", 0],
                ["Últimos 7 dias", 7],
                ["Últimos 30 dias", 30],
              ].map(([label, days]) => (
                <Button key={label} type="button" variant="outline" size="sm" onClick={() => preset(days as number)}>
                  {label}
                </Button>
              ))}
            </div>
            <Button onClick={list} disabled={loading} className="ml-auto">
              {loading ? <Spinner /> : <ListFilter />} Listar
            </Button>
          </div>
          <p className="text-xs text-muted-foreground">
            Só o período escolhido é buscado no banco, e só quando você clica em Listar.
            <Hint>
              Assim a tela abre leve, mesmo com muito histórico. Mostramos até {LIMIT} registros por consulta, dos mais recentes aos mais antigos; para ver mais, reduza o
              período. Os filtros abaixo funcionam sobre o que já foi listado.
            </Hint>
          </p>
        </CardContent>
      </Card>

      {rows === null ? (
        <EmptyState icon={ScrollText} title="Escolha o período" description="Clique em Listar para ver o que foi registrado." />
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative min-w-48 flex-1 sm:max-w-xs">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input className="pl-8" placeholder="Buscar no resultado" aria-label="Buscar no resultado" value={text} onChange={(event) => setText(event.target.value)} />
            </div>
            <Select value={area} onValueChange={setArea}>
              <SelectTrigger className="w-full sm:w-44" aria-label="Filtrar por área">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>Todas as áreas</SelectItem>
                {AUDIT_AREAS.map((item) => (
                  <SelectItem key={item} value={item}>
                    {item}
                  </SelectItem>
                ))}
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
              {filtered.length} de {rows.length} registro(s){rows.length >= LIMIT ? " (limite atingido: reduza o período)" : ""}
            </span>
          </div>

          {filtered.length === 0 ? (
            <EmptyState icon={ScrollText} title="Nenhum registro" description="Nada encontrado neste período e com estes filtros." />
          ) : (
            <div className="rounded-xl border bg-card">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Quando</TableHead>
                    <TableHead>Quem</TableHead>
                    <TableHead>O que fez</TableHead>
                    <TableHead className="hidden md:table-cell">Detalhe</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filtered.slice(0, shown).map((row) => (
                    <TableRow key={row.id}>
                      <TableCell className="text-xs whitespace-nowrap text-muted-foreground tabular-nums">{formatDateTime(row.at)}</TableCell>
                      <TableCell className="font-medium whitespace-normal break-words">{row.userName}</TableCell>
                      <TableCell className="whitespace-normal break-words">
                        <span className="flex flex-wrap items-center gap-1.5">
                          <Badge variant="secondary">{row.area ?? "Outros"}</Badge>
                          <span>{row.action}</span>
                        </span>
                        <span className="block text-sm text-muted-foreground">{row.target}</span>
                        {row.detail && <span className="block text-xs text-muted-foreground md:hidden">{row.detail}</span>}
                      </TableCell>
                      <TableCell className="hidden max-w-80 text-xs whitespace-normal break-words text-muted-foreground md:table-cell">{row.detail ?? "—"}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
              {filtered.length > shown && (
                <div className="border-t p-3 text-center">
                  <Button variant="outline" onClick={() => setShown((value) => value + PAGE)}>
                    Mostrar mais {Math.min(PAGE, filtered.length - shown)} (de {filtered.length - shown} restantes)
                  </Button>
                </div>
              )}
            </div>
          )}
        </>
      )}
    </>
  );
}

export default function AuditPage() {
  return (
    <ReleaseOnly>
      <AuditContent />
    </ReleaseOnly>
  );
}
