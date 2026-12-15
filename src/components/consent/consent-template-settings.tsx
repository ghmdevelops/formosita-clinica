"use client";

import { Eye, RotateCcw, Scale } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { useSession } from "@/components/auth-provider";
import { ConsentTextView } from "@/components/consent/consent-text";
import { ConfirmDialog, Spinner } from "@/components/shared";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import { useConsentTemplate } from "@/hooks/use-consents";
import { saveConsentTemplate } from "@/lib/actions";
import { CONSENT_VARIABLES, DEFAULT_CONSENT_TEMPLATE, consentText } from "@/lib/consent";
import { errorMessage } from "@/lib/firebase";
import { todayISO } from "@/lib/format";

const MAX = 12_000;

/** Texto do termo de consentimento da clinica (Configuracoes). So o administrador altera; o gerente le. */
export function ConsentTemplateSettings() {
  const session = useSession();
  const { template, custom } = useConsentTemplate();
  const editable = session.canRelease;
  const [text, setText] = useState(template);
  const [preview, setPreview] = useState(false);
  const [pending, setPending] = useState(false);
  const changed = text.trim() !== template.trim();
  const tooShort = text.trim().length < 200;
  const missing = ["assinante", "procedimento"].filter((name) => !new RegExp(`\\{\\{\\s*${name}\\s*\\}\\}`).test(text));

  async function save(next: string | null) {
    setPending(true);
    try {
      await saveConsentTemplate(session, next);
      if (next === null) setText(DEFAULT_CONSENT_TEMPLATE);
      toast.success(next === null ? "Voltou ao modelo padrão do sistema." : "Modelo do termo salvo. Vale para os próximos termos assinados.");
    } catch (error) {
      toast.error(errorMessage(error));
    }
    setPending(false);
  }

  const sample = consentText(text, {
    clinicName: session.clinic.name,
    clinicContact: `a recepção da ${session.clinic.name}`,
    clientName: "Maria da Silva",
    clientBirthDate: "1990-05-17",
    procedureName: "Procedimento de exemplo",
    professionalName: "Profissional de exemplo",
    date: todayISO(),
    risks: "Riscos e cuidados específicos cadastrados no procedimento aparecem aqui.",
    returnPlan: { dueDate: todayISO(), limitDate: todayISO() },
    signerRole: "cliente",
    signerName: "Maria da Silva",
    signerDocument: "52998224725",
    imageConsent: false,
  });

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        if (changed && !tooShort) void save(text);
      }}
    >
      <Card className="max-w-2xl">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Scale className="size-5" /> Termo de consentimento
          </CardTitle>
          <CardDescription>
            Texto que o cliente lê e assina antes do procedimento. Cada procedimento escolhe se exige o termo (em Procedimentos) e cadastra os próprios riscos, que entram no item 4. Termos já assinados não mudam.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-3">
          <Alert>
            <Scale />
            <AlertDescription>
              Modelo de apoio, escrito à luz da legislação brasileira (Código de Defesa do Consumidor, Código Civil, LGPD e Lei 14.063/2020 da assinatura eletrônica), sem cláusulas abusivas: não retira a responsabilidade da clínica por falha no serviço. Ele não
              substitui a revisão do seu advogado nem as normas do conselho da sua profissão (CRBM, CRO, COREN, CFM...). Revise antes de usar.
            </AlertDescription>
          </Alert>
          <Textarea
            aria-label="Texto do termo de consentimento"
            rows={16}
            maxLength={MAX}
            readOnly={!editable}
            className="font-mono text-xs leading-relaxed"
            value={text}
            onChange={(event) => setText(event.target.value)}
          />
          <p className="text-xs text-muted-foreground">
            {text.length.toLocaleString("pt-BR")} de {MAX.toLocaleString("pt-BR")} letras · {custom ? "modelo personalizado da clínica" : "modelo padrão do sistema"}
            {!editable && " · só o administrador altera"}
          </p>
          {editable && tooShort && <p className="text-xs font-medium text-destructive">O texto precisa ter pelo menos 200 letras.</p>}
          {editable && missing.length > 0 && !tooShort && (
            <p className="text-xs text-muted-foreground">
              Dica: o modelo não usa {missing.map((name) => `{{${name}}}`).join(" nem ")}. O termo costuma identificar quem assina e o procedimento.
            </p>
          )}
          <details className="text-xs">
            <summary className="cursor-pointer text-muted-foreground">Variáveis que você pode usar no texto</summary>
            <ul className="mt-2 grid gap-1">
              {CONSENT_VARIABLES.map(([name, help]) => (
                <li key={name}>
                  <code className="rounded bg-muted px-1 py-0.5">{`{{${name}}}`}</code> {help}
                </li>
              ))}
            </ul>
          </details>
          <div>
            <Button type="button" variant="outline" size="sm" onClick={() => setPreview((value) => !value)}>
              <Eye /> {preview ? "Esconder exemplo" : "Ver exemplo preenchido"}
            </Button>
          </div>
          {preview && (
            <div className="max-h-96 overflow-y-auto rounded-lg border bg-muted/30 p-3">
              <ConsentTextView text={sample} />
            </div>
          )}
        </CardContent>
        {editable && (
          <CardFooter className="flex-wrap justify-end gap-2">
            {custom && (
              <ConfirmDialog
                trigger={
                  <Button type="button" variant="outline" disabled={pending}>
                    <RotateCcw /> Voltar ao modelo padrão
                  </Button>
                }
                title="Voltar ao modelo padrão?"
                description="O texto personalizado da clínica será descartado. Os termos já assinados continuam como foram assinados."
                confirmLabel="Voltar ao padrão"
                onConfirm={() => void save(null)}
              />
            )}
            <Button type="submit" disabled={pending || !changed || tooShort}>
              {pending && <Spinner />} Salvar modelo
            </Button>
          </CardFooter>
        )}
      </Card>
    </form>
  );
}
