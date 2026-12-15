"use client";

import { Ban, Download, ExternalLink, ShieldAlert, ShieldCheck } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { useSession } from "@/components/auth-provider";
import { ConsentTextView } from "@/components/consent/consent-text";
import { Field, LoadingBlock, Spinner } from "@/components/shared";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { useConsentFiles } from "@/hooks/use-consents";
import { revokeConsent } from "@/lib/actions";
import { consentDigest, formatCpf } from "@/lib/consent";
import { errorMessage } from "@/lib/firebase";
import { formatDateTime } from "@/lib/format";
import { sha256Hex } from "@/lib/security";
import type { Consent, WithId } from "@/lib/types";

const slug = (text: string): string =>
  text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 40);

/** Abre um termo assinado: texto, assinatura, foto, quem colheu, data e hora, e a conferencia da impressao digital. Baixa ou abre o PDF. */
export function ConsentViewer({ consent, onClose }: { consent: WithId<Consent>; onClose: () => void }) {
  const session = useSession();
  const files = useConsentFiles(consent.id);
  const [integrity, setIntegrity] = useState<"checking" | "ok" | "changed">("checking");
  const [busy, setBusy] = useState<"download" | "open" | null>(null);
  const [revoking, setRevoking] = useState(false);
  const [reason, setReason] = useState("");
  const [pending, setPending] = useState(false);

  useEffect(() => {
    if (!files.data) return;
    let cancelled = false;
    void consentDigest(consent, files.data, sha256Hex).then((digest) => {
      if (!cancelled) setIntegrity(digest === consent.digest ? "ok" : "changed");
    });
    return () => {
      cancelled = true;
    };
  }, [consent, files.data]);

  async function makePdf(): Promise<Blob> {
    if (!files.data) throw new Error("As imagens do termo ainda estão carregando. Tente de novo em instantes.");
    // O gerador de PDF so e carregado quando alguem pede o arquivo.
    const { buildConsentPdf } = await import("@/lib/consent-pdf");
    const bytes = await buildConsentPdf({ consent, files: files.data, clinicName: session.clinic.name });
    return new Blob([bytes.slice()], { type: "application/pdf" });
  }

  async function download() {
    setBusy("download");
    try {
      const url = URL.createObjectURL(await makePdf());
      const link = document.createElement("a");
      link.href = url;
      link.download = `termo-${slug(consent.clientName)}-${slug(consent.procedureName)}-${new Date(consent.signedAt).toISOString().slice(0, 10)}.pdf`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 15_000);
    } catch (error) {
      toast.error(errorMessage(error));
    }
    setBusy(null);
  }

  async function openPdf() {
    // A janela abre antes de gerar o PDF: depois de uma espera o navegador do celular bloquearia.
    const win = window.open("", "_blank");
    setBusy("open");
    try {
      const url = URL.createObjectURL(await makePdf());
      if (win) win.location.href = url;
      else window.location.assign(url);
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (error) {
      win?.close();
      toast.error(errorMessage(error));
    }
    setBusy(null);
  }

  async function revoke() {
    setPending(true);
    try {
      await revokeConsent(session, consent, reason);
      toast.success("Termo revogado. Ele continua guardado, marcado como revogado.");
      setRevoking(false);
    } catch (error) {
      toast.error(errorMessage(error));
    }
    setPending(false);
  }

  const rows: [string, string][] = [
    ["Quem assinou", `${consent.signerName}${consent.signerRole === "responsavel" ? " (responsável legal)" : ""}`],
    ...(consent.signerDocument ? ([["CPF", formatCpf(consent.signerDocument)]] as [string, string][]) : []),
    ["Assinado em", formatDateTime(consent.signedAt)],
    ["Colhido por", consent.collectedByName],
    ...(consent.device ? ([["Aparelho", consent.device]] as [string, string][]) : []),
    ["Uso de imagem", consent.imageConsent ? "Autorizado" : "Não autorizado"],
  ];

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[94dvh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Termo de consentimento</DialogTitle>
          <DialogDescription>
            {consent.clientName} · {consent.procedureName}
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-wrap items-center gap-2">
          {consent.revoked ? <Badge variant="destructive">Revogado</Badge> : <Badge variant="secondary">Assinado</Badge>}
          {integrity === "ok" && (
            <Badge variant="outline" className="border-success/40 bg-success/15">
              <ShieldCheck /> Íntegro: nada foi alterado
            </Badge>
          )}
          {integrity === "changed" && (
            <Badge variant="destructive">
              <ShieldAlert /> Atenção: não confere com a impressão digital
            </Badge>
          )}
          {integrity === "checking" && !files.loading && !files.data && <Badge variant="outline">Imagens indisponíveis</Badge>}
        </div>

        {consent.revoked && (
          <p className="rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm">
            Revogado em {formatDateTime(consent.revoked.at)} por {consent.revoked.byName}. Motivo: {consent.revoked.reason}
          </p>
        )}

        <dl className="grid gap-x-4 gap-y-1 text-sm sm:grid-cols-[auto_1fr]">
          {rows.map(([label, value]) => (
            <div key={label} className="sm:col-span-2 sm:grid sm:grid-cols-subgrid">
              <dt className="text-muted-foreground">{label}</dt>
              <dd className="font-medium break-words">{value}</dd>
            </div>
          ))}
        </dl>

        <div className="max-h-[34dvh] overflow-y-auto rounded-lg border bg-muted/30 p-3" tabIndex={0} aria-label="Texto assinado">
          <ConsentTextView text={consent.text} />
        </div>

        {files.loading ? (
          <LoadingBlock />
        ) : files.data ? (
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="grid gap-1">
              <p className="text-xs font-medium text-muted-foreground">Assinatura</p>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={files.data.signature} alt={`Assinatura de ${consent.signerName}`} className="h-28 w-full rounded-md border bg-white object-contain" />
            </div>
            {files.data.photo && (
              <div className="grid gap-1">
                <p className="text-xs font-medium text-muted-foreground">Foto registrada</p>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={files.data.photo} alt="Foto registrada junto ao termo" className="h-28 w-full rounded-md border object-contain" />
              </div>
            )}
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">Não foi possível carregar a assinatura e a foto deste termo.</p>
        )}

        <p className="font-mono text-[11px] break-all text-muted-foreground">SHA-256: {consent.digest}</p>

        {revoking && (
          <div className="grid gap-2 rounded-lg border bg-muted/30 p-3">
            <Field label="Motivo da revogação (obrigatório)" hint="O termo não é apagado: fica guardado, marcado como revogado.">
              {(id) => <Textarea id={id} rows={2} maxLength={300} value={reason} onChange={(event) => setReason(event.target.value)} />}
            </Field>
            <div className="flex flex-wrap justify-end gap-2">
              <Button type="button" variant="outline" size="sm" onClick={() => setRevoking(false)} disabled={pending}>
                Voltar
              </Button>
              <Button type="button" variant="destructive" size="sm" disabled={pending || reason.trim().length < 5} onClick={revoke}>
                {pending && <Spinner />} Revogar termo
              </Button>
            </div>
          </div>
        )}

        <DialogFooter className="sm:flex-wrap">
          {session.canRelease && !consent.revoked && !revoking && (
            <Button type="button" variant="outline" className="sm:mr-auto" onClick={() => setRevoking(true)}>
              <Ban /> Revogar
            </Button>
          )}
          <Button type="button" variant="outline" disabled={!files.data || busy !== null} onClick={openPdf}>
            {busy === "open" ? <Spinner /> : <ExternalLink />} Abrir PDF
          </Button>
          <Button type="button" disabled={!files.data || busy !== null} onClick={download}>
            {busy === "download" ? <Spinner /> : <Download />} Baixar PDF
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
