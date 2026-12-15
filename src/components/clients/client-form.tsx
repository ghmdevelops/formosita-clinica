"use client";

import { Trash2, TriangleAlert } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { StatusBadge } from "@/components/agenda/appointment-details";
import { AddressFields, type AddressValues } from "@/components/address-fields";
import { useSession } from "@/components/auth-provider";
import { ClientHealthFields } from "@/components/clients/client-health-fields";
import { ConfirmDialog, Field, LoadingBlock, PhoneInput, SubmitButton } from "@/components/shared";
import { ClientTerms } from "@/components/consent/client-terms";
import { DuplicateWarning, useDuplicateMatches } from "@/components/clients/duplicate-warning";
import { PortalSummary } from "@/components/clients/portal-summary";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { useClientHealth } from "@/hooks/use-client-health";
import { useList } from "@/hooks/use-realtime";
import { logFichaAccess, removeItem, saveClientHealth, saveItem, patchItem } from "@/lib/actions";
import { buildClient, clientFormFrom, clientProblem, CONTACT_PREF_LABEL, GENDER_LABEL, healthFrom, isMinor, type ClientFormValues, type HealthValues } from "@/lib/client-record";
import { cpfDigits, formatCpf, isValidCpf } from "@/lib/consent";
import { errorMessage } from "@/lib/firebase";
import { formatDate, formatMoney, formatPhone, todayISO } from "@/lib/format";
import { isValidPhone } from "@/lib/sms";
import { SOURCE_OPTIONS, type Appointment, type Client, type WithId } from "@/lib/types";

function ClientHistory({ clientId }: { clientId: string }) {
  const { base } = useSession();
  const { data, loading } = useList<Appointment>(`${base}/appointments`, { orderBy: "clientId", equalTo: clientId });
  const history = [...data].sort((a, b) => `${b.date}${b.start}`.localeCompare(`${a.date}${a.start}`));
  const spent = history.filter((item) => item.status === "concluido").reduce((sum, item) => sum + item.price, 0);
  if (loading) return <LoadingBlock />;
  return (
    <div className="grid gap-2 text-sm">
      <p className="font-medium">
        Histórico · {history.length} agendamento(s) · {formatMoney(spent)} em procedimentos concluídos
      </p>
      {history.slice(0, 6).map((item) => (
        <div key={item.id} className="flex items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5">
          <span className="min-w-0 truncate">
            {formatDate(item.date)} {item.start} · {item.procedureName}
          </span>
          <StatusBadge status={item.status} />
        </div>
      ))}
    </div>
  );
}

type TabKey = "dados" | "endereco" | "contatos" | "saude";

/**
 * Cadastro manual ou edicao de cliente. `initial` pre-preenche um cadastro novo (ex.: ficha recebida por SMS);
 * `intakeToken` marca essa ficha como "cadastrada" depois de salvar. A ficha tem quatro abas: dados, endereco, contatos
 * (emergencia e responsavel legal) e saude (so para quem o administrador liberou).
 */
export function ClientForm({
  client,
  initial,
  intakeToken,
  onDone,
  onOpenExisting,
}: {
  client: WithId<Client> | null;
  initial?: Partial<Client>;
  intakeToken?: string;
  onDone: () => void;
  /** Se informado, o aviso de cadastro repetido ganha o botao "Usar esta ficha". */
  onOpenExisting?: (client: WithId<Client>) => void;
}) {
  const session = useSession();
  const { base, isAdmin } = session;
  const source = client ?? initial;
  // Quem abriu a ficha de quem fica no registro de acessos (visivel ao administrador).
  useEffect(() => {
    if (client) logFichaAccess(session, client);
    // So na abertura de cada ficha.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [client?.id]);
  const [form, setForm] = useState<ClientFormValues>(() => clientFormFrom(source, formatPhone));
  const [tab, setTab] = useState<TabKey>("dados");
  const [pending, setPending] = useState(false);
  const [otherPerson, setOtherPerson] = useState(false);
  const { matches, strong } = useDuplicateMatches(form.name, form.phone, client?.id);
  const health = useClientHealth(client?.id ?? null);
  // Saude: `null` = a pessoa ainda nao mexeu (vale o que esta gravado).
  const [healthDraft, setHealthDraft] = useState<HealthValues | null>(null);
  const healthValues = healthDraft ?? healthFrom(health.data);
  const today = todayISO();
  const minor = isMinor(form.birthDate, today);

  const set = (patch: Partial<ClientFormValues>) => setForm((prev) => ({ ...prev, ...patch }));
  const text = (key: "name" | "email" | "birthDate" | "occupation" | "notes") => ({ value: form[key], onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => set({ [key]: event.target.value }) });

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const problem = clientProblem(form, today, { validPhone: isValidPhone, validCpf: isValidCpf });
    if (problem) {
      setTab(problem.tab);
      return void toast.error(problem.message);
    }
    if (strong && !otherPerson) {
      setTab("dados");
      return void toast.error("Já existe uma ficha com este telefone. Abra a ficha existente ou marque “É outra pessoa”.");
    }
    setPending(true);
    try {
      // `uid` (conta do portal) precisa ser preservado: o save sobrescreve o registro inteiro.
      const data = buildClient(form, { uid: client?.uid, createdAt: client?.createdAt ?? Date.now() });
      const id = await saveItem(`${base}/clients`, client?.id ?? null, data);
      if (intakeToken) await patchItem(`${base}/intakeLinks/${intakeToken}`, { status: "cadastrado", clientId: id });
      let healthFailed: string | null = null;
      if (healthDraft && session.can("saude")) {
        await saveClientHealth(session, { id, name: data.name }, healthDraft).catch((error) => {
          healthFailed = errorMessage(error);
        });
      }
      if (healthFailed) toast.warning(`${client ? "Cliente atualizado" : "Cliente cadastrado"}, mas os dados de saúde não foram salvos: ${healthFailed}`);
      else toast.success(client ? "Cliente atualizado." : "Cliente cadastrado.");
      onDone();
    } catch (error) {
      toast.error(errorMessage(error));
      setPending(false);
    }
  }

  async function remove() {
    if (!client) return;
    await removeItem(`${base}/clients/${client.id}`, client.name).then(
      () => toast.success("Cliente excluído."),
      (error) => toast.error(errorMessage(error)),
    );
    onDone();
  }

  return (
    <form onSubmit={submit} className="grid gap-4">
      {client?.uid && <PortalSummary uid={client.uid} name={client.name} />}
      <DuplicateWarning matches={matches} onUse={onOpenExisting} />
      {strong && (
        <label className="flex items-center gap-2 text-sm">
          <Checkbox checked={otherPerson} onCheckedChange={(value) => setOtherPerson(value === true)} />É outra pessoa (cadastrar mesmo assim, ex.: familiar que usa o mesmo telefone)
        </label>
      )}

      <Tabs value={tab} onValueChange={(value) => setTab(value as TabKey)}>
        <TabsList className="h-auto w-full flex-wrap justify-start">
          <TabsTrigger value="dados">Dados</TabsTrigger>
          <TabsTrigger value="endereco">Endereço</TabsTrigger>
          <TabsTrigger value="contatos">Contatos{minor ? " (responsável)" : ""}</TabsTrigger>
          {session.can("saude") && <TabsTrigger value="saude">Saúde</TabsTrigger>}
        </TabsList>

        <TabsContent value="dados" className="grid gap-4 pt-3">
          <Field label="Nome completo">{(id) => <Input id={id} required {...text("name")} />}</Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Telefone / WhatsApp">{(id) => <PhoneInput id={id} required value={form.phone} onChange={(event) => set({ phone: event.target.value })} />}</Field>
            <Field label="Data de nascimento">{(id) => <Input id={id} type="date" required max={today} {...text("birthDate")} />}</Field>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="E-mail">{(id) => <Input id={id} type="email" {...text("email")} />}</Field>
            <Field label="CPF (opcional)" hint="Só para a ficha e para nota fiscal. Não é obrigatório.">
              {(id) => <Input id={id} inputMode="numeric" placeholder="000.000.000-00" value={formatCpf(form.cpf)} onChange={(event) => set({ cpf: cpfDigits(event.target.value) })} />}
            </Field>
            <Field label="Sexo (opcional)">
              {(id) => (
                <Select value={form.gender} onValueChange={(gender) => set({ gender })}>
                  <SelectTrigger id={id} className="w-full">
                    <SelectValue placeholder="Escolha" />
                  </SelectTrigger>
                  <SelectContent>
                    {(Object.keys(GENDER_LABEL) as (keyof typeof GENDER_LABEL)[]).map((key) => (
                      <SelectItem key={key} value={key}>
                        {GENDER_LABEL[key]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            </Field>
            <Field label="Profissão (opcional)">{(id) => <Input id={id} {...text("occupation")} />}</Field>
            <Field label="Como conheceu a clínica?">
              {(id) => (
                <Select value={form.source} onValueChange={(value) => set({ source: value })}>
                  <SelectTrigger id={id} className="w-full">
                    <SelectValue placeholder="Escolha uma opção" />
                  </SelectTrigger>
                  <SelectContent>
                    {SOURCE_OPTIONS.map((option) => (
                      <SelectItem key={option} value={option}>
                        {option}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            </Field>
            <Field label="Como prefere ser contatado?">
              {(id) => (
                <Select value={form.contactPref} onValueChange={(contactPref) => set({ contactPref })}>
                  <SelectTrigger id={id} className="w-full">
                    <SelectValue placeholder="Escolha" />
                  </SelectTrigger>
                  <SelectContent>
                    {(Object.keys(CONTACT_PREF_LABEL) as (keyof typeof CONTACT_PREF_LABEL)[]).map((key) => (
                      <SelectItem key={key} value={key}>
                        {CONTACT_PREF_LABEL[key]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            </Field>
          </div>
          <label className="flex items-start gap-2 text-sm">
            <Checkbox className="mt-0.5" checked={form.marketingOk} onCheckedChange={(value) => set({ marketingOk: value === true })} />
            <span>Autoriza receber novidades, promoções e lembretes de retorno da clínica (opcional; pode mudar quando quiser).</span>
          </label>
          <Field label="Preferências e recados para a equipe" hint="Como gosta de ser atendido, restrições, combinados. Alergias e dados de saúde ficam na aba Saúde, só para quem tem acesso.">
            {(id) => <Textarea id={id} rows={3} {...text("notes")} />}
          </Field>
        </TabsContent>

        <TabsContent value="endereco" className="pt-3">
          <AddressFields value={form.address as AddressValues} onChange={(patch) => set({ address: { ...form.address, ...patch } })} />
        </TabsContent>

        <TabsContent value="contatos" className="grid gap-4 pt-3">
          {minor && (
            <Alert>
              <TriangleAlert />
              <AlertDescription>Cliente menor de 18 anos: informe o responsável legal. Ele também assina o termo de consentimento.</AlertDescription>
            </Alert>
          )}
          <div className="grid gap-4 rounded-lg border p-3 sm:grid-cols-2">
            <p className="text-sm font-medium sm:col-span-2">Responsável legal {minor ? "(obrigatório)" : "(se o cliente for menor de idade ou não puder decidir sozinho)"}</p>
            <Field label="Nome">{(id) => <Input id={id} value={form.guardian.name} onChange={(event) => set({ guardian: { ...form.guardian, name: event.target.value } })} />}</Field>
            <Field label="Celular">{(id) => <PhoneInput id={id} value={form.guardian.phone} onChange={(event) => set({ guardian: { ...form.guardian, phone: event.target.value } })} />}</Field>
            <Field label="CPF (opcional)">
              {(id) => <Input id={id} inputMode="numeric" placeholder="000.000.000-00" value={formatCpf(form.guardian.cpf)} onChange={(event) => set({ guardian: { ...form.guardian, cpf: cpfDigits(event.target.value) } })} />}
            </Field>
            <Field label="Parentesco">{(id) => <Input id={id} placeholder="Mãe, pai, tutor..." value={form.guardian.relation} onChange={(event) => set({ guardian: { ...form.guardian, relation: event.target.value } })} />}</Field>
          </div>
          <div className="grid gap-4 rounded-lg border p-3 sm:grid-cols-2">
            <p className="text-sm font-medium sm:col-span-2">Contato de emergência</p>
            <Field label="Nome">{(id) => <Input id={id} value={form.emergency.name} onChange={(event) => set({ emergency: { ...form.emergency, name: event.target.value } })} />}</Field>
            <Field label="Celular">{(id) => <PhoneInput id={id} value={form.emergency.phone} onChange={(event) => set({ emergency: { ...form.emergency, phone: event.target.value } })} />}</Field>
            <Field label="Parentesco">{(id) => <Input id={id} value={form.emergency.relation} onChange={(event) => set({ emergency: { ...form.emergency, relation: event.target.value } })} />}</Field>
          </div>
        </TabsContent>

        {session.can("saude") && (
          <TabsContent value="saude" className="pt-3">
            {client && health.loading ? <LoadingBlock /> : <ClientHealthFields value={healthValues} onChange={setHealthDraft} record={health.data} />}
          </TabsContent>
        )}
      </Tabs>

      {client && <ClientHistory clientId={client.id} />}
      {client && <ClientTerms client={client} />}
      <DialogFooter>
        {client && isAdmin && (
          <ConfirmDialog
            trigger={
              <Button type="button" variant="destructive" className="sm:mr-auto">
                <Trash2 /> Excluir
              </Button>
            }
            title={`Excluir ${client.name}?`}
            description="O cadastro será removido. Os agendamentos antigos continuam no histórico da agenda."
            confirmLabel="Excluir cliente"
            destructive
            onConfirm={remove}
          />
        )}
        <Button type="button" variant="outline" onClick={onDone}>
          Cancelar
        </Button>
        <SubmitButton pending={pending}>Salvar</SubmitButton>
      </DialogFooter>
    </form>
  );
}
