"use client";

import { Copy, Link2, Send, Trash2, UserPlus } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { useSession } from "@/components/auth-provider";
import { Field, LoadingBlock, PageHeader, ReleaseOnly, Spinner } from "@/components/shared";
import { AccountsPanel } from "@/components/team/accounts-panel";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useMembers } from "@/hooks/use-clinic";
import { useList } from "@/hooks/use-realtime";
import { createInvite, logAudit, patchItem, revokeInvite } from "@/lib/actions";
import { errorMessage } from "@/lib/firebase";
import { formatDateTime } from "@/lib/format";
import { inviteMessage, inviteUrl, isValidPhone } from "@/lib/sms";
import { appOrigin, sendSingleSms } from "@/lib/sms-client";
import {
  JOB_TITLES,
  ROLE_HELP,
  ROLE_LABEL,
  attends,
  defaultAttends,
  hasFullAccess,
  jobPreset,
  memberTitle,
  type Invite,
  type Member,
  type Role,
  type WithId,
} from "@/lib/types";

const ROLES = Object.keys(ROLE_LABEL) as Role[];
const TITLES_LIST_ID = "cargos-sugeridos";

/** Admin mantem o que ja estava; os demais acessos tem um padrao (so profissional aparece na agenda). */
function attendsAfter(member: Pick<Member, "role" | "attends">, role: Role): boolean {
  return role === "admin" ? attends(member) : defaultAttends(role);
}

function JobTitleInput({ member, onSave }: { member: WithId<Member>; onSave: (value: string) => void }) {
  const [text, setText] = useState(member.jobTitle ?? "");
  function commit() {
    const value = text.trim();
    setText(value);
    if (value !== (member.jobTitle ?? "")) onSave(value);
  }
  return (
    <Input
      list={TITLES_LIST_ID}
      placeholder="Ex.: Doutor(a), Faxineira"
      aria-label={`Cargo de ${member.name}`}
      className="w-48"
      value={text}
      onChange={(event) => setText(event.target.value)}
      onBlur={commit}
      onKeyDown={(event) => event.key === "Enter" && event.currentTarget.blur()}
    />
  );
}

/** Celular do funcionario (usado para receber SMS da agenda do dia e dos avisos). Valida antes de salvar. */
function PhoneInput({ member, onSave }: { member: WithId<Member>; onSave: (value: string) => void }) {
  const [text, setText] = useState(member.phone ?? "");
  function commit() {
    const value = text.trim();
    if (value && !isValidPhone(value)) {
      toast.error("Celular inválido. Use o DDD, ex.: (11) 90000-0000.");
      setText(member.phone ?? "");
      return;
    }
    if (value !== (member.phone ?? "")) onSave(value);
  }
  return (
    <Input
      type="tel"
      placeholder="(11) 90000-0000"
      aria-label={`Celular de ${member.name}`}
      className="w-40"
      value={text}
      onChange={(event) => setText(event.target.value)}
      onBlur={commit}
      onKeyDown={(event) => event.key === "Enter" && event.currentTarget.blur()}
    />
  );
}

function CommissionInput({ member, onSave }: { member: WithId<Member>; onSave: (value: number) => void }) {
  const [text, setText] = useState(String(member.commissionPct ?? 0));
  function commit() {
    const value = Math.min(100, Math.max(0, Number(text.replace(",", ".")) || 0));
    setText(String(value));
    if (value !== member.commissionPct) onSave(value);
  }
  return (
    <div className="relative w-20">
      <Input
        inputMode="decimal"
        aria-label={`Comissão de ${member.name}`}
        className="pr-6 text-right"
        value={text}
        onChange={(event) => setText(event.target.value)}
        onBlur={commit}
        onKeyDown={(event) => event.key === "Enter" && event.currentTarget.blur()}
      />
      <span className="pointer-events-none absolute top-1/2 right-2 -translate-y-1/2 text-xs text-muted-foreground">%</span>
    </div>
  );
}

function TeamContent() {
  const session = useSession();
  const { base, uid, clinic } = session;
  const { members, loading } = useMembers();
  const { data: invites } = useList<Pick<Invite, "role" | "jobTitle" | "name" | "email" | "phone" | "createdAt" | "expiresAt">>(`${base}/invites`);
  const [inviteTitle, setInviteTitle] = useState("");
  const [inviteRole, setInviteRole] = useState<Role>("profissional");
  const [person, setPerson] = useState({ name: "", phone: "", email: "" });
  const [creating, setCreating] = useState<"sms" | "link" | null>(null);
  const [now] = useState(Date.now);
  const bindPerson = (key: keyof typeof person) => ({
    value: person[key],
    onChange: (event: React.ChangeEvent<HTMLInputElement>) => setPerson((prev) => ({ ...prev, [key]: event.target.value })),
  });

  const patch = (member: WithId<Member>, data: Record<string, unknown>, message: string) =>
    patchItem(`${base}/members/${member.id}`, data).then(
      () => {
        logAudit(session, { action: "Alterou a equipe", target: member.name, detail: Object.entries(data).map(([key, value]) => `${key}=${String(value)}`).join(", ") });
        toast.success(message);
      },
      (error) => toast.error(errorMessage(error)),
    );

  function saveTitle(member: WithId<Member>, locked: boolean, value: string) {
    // Um cargo conhecido sugere o acesso (ex.: Faxineira -> Apoio). Dono e o proprio usuario mantem o acesso.
    const preset = jobPreset(value);
    const access = !locked && preset && preset.role !== member.role ? preset.role : null;
    const message = access
      ? `${member.name}: ${value} · acesso ${ROLE_LABEL[access]}.`
      : value
        ? `Cargo de ${member.name}: ${value}.`
        : `Cargo de ${member.name} removido.`;
    void patch(
      member,
      { jobTitle: value || null, ...(access ? { role: access, attends: attendsAfter(member, access) } : {}) },
      message,
    );
  }

  async function copy(text: string, message: string) {
    try {
      await navigator.clipboard.writeText(text);
      toast.success(message);
    } catch {
      toast.error("Não foi possível copiar. Copie manualmente.");
    }
  }

  async function smsInvite(code: string, who: { name?: string; phone: string; email?: string }, jobTitle?: string) {
    const link = inviteUrl(appOrigin(), code, who);
    const outcome = await sendSingleSms(session, "convite", who.phone, inviteMessage(clinic.name, who.name ?? "", link, jobTitle));
    toast.success(outcome === "enviado" ? "Convite enviado por SMS." : "Abrimos o app de mensagens com o convite pronto. É só enviar.");
  }

  async function invite(mode: "sms" | "link") {
    if (mode === "sms" && !isValidPhone(person.phone)) {
      toast.error("Informe o celular de quem vai receber o SMS (com DDD).");
      return;
    }
    setCreating(mode);
    try {
      const code = await createInvite(session, inviteRole, inviteTitle, person);
      if (mode === "sms") await smsInvite(code, person, inviteTitle.trim() || undefined);
      else await copy(inviteUrl(appOrigin(), code, person), `Convite ${code} criado e link copiado.`);
      setPerson({ name: "", phone: "", email: "" });
      setInviteTitle("");
    } catch (error) {
      toast.error(errorMessage(error));
    }
    setCreating(null);
  }

  return (
    <>
      <PageHeader title="Equipe" description="Funcionários, cargos, permissões e comissões." />

      <datalist id={TITLES_LIST_ID}>
        {JOB_TITLES.map((item) => (
          <option key={item.title} value={item.title} />
        ))}
      </datalist>

      <Card>
        <CardHeader>
          <CardTitle>Cadastrar profissional ou funcionário</CardTitle>
          <CardDescription>
            Preencha o que já sabe (nome, celular e e-mail), escolha o cargo e envie o link por SMS: a pessoa abre, confere os dados, cria a própria senha e entra
            já com o cargo e o acesso definidos. Válido por 7 dias.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-3">
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="Nome">{(id) => <Input id={id} autoComplete="off" {...bindPerson("name")} />}</Field>
            <Field label="Celular">{(id) => <Input id={id} type="tel" placeholder="(11) 90000-0000" {...bindPerson("phone")} />}</Field>
            <Field label="E-mail">{(id) => <Input id={id} type="email" {...bindPerson("email")} />}</Field>
          </div>
          <div className="grid items-end gap-3 sm:grid-cols-[1fr_12rem]">
            <Field label="Cargo">
              {(id) => (
                <Input
                  id={id}
                  list={TITLES_LIST_ID}
                  placeholder="Ex.: Doutor(a), Faxineira, Esteticista"
                  value={inviteTitle}
                  onChange={(event) => {
                    setInviteTitle(event.target.value);
                    const preset = jobPreset(event.target.value);
                    if (preset) setInviteRole(preset.role);
                  }}
                />
              )}
            </Field>
            <Field label="Acesso ao sistema">
              {(id) => (
                <Select value={inviteRole} onValueChange={(value) => setInviteRole(value as Role)}>
                  <SelectTrigger id={id} className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {ROLES.map((role) => (
                      <SelectItem key={role} value={role}>
                        {ROLE_LABEL[role]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            </Field>
          </div>
          <p className="text-xs text-muted-foreground">{ROLE_HELP[inviteRole]}</p>
          <div className="flex flex-wrap gap-2">
            <Button onClick={() => invite("sms")} disabled={creating !== null}>
              {creating === "sms" ? <Spinner /> : <Send />} Enviar convite por SMS
            </Button>
            <Button variant="outline" onClick={() => invite("link")} disabled={creating !== null}>
              {creating === "link" ? <Spinner /> : <UserPlus />} Só gerar link
            </Button>
          </div>

          {invites.length > 0 && (
            <ul className="grid gap-1.5">
              {[...invites]
                .sort((a, b) => b.createdAt - a.createdAt)
                .map((item) => (
                  <li key={item.id} className="flex flex-wrap items-center gap-2 rounded-lg border px-2.5 py-1.5 text-sm">
                    <code className="font-mono font-semibold tracking-wider">{item.id}</code>
                    {item.name && <span className="font-medium">{item.name}</span>}
                    <Badge variant="secondary">{item.jobTitle || ROLE_LABEL[item.role]}</Badge>
                    <span className="text-xs text-muted-foreground">
                      Acesso: {ROLE_LABEL[item.role]} · {item.expiresAt < now ? "Expirado" : `expira em ${formatDateTime(item.expiresAt)}`}
                    </span>
                    <div className="ml-auto flex gap-1">
                      {item.phone && (
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          aria-label="Reenviar SMS"
                          onClick={() =>
                            smsInvite(item.id, { name: item.name, phone: item.phone as string, email: item.email }, item.jobTitle).catch((error) =>
                              toast.error(errorMessage(error)),
                            )
                          }
                        >
                          <Send />
                        </Button>
                      )}
                      <Button variant="ghost" size="icon-sm" aria-label="Copiar código" onClick={() => copy(item.id, "Código copiado.")}>
                        <Copy />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        aria-label="Copiar link"
                        onClick={() => copy(inviteUrl(appOrigin(), item.id, item), "Link copiado.")}
                      >
                        <Link2 />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        aria-label="Revogar convite"
                        onClick={() =>
                          revokeInvite(session, item.id).then(
                            () => toast.success("Convite revogado."),
                            (error) => toast.error(errorMessage(error)),
                          )
                        }
                      >
                        <Trash2 />
                      </Button>
                    </div>
                  </li>
                ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <AccountsPanel />

      {loading ? (
        <LoadingBlock />
      ) : (
        <div className="rounded-xl border bg-card">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Funcionário</TableHead>
                <TableHead>Celular</TableHead>
                <TableHead>Cargo</TableHead>
                <TableHead>Acesso</TableHead>
                <TableHead>Na agenda</TableHead>
                <TableHead>Envia pendências</TableHead>
                <TableHead>Comissão</TableHead>
                <TableHead>Ativo</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {members.map((member) => {
                // O dono da clinica e o proprio usuario nao podem ser rebaixados nem desativados por aqui.
                const locked = member.id === uid || member.id === clinic.ownerId;
                const onAgenda = attends(member);
                return (
                  <TableRow key={member.id}>
                    <TableCell>
                      <span className="font-medium">{member.name}</span>
                      {member.id === clinic.ownerId && <Badge className="ml-2">Dono</Badge>}
                      <span className="block text-xs text-muted-foreground">{member.email}</span>
                    </TableCell>
                    <TableCell>
                      <PhoneInput
                        key={member.phone ?? ""}
                        member={member}
                        onSave={(value) => patch(member, { phone: value || null }, value ? `Celular de ${member.name} salvo.` : `Celular de ${member.name} removido.`)}
                      />
                    </TableCell>
                    <TableCell>
                      <JobTitleInput key={member.jobTitle ?? ""} member={member} onSave={(value) => saveTitle(member, locked, value)} />
                      {!member.jobTitle && <span className="mt-0.5 block text-xs text-muted-foreground">{memberTitle(member)}</span>}
                    </TableCell>
                    <TableCell>
                      <Select
                        value={member.role}
                        disabled={locked}
                        onValueChange={(role) =>
                          patch(
                            member,
                            { role, attends: attendsAfter(member, role as Role) },
                            `${member.name}: acesso ${ROLE_LABEL[role as Role]}.`,
                          )
                        }
                      >
                        <SelectTrigger className="w-36" aria-label={`Acesso de ${member.name}`}>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {ROLES.map((role) => (
                            <SelectItem key={role} value={role}>
                              {ROLE_LABEL[role]}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </TableCell>
                    <TableCell>
                      <Switch
                        checked={onAgenda}
                        disabled={member.role === "apoio"}
                        aria-label={`${member.name} aparece na agenda`}
                        onCheckedChange={(value) =>
                          patch(member, { attends: value }, value ? `${member.name} agora aparece na agenda.` : `${member.name} saiu da agenda.`)
                        }
                      />
                    </TableCell>
                    <TableCell>
                      <Switch
                        checked={hasFullAccess(member.role) || member.canAssign === true}
                        disabled={hasFullAccess(member.role)}
                        aria-label={`${member.name} pode enviar pendências`}
                        onCheckedChange={(value) =>
                          patch(
                            member,
                            { canAssign: value },
                            value ? `${member.name} agora pode enviar pendências.` : `${member.name} não envia mais pendências.`,
                          )
                        }
                      />
                    </TableCell>
                    <TableCell>
                      {onAgenda ? (
                        <CommissionInput
                          key={member.commissionPct}
                          member={member}
                          onSave={(commissionPct) => patch(member, { commissionPct }, `Comissão de ${member.name}: ${commissionPct}%.`)}
                        />
                      ) : (
                        <span className="text-muted-foreground">—</span>
                      )}
                    </TableCell>
                    <TableCell>
                      <Switch
                        checked={member.active}
                        disabled={locked}
                        aria-label={`${member.name} ativo`}
                        onCheckedChange={(active) => patch(member, { active }, active ? "Acesso reativado." : "Acesso desativado.")}
                      />
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      )}
    </>
  );
}

export default function TeamPage() {
  return (
    <ReleaseOnly>
      <TeamContent />
    </ReleaseOnly>
  );
}
