"use client";

import { Copy, Crown, Link2, Pencil, Send, Trash2, UserPlus } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { useSession } from "@/components/auth-provider";
import { Hint } from "@/components/hint";
import { Field, LoadingBlock, PageHeader, PhoneInput, ReleaseOnly, Spinner } from "@/components/shared";
import { AccountsPanel } from "@/components/team/accounts-panel";
import { DeleteMemberButton } from "@/components/team/delete-member";
import { MemberDialog } from "@/components/team/member-dialog";
import { UserAvatar } from "@/components/user-avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useMembers } from "@/hooks/use-clinic";
import { useList } from "@/hooks/use-realtime";
import { addMember, createInvite, logAudit, mergeMember, patchItem, revokeInvite, setOwnership } from "@/lib/actions";
import { errorMessage } from "@/lib/firebase";
import { formatDate, formatDateTime, formatMoney, formatPhone, todayISO } from "@/lib/format";
import { managesOwners, OWNERSHIP_LABEL, ownershipOf, ownersOf, type Ownership } from "@/lib/owners";
import { findSalaryBill } from "@/lib/payroll";
import { hasManagement } from "@/lib/permissions";
import { inviteMessage, inviteUrl, isValidPhone } from "@/lib/sms";
import { appOrigin, openSms } from "@/lib/sms-client";
import {
  JOB_TITLES,
  ROLE_HELP,
  ROLE_LABEL,
  attends,
  defaultAttends,
  jobPreset,
  memberTitle,
  type Bill,
  type Invite,
  type Member,
  type Role,
  type WithId,
} from "@/lib/types";

const ROLES = Object.keys(ROLE_LABEL) as Role[];
const TITLES_LIST_ID = "cargos-sugeridos";
const NOT_OWNER = "__nao__";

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
function MemberPhone({ member, onSave }: { member: WithId<Member>; onSave: (value: string) => void }) {
  const [text, setText] = useState(formatPhone(member.phone ?? ""));
  function commit() {
    const value = text.trim();
    if (value && !isValidPhone(value)) {
      toast.error("Celular inválido. Use o DDD, ex.: (11) 90000-0000.");
      setText(formatPhone(member.phone ?? ""));
      return;
    }
    if (value !== (member.phone ?? "")) onSave(value);
  }
  return (
    <PhoneInput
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
  // Contas da empresa: o salario de cada pessoa fica na conta "Salario" dela (so a gestao le).
  const { data: bills } = useList<Bill>(`${base}/bills`);
  const [sheet, setSheet] = useState<{ member: WithId<Member>; tab: "dados" | "salario" } | null>(null);
  const [inviteTitle, setInviteTitle] = useState("");
  const [inviteRole, setInviteRole] = useState<Role>("profissional");
  const [person, setPerson] = useState({ name: "", phone: "", email: "", birthDate: "" });
  const [creating, setCreating] = useState<"add" | "sms" | "link" | null>(null);
  const [busyMember, setBusyMember] = useState<string | null>(null);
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

  function smsInvite(code: string, who: { name?: string; phone: string; email?: string }, jobTitle?: string) {
    const link = inviteUrl(appOrigin(), code, who);
    openSms(who.phone, inviteMessage(clinic.name, who.name ?? "", link, jobTitle));
  }

  /**
   * Cadastra o funcionario direto (ja aparece na equipe e na agenda). O convite de acesso ao sistema e opcional:
   * "sms" envia o link para ele criar a senha, "link" so copia o link.
   */
  async function addEmployee(mode: "add" | "sms" | "link") {
    if (person.name.trim().length < 2) return void toast.error("Informe o nome do funcionário.");
    if (!person.birthDate) return void toast.error("Informe a data de nascimento.");
    if (person.phone.trim() && !isValidPhone(person.phone)) return void toast.error("Celular inválido. Use o DDD, ex.: (11) 90000-0000.");
    if (mode === "sms" && !isValidPhone(person.phone)) return void toast.error("Informe o celular de quem vai receber o SMS (com DDD).");
    setCreating(mode);
    try {
      const title = inviteTitle.trim();
      const memberId = await addMember(session, { ...person, role: inviteRole, jobTitle: title });
      logAudit(session, { action: "Cadastrou funcionário", target: person.name.trim(), detail: `${title || ROLE_LABEL[inviteRole]} · acesso ${ROLE_LABEL[inviteRole]}` });
      if (mode === "add") {
        toast.success(`${person.name.trim()} foi adicionado(a) à equipe.`);
      } else {
        const who = { name: person.name, phone: person.phone, email: person.email };
        const code = await createInvite(session, inviteRole, title, { ...who, memberId });
        if (mode === "sms") smsInvite(code, who, title || undefined);
        else await copy(inviteUrl(appOrigin(), code, who), "Funcionário adicionado e link de acesso copiado.");
      }
      setPerson({ name: "", phone: "", email: "", birthDate: "" });
      setInviteTitle("");
    } catch (error) {
      toast.error(errorMessage(error));
    }
    setCreating(null);
  }

  /** Convite de acesso para quem ja esta na equipe sem login: SMS se tiver celular, senao copia o link. */
  async function inviteExisting(member: WithId<Member>) {
    setBusyMember(member.id);
    try {
      const who = { name: member.name, phone: member.phone ?? "", email: member.email };
      const code = await createInvite(session, member.role, member.jobTitle ?? "", { ...who, memberId: member.id });
      if (member.phone && isValidPhone(member.phone)) smsInvite(code, who, member.jobTitle);
      else await copy(inviteUrl(appOrigin(), code, who), "Link de acesso copiado. Envie para a pessoa criar a senha.");
    } catch (error) {
      toast.error(errorMessage(error));
    }
    setBusyMember(null);
  }

  // Donos e socios: so eles (e quem criou a clinica) definem outros donos e mexem no acesso uns dos outros.
  const ownerManager = managesOwners(members.find((member) => member.id === uid), uid, clinic);
  const owners = ownersOf(members, clinic);

  async function changeOwner(member: WithId<Member>, choice: Ownership | null) {
    try {
      const { promoted } = await setOwnership(session, member, choice, members);
      if (!choice) toast.success(`${member.name} não está mais marcado(a) como dono ou sócio.`, { description: "O acesso continua o mesmo. Mude na coluna “Acesso”, se precisar." });
      else toast.success(`${member.name} agora é ${OWNERSHIP_LABEL[choice].toLowerCase()} da clínica.`, promoted ? { description: "Dono e sócio mexem em tudo: o acesso mudou para Administrador.", duration: 9000 } : undefined);
    } catch (error) {
      toast.error(errorMessage(error));
    }
  }

  /** A pessoa criou o login pelo convite: une com o cadastro sem login (agenda, comissao e cargo passam para o login). */
  async function merge(from: WithId<Member>, to: WithId<Member>) {
    setBusyMember(to.id);
    try {
      await mergeMember(session, from, to);
      logAudit(session, { action: "Uniu cadastros da equipe", target: to.name });
      toast.success(`Cadastros de ${to.name} unidos: a agenda e a comissão foram mantidas.`);
    } catch (error) {
      toast.error(errorMessage(error));
    }
    setBusyMember(null);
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
            Preencha os dados e clique em <strong>Adicionar funcionário</strong>. O acesso ao sistema é opcional.
            <Hint>
              A pessoa já entra na equipe, na agenda e nas comissões. Para dar acesso ao sistema, envie o convite agora ou depois (por SMS, pelo app de mensagens
              do seu celular): ela cria a própria senha. O convite vale 7 dias.
            </Hint>
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-3">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Field label="Nome">{(id) => <Input id={id} autoComplete="off" {...bindPerson("name")} />}</Field>
            <Field label="Celular">{(id) => <PhoneInput id={id} autoComplete="off" {...bindPerson("phone")} />}</Field>
            <Field label="E-mail (opcional)">{(id) => <Input id={id} type="email" autoComplete="off" {...bindPerson("email")} />}</Field>
            <Field label="Data de nascimento">{(id) => <Input id={id} type="date" max={todayISO()} {...bindPerson("birthDate")} />}</Field>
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
            <Button onClick={() => addEmployee("add")} disabled={creating !== null}>
              {creating === "add" ? <Spinner /> : <UserPlus />} Adicionar funcionário
            </Button>
            <Button
              variant="outline"
              className="max-sm:h-auto max-sm:min-h-8 max-sm:py-1 max-sm:whitespace-normal"
              onClick={() => addEmployee("sms")}
              disabled={creating !== null}
            >
              {creating === "sms" ? <Spinner /> : <Send />} Adicionar e enviar acesso por SMS
            </Button>
            <Button
              variant="ghost"
              className="max-sm:h-auto max-sm:min-h-8 max-sm:py-1 max-sm:whitespace-normal"
              onClick={() => addEmployee("link")}
              disabled={creating !== null}
            >
              {creating === "link" ? <Spinner /> : <Link2 />} Adicionar e copiar link de acesso
            </Button>
          </div>

          {invites.length > 0 && (
            <ul className="grid gap-1.5">
              {[...invites]
                .sort((a, b) => b.createdAt - a.createdAt)
                .map((item) => (
                  <li key={item.id} className="flex flex-wrap items-center gap-2 rounded-lg border px-2.5 py-1.5 text-sm">
                    <code className="font-mono font-semibold tracking-wider">{item.id}</code>
                    {item.name && <span className="min-w-0 font-medium break-words">{item.name}</span>}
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
                          onClick={() => smsInvite(item.id, { name: item.name, phone: item.phone as string, email: item.email }, item.jobTitle)}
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

      {!loading && (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border bg-card px-4 py-3 text-sm">
          <Crown className="size-4 shrink-0 text-primary" />
          <span className="font-medium">Donos e sócios:</span>
          {owners.length === 0 ? (
            <span className="text-muted-foreground">ninguém marcado</span>
          ) : (
            owners.map((owner) => (
              <Badge key={owner.id} variant="secondary">
                {owner.name} · {OWNERSHIP_LABEL[owner.ownership]}
              </Badge>
            ))
          )}
          <Hint>
            Pode haver mais de um dono ou sócio. {ownerManager ? "Defina na coluna “Acesso” de cada pessoa." : "Só um dono ou sócio define quem são."} Quem é marcado passa a ter o acesso Administrador, recebe o resumo mensal do
            dono, e só outro dono ou sócio muda o acesso dele, desativa ou exclui.
          </Hint>
        </div>
      )}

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
                <TableHead>Salário</TableHead>
                <TableHead>Ativo</TableHead>
                <TableHead className="w-0">
                  <span className="sr-only">Excluir</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {members.map((member) => {
                // O proprio usuario nao se rebaixa nem se desativa; dono e socio so sao alterados por outro dono ou socio.
                const ownership = ownershipOf(member, member.id, clinic);
                const locked = member.id === uid || (ownership !== null && !ownerManager);
                const onAgenda = attends(member);
                // Entrou pelo convite de acesso de um cadastro sem login que ainda existe: oferece unir os dois.
                const replaced = member.replaces ? members.find((item) => item.id === member.replaces && item.noLogin) : undefined;
                return (
                  <TableRow key={member.id}>
                    <TableCell>
                      <div className="flex items-start gap-2.5">
                        <UserAvatar uid={member.id} name={member.name} avatar={member.avatar} className="mt-0.5 size-9" />
                        <div className="min-w-0">
                      <span className="font-medium">{member.name}</span>
                      {ownership && <Badge className="ml-2">{OWNERSHIP_LABEL[ownership]}</Badge>}
                      {member.noLogin && (
                        <Badge variant="secondary" className="ml-2" title="Cadastrado sem acesso ao sistema">
                          Sem login
                        </Badge>
                      )}
                      <span className="block text-xs text-muted-foreground">
                        {member.email}
                        {member.birthDate ? `${member.email ? " · " : ""}nasc. ${formatDate(member.birthDate)}` : ""}
                      </span>
                      <Button variant="link" size="sm" className="h-auto p-0 text-xs" onClick={() => setSheet({ member, tab: "dados" })}>
                        <Pencil /> Editar ficha
                      </Button>
                      {member.noLogin && (
                        <Button variant="link" size="sm" className="ml-3 h-auto p-0 text-xs" disabled={busyMember !== null} onClick={() => inviteExisting(member)}>
                          {busyMember === member.id ? <Spinner /> : <Send />} Enviar convite de acesso
                        </Button>
                      )}
                      {replaced && (
                        <Button variant="link" size="sm" className="h-auto p-0 text-xs" disabled={busyMember !== null} onClick={() => merge(replaced, member)}>
                          {busyMember === member.id ? <Spinner /> : <UserPlus />} Unir com o cadastro sem login
                        </Button>
                      )}
                        </div>
                      </div>
                    </TableCell>
                    <TableCell>
                      <MemberPhone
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
                      {ownerManager && (
                        <Select value={ownership ?? NOT_OWNER} onValueChange={(value) => void changeOwner(member, value === NOT_OWNER ? null : (value as Ownership))}>
                          <SelectTrigger className="mt-1.5 w-36" aria-label={`${member.name} é dono ou sócio da clínica?`}>
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value={NOT_OWNER}>Não é dono</SelectItem>
                            <SelectItem value="dono">{OWNERSHIP_LABEL.dono}</SelectItem>
                            <SelectItem value="socio">{OWNERSHIP_LABEL.socio}</SelectItem>
                          </SelectContent>
                        </Select>
                      )}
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
                        checked={hasManagement(session.permissions, member.role) || member.canAssign === true}
                        disabled={hasManagement(session.permissions, member.role)}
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
                      {(() => {
                        const salary = findSalaryBill(bills, member.id);
                        return (
                          <Button variant="outline" size="sm" aria-label={`Salário de ${member.name}`} onClick={() => setSheet({ member, tab: "salario" })}>
                            {salary ? `${formatMoney(salary.amount)} · dia ${salary.dueDay ?? "—"}` : "Definir salário"}
                          </Button>
                        );
                      })()}
                    </TableCell>
                    <TableCell>
                      <Switch
                        checked={member.active}
                        disabled={locked}
                        aria-label={`${member.name} ativo`}
                        onCheckedChange={(active) => patch(member, { active }, active ? "Acesso reativado." : "Acesso desativado.")}
                      />
                    </TableCell>
                    <TableCell>
                      {locked ? (
                        <span className="block size-8" aria-hidden />
                      ) : (
                        <DeleteMemberButton member={member} />
                      )}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      )}

      {sheet && (
        <MemberDialog
          key={`${sheet.member.id}-${sheet.tab}`}
          member={members.find((item) => item.id === sheet.member.id) ?? sheet.member}
          bills={bills}
          locked={sheet.member.id === uid || (ownershipOf(members.find((item) => item.id === sheet.member.id) ?? sheet.member, sheet.member.id, clinic) !== null && !ownerManager)}
          tab={sheet.tab}
          onClose={() => setSheet(null)}
        />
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
