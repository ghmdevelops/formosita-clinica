"use client";

import { Download, MessageCircle, Plus, Search, Send, UserRoundCheck, Users } from "lucide-react";
import { useState } from "react";
import { ClientForm } from "@/components/clients/client-form";
import { IntakePanel, IntakeSendDialog } from "@/components/clients/intake-panel";
import { EmptyState, LoadingBlock, PageHeader } from "@/components/shared";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useClients } from "@/hooks/use-clinic";
import { downloadCsv, formatDate } from "@/lib/format";
import type { Client, WithId } from "@/lib/types";

export default function ClientsPage() {
  const { clients, loading } = useClients();
  const [search, setSearch] = useState("");
  const [editing, setEditing] = useState<WithId<Client> | "new" | null>(null);
  const [sendingIntake, setSendingIntake] = useState(false);

  const term = search.trim().toLowerCase();
  const filtered = clients.filter(
    (client) => client.name.toLowerCase().includes(term) || client.phone.replace(/\D/g, "").includes(term || "~"),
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

      <div className="relative max-w-sm">
        <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          type="search"
          placeholder="Buscar por nome ou telefone"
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
                <TableHead className="hidden md:table-cell">E-mail</TableHead>
                <TableHead className="w-0" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {filtered.map((client) => (
                <TableRow key={client.id} className="cursor-pointer" onClick={() => setEditing(client)}>
                  <TableCell className="font-medium">
                    {client.name}
                    {client.uid && (
                      <Badge variant="secondary" className="ml-2" title="Tem conta no portal do cliente">
                        <UserRoundCheck /> Portal
                      </Badge>
                    )}
                  </TableCell>
                  <TableCell className="tabular-nums">{client.phone}</TableCell>
                  <TableCell className="hidden text-muted-foreground md:table-cell">{client.email ?? "—"}</TableCell>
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

      <Dialog open={editing !== null} onOpenChange={(open) => !open && setEditing(null)}>
        <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{editing === "new" ? "Novo cliente" : "Editar cliente"}</DialogTitle>
            <DialogDescription>Dados de contato e observações do atendimento.</DialogDescription>
          </DialogHeader>
          {editing && <ClientForm client={editing === "new" ? null : editing} onDone={() => setEditing(null)} />}
        </DialogContent>
      </Dialog>

      <IntakeSendDialog open={sendingIntake} onOpenChange={setSendingIntake} />
    </>
  );
}
