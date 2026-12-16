"use client";

import { useState } from "react";
import { toast } from "sonner";
import { useSession } from "@/components/auth-provider";
import { Hint } from "@/components/hint";
import { Field, MoneyInput, PhoneInput, Spinner } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { saveMemberSheet } from "@/lib/actions";
import { errorMessage } from "@/lib/firebase";
import { formatMoney, formatPhone, monthLabel, todayISO } from "@/lib/format";
import { findSalaryBill, suggestStartMonth } from "@/lib/payroll";
import { isValidPhone } from "@/lib/sms";
import { hasManagement } from "@/lib/permissions";
import { attends, defaultAttends, JOB_TITLES, PAYMENT_LABEL, ROLE_HELP, ROLE_LABEL, type Bill, type Member, type PaymentMethod, type Role, type WithId } from "@/lib/types";

const ROLES = Object.keys(ROLE_LABEL) as Role[];

/** Admin mantem o que ja estava; os demais acessos tem um padrao (so profissional aparece na agenda). */
const attendsAfter = (member: Pick<Member, "role" | "attends">, role: Role): boolean => (role === "admin" ? attends(member) : defaultAttends(role));

/**
 * Ficha do funcionario (so o administrador): dados, acesso, comissao e, na outra aba, salario e dados para pagar. O salario fica
 * na conta "Salario" da pessoa em Contas da empresa, que so a gestao le (a lista de equipe e visivel a todos, entao nao entra ali).
 * `locked`: o proprio usuario nao muda o proprio acesso nem se desativa, e dono ou socio so e alterado por outro dono ou socio.
 */
export function MemberDialog({ member, bills, locked, tab = "dados", onClose }: { member: WithId<Member>; bills: WithId<Bill>[]; locked: boolean; tab?: "dados" | "salario"; onClose: () => void }) {
  const session = useSession();
  const salaryBill = findSalaryBill(bills, member.id);
  const today = todayISO();
  const [data, setData] = useState({
    name: member.name,
    phone: formatPhone(member.phone ?? ""),
    birthDate: member.birthDate ?? "",
    jobTitle: member.jobTitle ?? "",
    role: member.role,
    onAgenda: attends(member),
    canAssign: member.canAssign === true,
    commission: String(member.commissionPct ?? 0),
    active: member.active,
  });
  const [pay, setPay] = useState({
    amount: salaryBill?.amount ?? 0,
    dueDay: String(salaryBill?.dueDay ?? 5),
    payMethod: (salaryBill?.payMethod ?? "pix") as PaymentMethod,
    payInfo: salaryBill?.payInfo ?? "",
    notes: salaryBill?.notes ?? "",
    fromMonth: "auto",
  });
  const [pending, setPending] = useState(false);
  // Quem tem a Gestao ja envia pendencias; para os demais, o administrador liga pessoa a pessoa.
  const manages = (role: Role) => hasManagement(session.permissions, role);
  const setD = (patch: Partial<typeof data>) => setData((prev) => ({ ...prev, ...patch }));
  const setP = (patch: Partial<typeof pay>) => setPay((prev) => ({ ...prev, ...patch }));

  const dueDay = Math.round(Number(pay.dueDay));
  const nextMonth = suggestStartMonth(`${today.slice(0, 7)}-31`, 1);
  const autoMonth = suggestStartMonth(today, Number.isFinite(dueDay) ? dueDay : 5);
  const salaryTouched = salaryBill
    ? pay.amount !== salaryBill.amount ||
      dueDay !== (salaryBill.dueDay ?? dueDay) ||
      pay.payMethod !== (salaryBill.payMethod ?? "pix") ||
      pay.payInfo.trim() !== (salaryBill.payInfo ?? "") ||
      pay.notes.trim() !== (salaryBill.notes ?? "")
    : pay.amount > 0;

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const name = data.name.trim();
    if (name.length < 2) return void toast.error("Informe o nome.");
    if (data.phone.trim() && !isValidPhone(data.phone)) return void toast.error("Celular inválido. Use o DDD, ex.: (11) 90000-0000.");
    const commission = Math.min(100, Math.max(0, Number(data.commission.replace(",", ".")) || 0));
    if (pay.amount > 0 && !(dueDay >= 1 && dueDay <= 31)) return void toast.error("Informe o dia do pagamento do salário (1 a 31).");

    const fields: Record<string, string | number | boolean | null> = {};
    if (name !== member.name) fields.name = name;
    if (formatPhone(data.phone) !== formatPhone(member.phone ?? "")) fields.phone = data.phone.trim() || null;
    if ((data.birthDate || null) !== (member.birthDate ?? null)) fields.birthDate = data.birthDate || null;
    if ((data.jobTitle.trim() || null) !== (member.jobTitle ?? null)) fields.jobTitle = data.jobTitle.trim() || null;
    if (!locked && data.role !== member.role) fields.role = data.role;
    if (data.onAgenda !== attends(member)) fields.attends = data.onAgenda;
    if (!manages(data.role) && data.canAssign !== (member.canAssign === true)) fields.canAssign = data.canAssign;
    if (commission !== (member.commissionPct ?? 0)) fields.commissionPct = commission;
    if (!locked && data.active !== member.active) fields.active = data.active;

    setPending(true);
    try {
      const result = await saveMemberSheet(session, {
        member,
        fields,
        ...(salaryTouched
          ? {
              salary: {
                bills,
                input: { amount: pay.amount, dueDay: Number.isFinite(dueDay) ? dueDay : 5, payMethod: pay.payMethod, payInfo: pay.payInfo, notes: pay.notes, ...(pay.fromMonth !== "auto" ? { fromMonth: pay.fromMonth } : {}) },
              },
            }
          : {}),
      });
      const changed = Object.keys(fields).length > 0 || (result.salary !== null && result.salary !== "igual");
      toast.success(changed ? `Ficha de ${name.split(" ")[0]} salva.` : "Nada mudou.");
      onClose();
    } catch (error) {
      toast.error(errorMessage(error));
      setPending(false);
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Ficha de {member.name}</DialogTitle>
          <DialogDescription>Dados do cadastro, acesso e comissão, e o salário com os dados para pagar. Tudo o que muda fica na auditoria.</DialogDescription>
        </DialogHeader>
        <datalist id="cargos-da-ficha">
          {JOB_TITLES.map((item) => (
            <option key={item.title} value={item.title} />
          ))}
        </datalist>
        <form onSubmit={submit} className="grid gap-4">
          <Tabs defaultValue={tab}>
            <TabsList>
              <TabsTrigger value="dados">Dados e acesso</TabsTrigger>
              <TabsTrigger value="salario">Salário e pagamento</TabsTrigger>
            </TabsList>

            <TabsContent value="dados" className="grid gap-4 pt-2">
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Nome" hint="Atendimentos antigos mantêm o nome da época.">
                  {(id) => <Input id={id} required maxLength={60} value={data.name} onChange={(event) => setD({ name: event.target.value })} />}
                </Field>
                <Field label="Celular">{(id) => <PhoneInput id={id} value={data.phone} onChange={(event) => setD({ phone: event.target.value })} />}</Field>
                <Field label="Data de nascimento">{(id) => <Input id={id} type="date" max={today} value={data.birthDate} onChange={(event) => setD({ birthDate: event.target.value })} />}</Field>
                <Field label="Cargo">{(id) => <Input id={id} list="cargos-da-ficha" maxLength={40} placeholder="Ex.: Doutor(a), Faxineira" value={data.jobTitle} onChange={(event) => setD({ jobTitle: event.target.value })} />}</Field>
              </div>
              <p className="text-xs text-muted-foreground">E-mail de login: {member.email || "—"} (não muda aqui, é o da conta de acesso).</p>

              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Acesso ao sistema" hint={ROLE_HELP[data.role]}>
                  {(id) => (
                    <Select
                      value={data.role}
                      disabled={locked}
                      onValueChange={(role) => setD({ role: role as Role, onAgenda: attendsAfter(member, role as Role), canAssign: manages(role as Role) ? false : data.canAssign })}
                    >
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
                {data.onAgenda && (
                  <Field label="Comissão (%)" hint="Sobre os atendimentos concluídos.">
                    {(id) => <Input id={id} inputMode="decimal" value={data.commission} onChange={(event) => setD({ commission: event.target.value })} />}
                  </Field>
                )}
              </div>
              <div className="grid gap-3 text-sm">
                <label className="flex items-center justify-between gap-3">
                  Aparece na agenda
                  <Switch checked={data.onAgenda} disabled={data.role === "apoio"} onCheckedChange={(onAgenda) => setD({ onAgenda })} />
                </label>
                <label className="flex items-center justify-between gap-3">
                  Pode enviar pendências
                  <Switch checked={manages(data.role) || data.canAssign} disabled={manages(data.role)} onCheckedChange={(canAssign) => setD({ canAssign })} />
                </label>
                <label className="flex items-center justify-between gap-3">
                  Acesso ativo
                  <Switch checked={data.active} disabled={locked} onCheckedChange={(active) => setD({ active })} />
                </label>
                {locked && <p className="text-xs text-muted-foreground">Você não muda o seu próprio acesso nem se desativa, e só um dono ou sócio muda o acesso de outro dono ou sócio.</p>}
              </div>
            </TabsContent>

            <TabsContent value="salario" className="grid gap-4 pt-2">
              <p className="text-sm text-muted-foreground">
                Só a gestão vê o salário. Ele vira a conta “Salário” desta pessoa em Contas da empresa, que repete todo mês e aparece em Pagamento e salários (com comissões e descontos).
                <Hint>Salário R$ 0,00 encerra o salário fixo (quem recebe só comissão). Reajustar vale para os meses ainda não pagos.</Hint>
              </p>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Salário mensal">{(id) => <MoneyInput id={id} value={pay.amount} onChange={(amount) => setP({ amount })} />}</Field>
                <Field label="Dia do pagamento" hint="1 a 31 (em meses curtos vale o último dia).">
                  {(id) => <Input id={id} inputMode="numeric" maxLength={2} value={pay.dueDay} onChange={(event) => setP({ dueDay: event.target.value.replace(/\D/g, "") })} />}
                </Field>
              </div>
              {!salaryBill && pay.amount > 0 && (
                <Field label="Começa a valer em" hint="Assim o sistema não cobra como atrasado um salário que você acabou de cadastrar.">
                  {(id) => (
                    <Select value={pay.fromMonth} onValueChange={(fromMonth) => setP({ fromMonth })}>
                      <SelectTrigger id={id} className="w-full sm:w-64">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="auto">Automático ({monthLabel(autoMonth)})</SelectItem>
                        <SelectItem value={today.slice(0, 7)}>Este mês ({monthLabel(today.slice(0, 7))})</SelectItem>
                        <SelectItem value={nextMonth}>Mês que vem ({monthLabel(nextMonth)})</SelectItem>
                      </SelectContent>
                    </Select>
                  )}
                </Field>
              )}
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Forma de pagamento">
                  {(id) => (
                    <Select value={pay.payMethod} onValueChange={(payMethod) => setP({ payMethod: payMethod as PaymentMethod })}>
                      <SelectTrigger id={id} className="w-full">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {(["pix", "dinheiro"] as PaymentMethod[]).map((key) => (
                          <SelectItem key={key} value={key}>
                            {PAYMENT_LABEL[key]}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  )}
                </Field>
                <Field label="Dados para pagar" hint="Chave Pix, banco, agência e conta.">
                  {(id) => <Input id={id} maxLength={200} value={pay.payInfo} onChange={(event) => setP({ payInfo: event.target.value })} />}
                </Field>
              </div>
              {member.pixKey && pay.payInfo.trim() !== member.pixKey && (
                <p className="text-xs text-muted-foreground">
                  A própria pessoa cadastrou a chave Pix <strong className="text-foreground">{member.pixKey}</strong> (para comissão).{" "}
                  <Button type="button" variant="link" className="h-auto p-0 text-xs" onClick={() => setP({ payInfo: `Pix ${member.pixKey}` })}>
                    Usar nos dados de pagamento
                  </Button>
                </p>
              )}
              <Field label="Observações (opcional)" hint="Ex.: combinado, vale-transporte, data de admissão.">
                {(id) => <Input id={id} maxLength={300} value={pay.notes} onChange={(event) => setP({ notes: event.target.value })} />}
              </Field>
              {salaryBill && <p className="text-xs text-muted-foreground">Hoje: {formatMoney(salaryBill.amount)} por mês, dia {salaryBill.dueDay ?? "—"}.</p>}
            </TabsContent>
          </Tabs>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancelar
            </Button>
            <Button type="submit" disabled={pending}>
              {pending && <Spinner />} Salvar ficha
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
