/**
 * Ficha do cliente: o que o formulario edita, a montagem do cadastro a gravar (so o que foi preenchido), as validacoes e os dados
 * de saude (anamnese). Funcoes puras.
 */
import type { Address, Client, ClientHealth } from "./types";

export const GENDER_LABEL = { feminino: "Feminino", masculino: "Masculino", outro: "Outro", nao_informado: "Prefiro não informar" } as const;
export const CONTACT_PREF_LABEL = { whatsapp: "WhatsApp", sms: "SMS", ligacao: "Ligação", email: "E-mail" } as const;
export const PREGNANCY_LABEL = { nao: "Não", gestante: "Gestante", lactante: "Lactante (amamentando)" } as const;

/** Idade completa em anos (null se a data nao existe ou e do futuro). `today` = "yyyy-MM-dd". */
export function ageOn(birthDate: string | undefined, today: string): number | null {
  if (!birthDate || !/^\d{4}-\d{2}-\d{2}$/.test(birthDate) || birthDate > today) return null;
  const [by, bm, bd] = birthDate.split("-").map(Number);
  const [ty, tm, td] = today.split("-").map(Number);
  return ty - by - (tm < bm || (tm === bm && td < bd) ? 1 : 0);
}

export const isMinor = (birthDate: string | undefined, today: string): boolean => (ageOn(birthDate, today) ?? 99) < 18;

export interface ClientFormValues {
  name: string;
  phone: string;
  email: string;
  birthDate: string;
  source: string;
  notes: string;
  cpf: string;
  gender: string;
  occupation: string;
  contactPref: string;
  marketingOk: boolean;
  address: Record<keyof Address, string>;
  emergency: { name: string; phone: string; relation: string };
  guardian: { name: string; phone: string; cpf: string; relation: string };
}

const text = (value: string | undefined) => (value ?? "").trim();
const digits = (value: string | undefined) => (value ?? "").replace(/\D/g, "");
/** Mantem so as chaves preenchidas (o banco guarda so o que existe). */
const filled = <T extends Record<string, string>>(data: T): Partial<T> => Object.fromEntries(Object.entries(data).filter(([, value]) => value.trim() !== "").map(([key, value]) => [key, value.trim()])) as Partial<T>;

export function emptyClientForm(): ClientFormValues {
  return {
    name: "",
    phone: "",
    email: "",
    birthDate: "",
    source: "",
    notes: "",
    cpf: "",
    gender: "",
    occupation: "",
    contactPref: "",
    marketingOk: false,
    address: { cep: "", street: "", number: "", complement: "", neighborhood: "", city: "", state: "" },
    emergency: { name: "", phone: "", relation: "" },
    guardian: { name: "", phone: "", cpf: "", relation: "" },
  };
}

/** Valores do formulario a partir do cadastro (ou de uma ficha recebida por SMS, que traz so alguns campos). */
export function clientFormFrom(source: Partial<Client> | null | undefined, formatPhone: (phone: string) => string = (phone) => phone): ClientFormValues {
  const base = emptyClientForm();
  if (!source) return base;
  return {
    ...base,
    name: source.name ?? "",
    phone: formatPhone(source.phone ?? ""),
    email: source.email ?? "",
    birthDate: source.birthDate ?? "",
    source: source.source ?? "",
    notes: source.notes ?? "",
    cpf: source.cpf ?? "",
    gender: source.gender ?? "",
    occupation: source.occupation ?? "",
    contactPref: source.contactPref ?? "",
    marketingOk: source.marketingOk === true,
    address: { ...base.address, ...Object.fromEntries(Object.entries(source.address ?? {}).map(([key, value]) => [key, value ?? ""])) },
    emergency: { ...base.emergency, ...Object.fromEntries(Object.entries(source.emergency ?? {}).map(([key, value]) => [key, value ?? ""])) },
    guardian: { ...base.guardian, ...Object.fromEntries(Object.entries(source.guardian ?? {}).map(([key, value]) => [key, value ?? ""])) },
  };
}

/** Cadastro a gravar. O salvar sobrescreve o registro inteiro: `keep` traz o que o formulario nao edita (conta do portal, data do cadastro). */
export function buildClient(values: ClientFormValues, keep: { uid?: string; createdAt: number }): Client {
  const address = filled({ ...values.address, state: values.address.state.toUpperCase() });
  const emergency = filled(values.emergency);
  const guardian = filled({ ...values.guardian, cpf: digits(values.guardian.cpf) });
  return {
    name: values.name.trim(),
    phone: values.phone.trim(),
    ...(text(values.email) ? { email: text(values.email) } : {}),
    ...(values.birthDate ? { birthDate: values.birthDate } : {}),
    ...(text(values.source) ? { source: text(values.source) } : {}),
    ...(text(values.notes) ? { notes: text(values.notes) } : {}),
    ...(digits(values.cpf) ? { cpf: digits(values.cpf) } : {}),
    ...(values.gender ? { gender: values.gender as Client["gender"] } : {}),
    ...(text(values.occupation) ? { occupation: text(values.occupation) } : {}),
    ...(values.contactPref ? { contactPref: values.contactPref as Client["contactPref"] } : {}),
    ...(values.marketingOk ? { marketingOk: true } : {}),
    ...(Object.keys(address).length ? { address } : {}),
    ...(Object.keys(emergency).length ? { emergency } : {}),
    ...(Object.keys(guardian).length ? { guardian } : {}),
    ...(keep.uid ? { uid: keep.uid } : {}),
    createdAt: keep.createdAt,
  };
}

/**
 * O que impede de salvar, e em qual aba do formulario (ou null). `validPhone` e `validCpf` entram por parametro para este modulo
 * nao depender de outros.
 */
export function clientProblem(values: ClientFormValues, today: string, check: { validPhone: (phone: string) => boolean; validCpf: (cpf: string) => boolean }): { tab: "dados" | "contatos"; message: string } | null {
  if (values.name.trim().length < 2) return { tab: "dados", message: "Informe o nome completo." };
  if (!check.validPhone(values.phone)) return { tab: "dados", message: "Informe um celular válido, com DDD." };
  if (!values.birthDate) return { tab: "dados", message: "Informe a data de nascimento." };
  if (values.birthDate > today) return { tab: "dados", message: "A data de nascimento não pode ser no futuro." };
  if (digits(values.cpf) && !check.validCpf(values.cpf)) return { tab: "dados", message: "O CPF informado não é válido. Confira os números ou deixe em branco." };
  if (isMinor(values.birthDate, today)) {
    if (values.guardian.name.trim().length < 2) return { tab: "contatos", message: "Cliente menor de 18 anos: informe o nome do responsável legal." };
    if (!check.validPhone(values.guardian.phone)) return { tab: "contatos", message: "Cliente menor de 18 anos: informe o celular do responsável legal." };
  }
  if (digits(values.guardian.cpf) && !check.validCpf(values.guardian.cpf)) return { tab: "contatos", message: "O CPF do responsável não é válido." };
  if (values.emergency.phone.trim() && !check.validPhone(values.emergency.phone)) return { tab: "contatos", message: "O celular do contato de emergência não é válido." };
  return null;
}

/* ------------------------------------------- Dados de saude ------------------------------------------- */

export interface HealthValues {
  allergies: string;
  medications: string;
  conditions: string;
  pregnancy: "" | "nao" | "gestante" | "lactante";
  skinType: string;
  previousProcedures: string;
  habits: string;
  notes: string;
}

export const emptyHealth = (): HealthValues => ({ allergies: "", medications: "", conditions: "", pregnancy: "", skinType: "", previousProcedures: "", habits: "", notes: "" });

export function healthFrom(record: Partial<ClientHealth> | null | undefined): HealthValues {
  return { ...emptyHealth(), ...Object.fromEntries(Object.entries(record ?? {}).filter(([key, value]) => key in emptyHealth() && typeof value === "string")) } as HealthValues;
}

/** Campos de saude preenchidos, prontos para gravar (sem os de quem e quando, que a gravacao acrescenta). */
export function healthToRecord(values: HealthValues): Record<string, string> {
  return filled({ ...values });
}

/** Aviso curto para a equipe ver na hora do atendimento (alergias, gestacao, condicoes). Vazio = nada a avisar. */
export function healthAlert(values: Partial<HealthValues> | null | undefined): string[] {
  if (!values) return [];
  const lines: string[] = [];
  if (values.allergies?.trim()) lines.push(`Alergias: ${values.allergies.trim()}`);
  if (values.pregnancy === "gestante" || values.pregnancy === "lactante") lines.push(values.pregnancy === "gestante" ? "Gestante" : "Lactante (amamentando)");
  if (values.conditions?.trim()) lines.push(`Condições: ${values.conditions.trim()}`);
  if (values.medications?.trim()) lines.push(`Medicamentos: ${values.medications.trim()}`);
  return lines;
}
