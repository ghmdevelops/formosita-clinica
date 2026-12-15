import assert from "node:assert/strict";
import { test } from "node:test";
import { PDFDocument, StandardFonts } from "pdf-lib";
import { buildConsentPdf, pdfSafe, wrapText } from "./consent-pdf.ts";
import { DEFAULT_CONSENT_TEMPLATE, consentText } from "./consent.ts";
import type { Consent, WithId } from "./types.ts";

// PNG de 1x1 pixel, valido.
const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
const base = (text: string, over: Partial<Consent> = {}): WithId<Consent> => ({
  id: "t1", clientId: "c1", clientName: "Ana Souza", procedureName: "Toxina botulínica", text, signerRole: "cliente", signerName: "Ana Souza", signerDocument: "52998224725", imageConsent: false, hasPhoto: false,
  clientTime: 1_800_000_000_000, signedAt: 1_800_000_000_000, collectedBy: "u", collectedByName: "Recepção", device: "Chrome 124 · Windows", digest: "a".repeat(64), ...over,
});

test("so manda para o PDF o que a fonte padrao desenha", () => {
  assert.equal(pdfSafe("Atenção: pós-procedimento — não coçar “nada” • ok"), "Atenção: pós-procedimento — não coçar “nada” • ok");
  assert.equal(pdfSafe("a → b ≥ 2 ✓ 😀 日本"), "a -> b >= 2 v ? ??");
  assert.equal(pdfSafe("co\u0301mo"), "cómo", "acento solto vira letra acentuada");
});

test("quebra linhas pela largura e parte palavras gigantes", async () => {
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const lines = wrapText("um texto de teste bem comprido para quebrar em varias linhas\n\nsegundo paragrafo", font, 10, 120);
  assert.ok(lines.length >= 4);
  assert.ok(lines.every((line) => font.widthOfTextAtSize(line, 10) <= 120.01));
  assert.ok(lines.includes(""), "paragrafo em branco preservado");
  const long = wrapText("x".repeat(200), font, 10, 100);
  assert.ok(long.length > 2 && long.every((line) => font.widthOfTextAtSize(line, 10) <= 100.01));
});

test("gera o PDF do termo com varias paginas, assinatura e prova de integridade", async () => {
  const text = consentText(DEFAULT_CONSENT_TEMPLATE, {
    clinicName: "Clínica Formosita", clinicContact: "(11) 90000-0000", clientName: "Ana Souza", clientBirthDate: "1990-05-17", procedureName: "Toxina botulínica", professionalName: "Dra. Bia", date: "2026-12-14",
    risks: "Queda temporária da pálpebra → procure a clínica. Emoji 😀 não quebra o PDF.", returnPlan: { dueDate: "2026-12-29", limitDate: "2027-01-13" }, signerRole: "cliente", signerName: "Ana Souza", signerDocument: "52998224725", imageConsent: true,
  });
  const bytes = await buildConsentPdf({ consent: base(text), files: { signature: PNG }, clinicName: "Clínica Formosita" });
  assert.equal(new TextDecoder().decode(bytes.slice(0, 5)), "%PDF-");
  const parsed = await PDFDocument.load(bytes);
  assert.ok(parsed.getPageCount() >= 2, "o termo inteiro ocupa mais de uma pagina");
  assert.ok(bytes.length > 4_000);
});

test("termo revogado, responsavel legal e imagens invalidas nao impedem o PDF", async () => {
  const revoked = base("TERMO\n\n1. TESTE\ntexto curto", { signerRole: "responsavel", revoked: { at: 1_800_000_100_000, by: "o", byName: "Dona", reason: "cliente desistiu do procedimento" } });
  const bytes = await buildConsentPdf({ consent: revoked, files: { signature: "data:image/png;base64,naoeumaimagem", photo: "data:image/jpeg;base64,tambemnao" }, clinicName: "Formosita" });
  assert.equal(new TextDecoder().decode(bytes.slice(0, 5)), "%PDF-");
  assert.equal((await PDFDocument.load(bytes)).getPageCount(), 1);
});
