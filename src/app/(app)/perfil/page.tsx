"use client";

import { sendPasswordResetEmail } from "firebase/auth";
import { Camera, KeyRound, Mail, MapPin, Pencil, ShieldAlert } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import { useAuth, useSession } from "@/components/auth-provider";
import { MyDevices } from "@/components/access/my-devices";
import { TwoFactorCard } from "@/components/mfa/two-factor-card";
import { AvatarEditor } from "@/components/avatar-editor";
import { CookiePreferencesButton } from "@/components/cookie-consent";
import { Hint } from "@/components/hint";
import { ProfileActivity } from "@/components/profile/activity";
import { Field, PageHeader, PhoneInput, SubmitButton } from "@/components/shared";
import { UserAvatar } from "@/components/user-avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { useValue } from "@/hooks/use-realtime";
import { saveMyProfile, setMemberAvatar, setMemberPhoto } from "@/lib/actions";
import { formatCep, lookupCep, STATES } from "@/lib/address";
import { errorMessage, firebase } from "@/lib/firebase";
import { formatDate, formatPhone, todayISO } from "@/lib/format";
import { isValidPhone } from "@/lib/sms";
import { ROLE_LABEL, memberTitle, type Member } from "@/lib/types";

function ProfileForm({ member }: { member: Member }) {
  const session = useSession();
  const [form, setForm] = useState({
    phone: formatPhone(member.phone ?? ""),
    birthDate: member.birthDate ?? "",
    cep: member.address?.cep ?? "",
    street: member.address?.street ?? "",
    number: member.address?.number ?? "",
    complement: member.address?.complement ?? "",
    neighborhood: member.address?.neighborhood ?? "",
    city: member.address?.city ?? "",
    state: member.address?.state ?? "",
    emName: member.emergency?.name ?? "",
    emPhone: formatPhone(member.emergency?.phone ?? ""),
    emRelation: member.emergency?.relation ?? "",
    pixKey: member.pixKey ?? "",
    registry: member.registry ?? "",
    bio: member.bio ?? "",
  });
  const [pending, setPending] = useState(false);
  const [searchingCep, setSearchingCep] = useState(false);
  const set = (patch: Partial<typeof form>) => setForm((prev) => ({ ...prev, ...patch }));
  const text = (key: keyof typeof form) => ({ value: form[key], onChange: (event: React.ChangeEvent<HTMLInputElement>) => set({ [key]: event.target.value }) });

  async function changeCep(value: string) {
    const cep = formatCep(value);
    set({ cep });
    if (cep.length !== 9) return;
    setSearchingCep(true);
    try {
      set(await lookupCep(cep.replace("-", "")));
      document.getElementById("perfil-numero")?.focus();
    } catch {
      toast.info("Não achei esse CEP. Preencha o endereço à mão.");
    }
    setSearchingCep(false);
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (form.phone.trim() && !isValidPhone(form.phone)) return void toast.error("Celular inválido. Use o DDD, ex.: (11) 90000-0000.");
    if (form.emPhone.trim() && !isValidPhone(form.emPhone)) return void toast.error("Celular do contato de emergência inválido.");
    if (form.birthDate && form.birthDate > todayISO()) return void toast.error("A data de nascimento não pode ser no futuro.");
    setPending(true);
    try {
      await saveMyProfile(session, {
        phone: form.phone,
        birthDate: form.birthDate,
        address: { cep: form.cep, street: form.street, number: form.number, complement: form.complement, neighborhood: form.neighborhood, city: form.city, state: form.state },
        emergency: { name: form.emName, phone: form.emPhone, relation: form.emRelation },
        pixKey: form.pixKey,
        registry: form.registry,
        bio: form.bio,
      });
      toast.success("Perfil atualizado.");
    } catch (error) {
      toast.error(errorMessage(error));
    }
    setPending(false);
  }

  return (
    <form onSubmit={submit} className="grid gap-4">
      <Card>
        <CardHeader>
          <CardTitle>Contato</CardTitle>
          <CardDescription>
            O celular é usado para receber a agenda do dia e os avisos por SMS.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <Field label="Celular">{(id) => <PhoneInput id={id} {...text("phone")} />}</Field>
          <Field label="Data de nascimento">{(id) => <Input id={id} type="date" max={todayISO()} {...text("birthDate")} />}</Field>
          <Field label="E-mail de acesso" hint="Para trocar o e-mail, peça à administração.">
            {(id) => <Input id={id} value={member.email} readOnly disabled />}
          </Field>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <MapPin className="size-4" /> Endereço
          </CardTitle>
          <CardDescription>
            Digite o CEP e o resto vem sozinho.
            <Hint>Usamos o serviço público ViaCEP para achar rua, bairro, cidade e UF. Se o CEP não for encontrado, preencha à mão.</Hint>
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-6">
          <div className="sm:col-span-2">
            <Field label="CEP" hint={searchingCep ? "Buscando endereço..." : undefined}>
              {(id) => <Input id={id} inputMode="numeric" autoComplete="postal-code" placeholder="00000-000" value={form.cep} onChange={(event) => void changeCep(event.target.value)} />}
            </Field>
          </div>
          <div className="sm:col-span-4">
            <Field label="Rua">{(id) => <Input id={id} autoComplete="address-line1" {...text("street")} />}</Field>
          </div>
          <div className="sm:col-span-2">
            <Field label="Número">{() => <Input id="perfil-numero" inputMode="numeric" {...text("number")} />}</Field>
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
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <ShieldAlert className="size-4" /> Contato de emergência
          </CardTitle>
          <CardDescription>Quem avisar se acontecer algo no trabalho. Só você e a administração veem.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-3">
          <Field label="Nome">{(id) => <Input id={id} autoComplete="off" {...text("emName")} />}</Field>
          <Field label="Celular">{(id) => <PhoneInput id={id} autoComplete="off" value={form.emPhone} onChange={(event) => set({ emPhone: event.target.value })} />}</Field>
          <Field label="Parentesco">{(id) => <Input id={id} placeholder="Mãe, esposo(a)..." {...text("emRelation")} />}</Field>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Profissional</CardTitle>
          <CardDescription>
            Dados para o seu trabalho.
            <Hint>A chave Pix é onde você recebe a comissão. O registro no conselho (ex.: CRBM, COREN, CRF, CRO) fica no seu cadastro para a clínica apresentar quando precisar.</Hint>
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <Field label="Chave Pix (para a comissão)">{(id) => <Input id={id} autoComplete="off" {...text("pixKey")} />}</Field>
          <Field label="Registro profissional">{(id) => <Input id={id} placeholder="Ex.: CRBM 12345" {...text("registry")} />}</Field>
          <div className="sm:col-span-2">
            <Field label="Sobre mim" hint={`${form.bio.length}/400 · especialidades, formação, cursos...`}>
              {(id) => <Textarea id={id} rows={3} maxLength={400} value={form.bio} onChange={(event) => set({ bio: event.target.value })} />}
            </Field>
          </div>
        </CardContent>
      </Card>

      <div className="sticky bottom-20 z-10 flex justify-end lg:bottom-4">
        <SubmitButton pending={pending} className="shadow-lg">
          Salvar meu perfil
        </SubmitButton>
      </div>
    </form>
  );
}

export default function ProfilePage() {
  const session = useSession();
  const { member, user } = useAuth();
  const [editingAvatar, setEditingAvatar] = useState(false);
  const [resetting, setResetting] = useState(false);
  const photo = useValue<string>(`${session.base}/memberPhotos/${session.uid}`).data;
  if (!member) return null;
  const hasPassword = !!user?.providerData.some((provider) => provider.providerId === "password");

  async function resetPassword() {
    if (!member) return;
    setResetting(true);
    try {
      await sendPasswordResetEmail(firebase().auth, member.email);
      toast.success(`Enviamos um e-mail para ${member.email} com o link para criar uma nova senha.`);
    } catch (error) {
      toast.error(errorMessage(error));
    }
    setResetting(false);
  }

  return (
    <>
      <PageHeader title="Meu perfil" description="Seus dados, sua foto e o que você fez na clínica." />

      <Card>
        <CardContent className="flex flex-wrap items-center gap-4">
          <button type="button" onClick={() => setEditingAvatar(true)} className="group relative rounded-full focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none" aria-label="Alterar foto de perfil">
            <UserAvatar uid={session.uid} name={member.name} avatar={member.avatar} className="size-20 text-xl" />
            <span className="absolute inset-0 flex items-center justify-center rounded-full bg-black/50 text-white opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100 pointer-coarse:opacity-100 pointer-coarse:bg-black/30">
              <Camera className="size-5" />
            </span>
          </button>
          <div className="min-w-0 grow basis-48">
            <p className="font-heading text-xl font-semibold break-words sm:truncate">{member.name}</p>
            <p className="flex flex-wrap items-center gap-1.5 text-sm text-muted-foreground">
              {memberTitle(member)} <Badge variant="secondary">{ROLE_LABEL[member.role]}</Badge>
              <span className="flex max-w-full min-w-0 items-center gap-1 wrap-anywhere">
                <Mail className="size-3.5 shrink-0" /> {member.email}
              </span>
            </p>
            <p className="text-xs text-muted-foreground">
              Na clínica desde {formatDate(new Date(member.joinedAt).toISOString().slice(0, 10))}
              {member.profileUpdatedAt ? ` · perfil atualizado em ${formatDate(new Date(member.profileUpdatedAt).toISOString().slice(0, 10))}` : ""}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => setEditingAvatar(true)}>
              <Pencil /> Alterar foto
            </Button>
            {hasPassword && (
              <Button variant="outline" onClick={resetPassword} disabled={resetting}>
                <KeyRound /> Trocar senha
              </Button>
            )}
          </div>
        </CardContent>
      </Card>

      <Tabs defaultValue="dados">
        <TabsList className="max-sm:h-auto! max-sm:flex-wrap max-sm:justify-start">
          <TabsTrigger value="dados">Meus dados</TabsTrigger>
          <TabsTrigger value="atividade">Minha atividade</TabsTrigger>
          <TabsTrigger value="aparelhos">Meus aparelhos</TabsTrigger>
          <TabsTrigger value="seguranca">Segurança</TabsTrigger>
        </TabsList>
        <TabsContent value="dados">
          <ProfileForm key={member.profileUpdatedAt ?? 0} member={member} />
        </TabsContent>
        <TabsContent value="atividade">
          <ProfileActivity />
        </TabsContent>
        <TabsContent value="aparelhos">
          <MyDevices />
        </TabsContent>
        <TabsContent value="seguranca">
          <TwoFactorCard />
        </TabsContent>
      </Tabs>

      <p className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
        <Link href="/privacidade" className="underline-offset-4 hover:underline">
          Política de Privacidade (LGPD)
        </Link>
        <CookiePreferencesButton />
      </p>

      <AvatarEditor
        open={editingAvatar}
        onOpenChange={setEditingAvatar}
        name={member.name}
        avatar={member.avatar}
        photo={photo}
        onPhoto={(dataUrl) => setMemberPhoto(session, session.uid, dataUrl)}
        onAvatar={(id) => setMemberAvatar(session, session.uid, id)}
      />
    </>
  );
}
