"use client";

import { Camera, MapPin, Pencil } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import { AvatarEditor } from "@/components/avatar-editor";
import { Hint } from "@/components/hint";
import { usePortal } from "@/components/portal-shell";
import { ConfirmDialog, Field, PhoneInput, SubmitButton } from "@/components/shared";
import { AvatarFace } from "@/components/user-avatar";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useValue } from "@/hooks/use-realtime";
import { exportMyData, requestPrivacy, saveAccountProfile, setAccountAvatar, setAccountPhoto } from "@/lib/actions";
import { formatCep, lookupCep, STATES } from "@/lib/address";
import { errorMessage } from "@/lib/firebase";
import { downloadJson, todayISO } from "@/lib/format";
import { isValidPhone } from "@/lib/sms";
import type { Account } from "@/lib/types";

const CONTACT_LABEL = { whatsapp: "WhatsApp", sms: "SMS", email: "E-mail" } as const;

function ProfileForm({ account }: { account: Account | null }) {
  const { base, uid, name, email, phone } = usePortal();
  const [form, setForm] = useState({
    name,
    phone: phone ?? "",
    birthDate: account?.birthDate ?? "",
    contactPref: account?.contactPref ?? "",
    cep: account?.address?.cep ?? "",
    street: account?.address?.street ?? "",
    number: account?.address?.number ?? "",
    complement: account?.address?.complement ?? "",
    neighborhood: account?.address?.neighborhood ?? "",
    city: account?.address?.city ?? "",
    state: account?.address?.state ?? "",
  });
  const [pending, setPending] = useState(false);
  const [searching, setSearching] = useState(false);
  const set = (patch: Partial<typeof form>) => setForm((prev) => ({ ...prev, ...patch }));
  const text = (key: keyof typeof form) => ({ value: form[key], onChange: (event: React.ChangeEvent<HTMLInputElement>) => set({ [key]: event.target.value }) });

  async function changeCep(value: string) {
    const cep = formatCep(value);
    set({ cep });
    if (cep.length !== 9) return;
    setSearching(true);
    try {
      set(await lookupCep(cep.replace("-", "")));
      document.getElementById("portal-numero")?.focus();
    } catch {
      toast.info("Não achei esse CEP. Preencha o endereço à mão.");
    }
    setSearching(false);
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (form.name.trim().length < 2) return void toast.error("Informe o seu nome.");
    if (form.phone.trim() && !isValidPhone(form.phone)) return void toast.error("Informe um celular válido, com DDD.");
    if (form.birthDate && form.birthDate > todayISO()) return void toast.error("A data de nascimento não pode ser no futuro.");
    setPending(true);
    try {
      await saveAccountProfile(
        { base, uid },
        {
          name: form.name,
          phone: form.phone,
          birthDate: form.birthDate,
          contactPref: form.contactPref,
          address: { cep: form.cep, street: form.street, number: form.number, complement: form.complement, neighborhood: form.neighborhood, city: form.city, state: form.state },
        },
      );
      toast.success("Dados atualizados.");
    } catch (error) {
      toast.error(errorMessage(error));
    }
    setPending(false);
  }

  return (
    <form onSubmit={submit} className="grid gap-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Nome">{(id) => <Input id={id} required minLength={2} {...text("name")} />}</Field>
        <Field label="Celular (WhatsApp)">{(id) => <PhoneInput id={id} {...text("phone")} />}</Field>
        <Field label="Data de nascimento" hint="A clínica pode te dar os parabéns.">
          {(id) => <Input id={id} type="date" max={todayISO()} {...text("birthDate")} />}
        </Field>
        <Field label="Como prefere ser contatado?">
          {(id) => (
            <Select value={form.contactPref} onValueChange={(value) => set({ contactPref: value })}>
              <SelectTrigger id={id} className="w-full">
                <SelectValue placeholder="Escolha" />
              </SelectTrigger>
              <SelectContent>
                {(Object.keys(CONTACT_LABEL) as (keyof typeof CONTACT_LABEL)[]).map((key) => (
                  <SelectItem key={key} value={key}>
                    {CONTACT_LABEL[key]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </Field>
        <Field label="E-mail de acesso">{(id) => <Input id={id} value={email} disabled readOnly />}</Field>
      </div>

      <div className="grid gap-4 sm:grid-cols-6">
        <p className="flex items-center gap-2 text-sm font-medium sm:col-span-6">
          <MapPin className="size-4" /> Endereço
          <Hint>Digite o CEP e o resto vem sozinho (serviço público ViaCEP). É opcional e só a clínica vê.</Hint>
        </p>
        <div className="sm:col-span-2">
          <Field label="CEP" hint={searching ? "Buscando endereço..." : undefined}>
            {(id) => <Input id={id} inputMode="numeric" autoComplete="postal-code" placeholder="00000-000" value={form.cep} onChange={(event) => void changeCep(event.target.value)} />}
          </Field>
        </div>
        <div className="sm:col-span-4">
          <Field label="Rua">{(id) => <Input id={id} autoComplete="address-line1" {...text("street")} />}</Field>
        </div>
        <div className="sm:col-span-2">
          <Field label="Número">{() => <Input id="portal-numero" inputMode="numeric" {...text("number")} />}</Field>
        </div>
        <div className="sm:col-span-4">
          <Field label="Complemento">{(id) => <Input id={id} placeholder="Apto, bloco..." {...text("complement")} />}</Field>
        </div>
        <div className="sm:col-span-2">
          <Field label="Bairro">{(id) => <Input id={id} {...text("neighborhood")} />}</Field>
        </div>
        <div className="sm:col-span-3">
          <Field label="Cidade">{(id) => <Input id={id} autoComplete="address-level2" {...text("city")} />}</Field>
        </div>
        <div className="sm:col-span-1">
          <Field label="UF">
            {(id) => (
              <Select value={form.state} onValueChange={(state) => set({ state })}>
                <SelectTrigger id={id} className="w-full">
                  <SelectValue placeholder="UF" />
                </SelectTrigger>
                <SelectContent>
                  {STATES.map((uf) => (
                    <SelectItem key={uf} value={uf}>
                      {uf}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          </Field>
        </div>
      </div>

      <SubmitButton pending={pending} className="justify-self-start">
        Salvar meus dados
      </SubmitButton>
    </form>
  );
}

/** Aba "Meu perfil" do cliente: foto ou avatar, dados de contato, endereco e a privacidade (LGPD). */
export function PortalProfile() {
  const portal = usePortal();
  const { base, uid, name, email } = portal;
  const account = useValue<Account>(`${base}/accounts/${uid}`).data;
  const photo = useValue<string>(`${base}/accountPhotos/${uid}`).data;
  const [editing, setEditing] = useState(false);

  return (
    <Card>
      <CardHeader>
        <CardTitle>Meu perfil</CardTitle>
        <CardDescription>Sua foto, seus dados e como a clínica fala com você. Você só vê os seus agendamentos e a conversa com a clínica.</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-6">
        <div className="flex flex-wrap items-center gap-4">
          <button type="button" onClick={() => setEditing(true)} aria-label="Alterar foto de perfil" className="group relative rounded-full focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none">
            <AvatarFace name={name} avatar={account?.avatar} photo={photo} className="size-20 text-xl" />
            <span className="absolute inset-0 flex items-center justify-center rounded-full bg-black/50 text-white opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100 pointer-coarse:bg-black/30 pointer-coarse:opacity-100">
              <Camera className="size-5" />
            </span>
          </button>
          <div className="min-w-0 flex-1">
            <p className="truncate font-heading text-lg font-semibold">{name}</p>
            <p className="truncate text-sm text-muted-foreground">{email}</p>
          </div>
          <Button variant="outline" onClick={() => setEditing(true)}>
            <Pencil /> Alterar foto
          </Button>
        </div>

        <ProfileForm key={account?.profileUpdatedAt ?? 0} account={account} />

        <div className="grid max-w-md gap-3 border-t pt-6">
          <p className="text-sm font-medium">Privacidade (LGPD)</p>
          <p className="text-sm text-muted-foreground">
            Você pode baixar uma cópia dos seus dados ou pedir a exclusão deles. Veja como cuidamos dos seus dados na{" "}
            <Link href="/privacidade" target="_blank" className="text-primary underline underline-offset-4">
              Política de Privacidade
            </Link>
            .
          </p>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              onClick={() =>
                exportMyData({ base, uid }).then(
                  (data) => downloadJson("meus-dados-formosita.json", data),
                  (error) => toast.error(errorMessage(error)),
                )
              }
            >
              Baixar meus dados
            </Button>
            <ConfirmDialog
              trigger={
                <Button variant="outline" className="h-auto min-h-8 max-w-full py-1.5 text-center whitespace-normal">
                  Solicitar exclusão dos meus dados
                </Button>
              }
              title="Solicitar a exclusão dos seus dados?"
              description="A clínica recebe o pedido e responde no prazo da lei. Dados que a lei manda guardar (como registros financeiros) podem ser mantidos."
              confirmLabel="Enviar pedido"
              destructive
              onConfirm={() =>
                requestPrivacy({ base, uid, name, email }, "exclusao").then(
                  () => toast.success("Pedido enviado. A clínica entrará em contato."),
                  (error) => toast.error(errorMessage(error)),
                )
              }
            />
          </div>
        </div>
      </CardContent>

      <AvatarEditor
        open={editing}
        onOpenChange={setEditing}
        name={name}
        avatar={account?.avatar}
        photo={photo}
        onPhoto={(dataUrl) => setAccountPhoto({ base, uid }, dataUrl)}
        onAvatar={(id) => setAccountAvatar({ base, uid }, id)}
      />
    </Card>
  );
}
