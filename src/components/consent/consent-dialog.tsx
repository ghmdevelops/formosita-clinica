"use client";

import { Camera, ShieldCheck, Trash2 } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { useSession } from "@/components/auth-provider";
import { ConsentTextView } from "@/components/consent/consent-text";
import { SignaturePad, type SignaturePadHandle } from "@/components/consent/signature-pad";
import { Field, Spinner } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useConsentTemplate } from "@/hooks/use-consents";
import { useProcedures } from "@/hooks/use-clinic";
import { signConsent } from "@/lib/actions";
import { consentText, cpfDigits, formatCpf, isValidCpf } from "@/lib/consent";
import { errorMessage } from "@/lib/firebase";
import { todayISO } from "@/lib/format";
import { toPhotoDataUrl } from "@/lib/image";
import { returnPlan } from "@/lib/returns";
import type { Appointment, Client, ConsentSigner, Procedure, WithId } from "@/lib/types";

/**
 * Colhe a assinatura do termo de consentimento antes do procedimento: o cliente (ou o responsavel legal) le o texto, marca que
 * concorda, assina no quadro e, se quiser, a equipe registra uma foto. Tudo fica gravado com data e hora, e o termo pode ser aberto
 * ou baixado em PDF depois. `procedure` ausente: a pessoa escolhe o procedimento na lista.
 */
export function ConsentDialog({
  client,
  procedure,
  appointment,
  onClose,
  onSigned,
}: {
  client: WithId<Client>;
  procedure?: WithId<Procedure> | null;
  appointment?: WithId<Appointment> | null;
  onClose: () => void;
  onSigned?: (consentId: string) => void;
}) {
  const session = useSession();
  const { procedures } = useProcedures();
  const { template } = useConsentTemplate();
  const pad = useRef<SignaturePadHandle>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const [procedureId, setProcedureId] = useState(procedure?.id ?? "");
  const [role, setRole] = useState<ConsentSigner>("cliente");
  const [signerName, setSignerName] = useState(client.name);
  const [document, setDocument] = useState("");
  const [imageConsent, setImageConsent] = useState(false);
  const [agree, setAgree] = useState(false);
  const [photo, setPhoto] = useState<string | null>(null);
  const [hasInk, setHasInk] = useState(false);
  const [pending, setPending] = useState(false);

  const chosen = procedure ?? procedures.find((item) => item.id === procedureId) ?? null;
  const date = appointment?.date ?? todayISO();
  const cpfProblem = document && !isValidCpf(document);
  const text = useMemo(
    () =>
      chosen
        ? consentText(template, {
            clinicName: session.clinic.name,
            clinicContact: `a recepção da ${session.clinic.name}`,
            clientName: client.name,
            clientBirthDate: client.birthDate,
            procedureName: chosen.name,
            professionalName: appointment?.professionalName ?? "",
            date,
            risks: chosen.risks,
            returnPlan: returnPlan(chosen, date),
            signerRole: role,
            signerName: signerName.trim() || "________________",
            signerDocument: cpfDigits(document).length === 11 ? cpfDigits(document) : undefined,
            imageConsent,
          })
        : "",
    [chosen, template, session.clinic.name, client.name, client.birthDate, appointment?.professionalName, date, role, signerName, document, imageConsent],
  );

  function pickRole(next: ConsentSigner) {
    setRole(next);
    setSignerName(next === "cliente" ? client.name : "");
  }

  async function takePhoto(file: File | undefined) {
    if (!file) return;
    try {
      setPhoto(await toPhotoDataUrl(file));
    } catch (error) {
      toast.error(errorMessage(error));
    }
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!chosen) return void toast.error("Escolha o procedimento do termo.");
    if (signerName.trim().length < 2) return void toast.error("Informe o nome de quem vai assinar.");
    if (cpfProblem) return void toast.error("O CPF informado não é válido. Confira ou deixe em branco.");
    if (!agree) return void toast.error("Marque que leu e concorda com o termo.");
    const signature = pad.current?.toDataUrl();
    if (!signature) return void toast.error("Assine no quadro antes de salvar.");
    setPending(true);
    try {
      const id = await signConsent(session, {
        client: { id: client.id, name: client.name },
        procedure: { id: chosen.id, name: chosen.name },
        procedureName: chosen.name,
        appointmentId: appointment?.id,
        text,
        signerRole: role,
        signerName,
        signerDocument: document,
        imageConsent,
        files: { signature, ...(photo ? { photo } : {}) },
      });
      toast.success("Termo assinado e salvo, com data e hora.");
      onSigned?.(id);
      onClose();
    } catch (error) {
      toast.error(errorMessage(error));
      setPending(false);
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && !pending && onClose()}>
      <DialogContent className="max-h-[94dvh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Termo de consentimento</DialogTitle>
          <DialogDescription>
            {client.name}
            {chosen ? ` · ${chosen.name}` : ""}. Leia com o cliente, confira os dados e colha a assinatura antes do procedimento.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="grid gap-4">
          {!procedure && (
            <Field label="Procedimento">
              {(id) => (
                <Select value={procedureId} onValueChange={setProcedureId}>
                  <SelectTrigger id={id} className="w-full">
                    <SelectValue placeholder="Escolha o procedimento" />
                  </SelectTrigger>
                  <SelectContent>
                    {procedures
                      .filter((item) => item.active)
                      .map((item) => (
                        <SelectItem key={item.id} value={item.id}>
                          {item.name}
                        </SelectItem>
                      ))}
                  </SelectContent>
                </Select>
              )}
            </Field>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Quem assina">
              {(id) => (
                <Select value={role} onValueChange={(value) => pickRole(value as ConsentSigner)}>
                  <SelectTrigger id={id} className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="cliente">O próprio cliente (maior de 18 anos)</SelectItem>
                    <SelectItem value="responsavel">Responsável legal (menor de idade ou incapaz)</SelectItem>
                  </SelectContent>
                </Select>
              )}
            </Field>
            <Field label={role === "responsavel" ? "Nome do responsável" : "Nome de quem assina"}>
              {(id) => <Input id={id} required maxLength={120} value={signerName} onChange={(event) => setSignerName(event.target.value)} />}
            </Field>
            <Field label="CPF (opcional)" hint={cpfProblem ? "CPF inválido: confira os números." : "Reforça a identificação de quem assinou."}>
              {(id) => <Input id={id} inputMode="numeric" placeholder="000.000.000-00" aria-invalid={!!cpfProblem} value={formatCpf(document)} onChange={(event) => setDocument(cpfDigits(event.target.value))} />}
            </Field>
          </div>

          {chosen ? (
            <div className="max-h-[38dvh] overflow-y-auto rounded-lg border bg-muted/30 p-3" tabIndex={0} aria-label="Texto do termo de consentimento">
              <ConsentTextView text={text} />
            </div>
          ) : (
            <p className="rounded-lg border border-dashed p-4 text-center text-sm text-muted-foreground">Escolha o procedimento para ver o texto do termo.</p>
          )}

          <label className="flex items-start gap-2 text-sm">
            <Checkbox className="mt-0.5" checked={imageConsent} onCheckedChange={(value) => setImageConsent(value === true)} />
            <span>Autorizo o uso da minha imagem (fotos de antes e depois) para divulgação. Opcional: não afeta o atendimento.</span>
          </label>

          <div className="grid gap-2 rounded-lg border bg-muted/30 p-3">
            <p className="text-sm font-medium">Foto junto ao termo (opcional)</p>
            <p className="text-xs text-muted-foreground">Ex.: foto do cliente no momento da assinatura ou da região do procedimento antes de começar.</p>
            <input ref={fileInput} type="file" accept="image/*" capture="user" className="sr-only" tabIndex={-1} onChange={(event) => void takePhoto(event.target.files?.[0]).then(() => { event.target.value = ""; })} />
            {photo ? (
              <div className="flex flex-wrap items-center gap-3">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={photo} alt="Foto registrada junto ao termo" className="h-28 w-auto rounded-md border object-cover" />
                <Button type="button" variant="outline" size="sm" onClick={() => setPhoto(null)}>
                  <Trash2 /> Remover foto
                </Button>
              </div>
            ) : (
              <Button type="button" variant="outline" size="sm" className="justify-self-start" onClick={() => fileInput.current?.click()}>
                <Camera /> Tirar ou escolher foto
              </Button>
            )}
          </div>

          <label className="flex items-start gap-2 text-sm font-medium">
            <Checkbox className="mt-0.5" checked={agree} onCheckedChange={(value) => setAgree(value === true)} />
            <span>Li (ou foi lido para mim), entendi o termo e concordo de forma livre e voluntária.</span>
          </label>

          <div className="grid gap-1.5">
            <p className="text-sm font-medium">Assinatura</p>
            <SignaturePad ref={pad} onChange={setHasInk} />
          </div>

          <p className="flex items-start gap-2 text-xs text-muted-foreground">
            <ShieldCheck className="mt-0.5 size-4 shrink-0" />
            Ao salvar, o termo é gravado com a data e a hora do servidor, quem colheu a assinatura e uma impressão digital (SHA-256) que prova que nada foi alterado depois. Ele não pode ser editado.
          </p>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose} disabled={pending}>
              Cancelar
            </Button>
            <Button type="submit" disabled={pending || !chosen || !agree || !hasInk}>
              {pending && <Spinner />} Assinar e salvar
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
