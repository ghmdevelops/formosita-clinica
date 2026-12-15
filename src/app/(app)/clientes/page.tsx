"use client";

import { Copy, Download, MessageCircle, Plus, Search, Send, UserRoundCheck, Users } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { ClientForm } from "@/components/clients/client-form";
import { DuplicatesDialog, useDuplicateCount } from "@/components/clients/duplicates-dialog";
import { IntakePanel, IntakeSendDialog } from "@/components/clients/intake-panel";
import { EmptyState, LoadingBlock, PageHeader } from "@/components/shared";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useClients } from "@/hooks/use-clinic";
import { downloadCsv, formatDate, formatPhone } from "@/lib/format";
import type { Client, WithId } from "@/lib/types";

function ClientsContent() {
  const { clients, loading } = useClients();
  // Vindo da busca geral (Ctrl+K): ?abrir=<id> abre a ficha e ?q=<texto> ja filtra a lista.
  const params = useSearchParams();
  const [search, setSearch] = useState(params.get("q") ?? "");
  const [editingState, setEditing] = useState<WithId<Client> | "new" | null>(null);
  const [dismissed, setDismissed] = useState(false);
  const [duplicatesOpen, setDuplicatesOpen] = useState(false);
  const duplicateCount = useDuplicateCount();
  const openId = params.get("abrir");
  const editing = editingState ?? (openId && !dismissed ? (clients.find((client) => client.id === openId) ?? null) : null);
  const [sendingIntake, setSendingIntake] = useState(false);

  const term = search.trim().toLowerCase();
  const digitsTerm = term.replace(/\D/g, "");
  const filtered = clients.filter(
    (client) =>
      client.name.toLowerCase().includes(term) ||
      client.phone.replace(/\D/g, "").includes(term || "~") ||
      (digitsTerm.length >= 4 && !!client.cpf && client.cpf.includes(digitsTerm)),
  );

  function exportCsv() {
    downloadCsv("clientes.csv", [
      ["Nome", "Telefone", "E-mail", "Nascimento", "Cadastro", "Observações"],
      ...clients.map((client) => [
        client.name,
        client.phone,
        client.email ?? "",
        client.birthDate ? formatDate(client.birthDate) : "",
        formatDate(new Date(client.createdAt).toISOString().slice(0, 10)),
        client.notes ?? "",
      ]),
    ]);
  }

  return (
    <>
      <PageHeader title="Clientes" description={`${clients.length} cadastrado(s) no banco`}>
        {duplicateCount > 0 && (
          <Button variant="outline" onClick={() => setDuplicatesOpen(true)}>
            <Copy /> Fichas repetidas <Badge variant="secondary">{duplicateCount}</Badge>
          </Button>
        )}
        <Button variant="outline" onClick={exportCsv} disabled={clients.length === 0}>
          <Download /> Exportar
        </Button>
        <Button variant="outline" onClick={() => setSendingIntake(true)}>
          <Send /> Enviar ficha por SMS
        </Button>
        <Button onClick={() => setEditing("new")}>
          <Plus /> Cadastrar manualmente
        </Button>
      </PageHeader>

      <IntakePanel />

      <DuplicatesDialog open={duplicatesOpen} onOpenChange={setDuplicatesOpen} />

      <div className="relative max-w-sm">
        <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          type="search"
          placeholder="Buscar por nome, telefone ou CPF"
          className="h-9 pl-8"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
      </div>

      {loading ? (
        <LoadingBlock />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={Users}
          title={clients.length ? "Nenhum cliente encontrado" : "Nenhum cliente ainda"}
          description={
            clients.length
              ? "Tente outro termo de busca."
              : "Cadastre manualmente ou envie uma ficha por SMS para a pessoa preencher os próprios dados."
          }
        />
      ) : (
        <div className="rounded-xl border bg-card">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Nome</TableHead>
                <TableHead>Telefone</TableHead>
                <TableHead className="hidden sm:table-cell">Nascimento</TableHead>
                <TableHead className="hidden md:table-cell">E-mail</TableHead>
                <TableHead className="w-0" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {filtered.map((client) => (
                <TableRow key={client.id} className="cursor-pointer" onClick={() => setEditing(client)}>
                  <TableCell className="font-medium whitespace-normal [overflow-wrap:anywhere] lg:whitespace-nowrap">
                    {client.name}
                    {client.uid && (
                      <Badge variant="secondary" className="ml-2" title="Tem conta no portal do cliente">
                        <UserRoundCheck /> Portal
                      </Badge>
                    )}
                  </TableCell>
                  <TableCell className="tabular-nums whitespace-nowrap">{formatPhone(client.phone)}</TableCell>
                  <TableCell className="hidden tabular-nums whitespace-nowrap text-muted-foreground sm:table-cell">
                    {client.birthDate ? formatDate(client.birthDate) : "—"}
                  </TableCell>
                  <TableCell className="hidden whitespace-normal text-muted-foreground [overflow-wrap:anywhere] md:table-cell lg:whitespace-nowrap">{client.email || "—"}</TableCell>
                  <TableCell>
                    <Button variant="ghost" size="icon-lg" asChild onClick={(event) => event.stopPropagation()}>
                      <a
                        href={`https://wa.me/55${client.phone.replace(/\D/g, "")}`}
                        target="_blank"
                        rel="noreferrer"
                        aria-label={`WhatsApp de ${client.name}`}
                      >
                        <MessageCircle />
                      </a>
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      <Dialog
        open={editing !== null}
        onOpenChange={(open) => {
          if (open) return;
          setEditing(null);
          setDismissed(true);
        }}
      >
        <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>{editing === "new" ? "Novo cliente" : "Ficha do cliente"}</DialogTitle>
            <DialogDescription>Dados, endereço, contatos (emergência e responsável legal) e, para quem tem acesso, a saúde. Também o histórico, os termos assinados e os retornos.</DialogDescription>
          </DialogHeader>
          {editing && (
            <ClientForm
              key={editing === "new" ? "new" : editing.id}
              client={editing === "new" ? null : editing}
              onOpenExisting={(existing) => setEditing(existing)}
              onDone={() => {
                setEditing(null);
                setDismissed(true);
              }}
            />
          )}
        </DialogContent>
      </Dialog>

      <IntakeSendDialog open={sendingIntake} onOpenChange={setSendingIntake} />
    </>
  );
}

export default function ClientsPage() {
  return (
    <Suspense fallback={null}>
      <ClientsContent />
    </Suspense>
  );
}
