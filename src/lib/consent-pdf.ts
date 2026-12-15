/**
 * PDF do termo de consentimento assinado: o texto exato que foi assinado, a assinatura desenhada, a foto (se houver), quem colheu,
 * data e hora oficiais e a impressao digital (SHA-256). Roda no navegador (ou no Node, nos testes).
 */
import { PDFDocument, rgb, StandardFonts, type PDFFont, type PDFPage } from "pdf-lib";
import type { Consent, ConsentFiles, WithId } from "./types";

const PAGE = { width: 595.28, height: 841.89 };
const MARGIN = 50;
const BODY = 10;
const LEADING = 13.5;
const FOOTER_SPACE = 44;

/** A fonte padrao do PDF so desenha Latin-1 e alguns sinais do Windows-1252: o resto vira texto equivalente ou "?". */
const CP1252_EXTRA = new Set("€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ");
const REPLACEMENTS: Record<string, string> = { "→": "->", "←": "<-", "≥": ">=", "≤": "<=", "✓": "v", "✔": "v", "×": "x", "\u00a0": " ", "\t": "    " };

export function pdfSafe(text: string): string {
  return Array.from(text.normalize("NFC"))
    .map((char) => {
      if (char === "\n") return char;
      if (REPLACEMENTS[char] !== undefined) return REPLACEMENTS[char];
      const code = char.codePointAt(0) ?? 0;
      if ((code >= 32 && code <= 126) || (code >= 161 && code <= 255) || CP1252_EXTRA.has(char)) return char;
      return "?";
    })
    .join("");
}

/** Quebra o texto em linhas que cabem na largura (palavras muito longas sao partidas). */
export function wrapText(text: string, font: PDFFont, size: number, maxWidth: number): string[] {
  const width = (value: string) => font.widthOfTextAtSize(value, size);
  const lines: string[] = [];
  for (const paragraph of text.split("\n")) {
    if (!paragraph.trim()) {
      lines.push("");
      continue;
    }
    let line = "";
    for (const word of paragraph.split(/ +/)) {
      const candidate = line ? `${line} ${word}` : word;
      if (width(candidate) <= maxWidth) {
        line = candidate;
        continue;
      }
      if (line) lines.push(line);
      line = "";
      let rest = word;
      while (width(rest) > maxWidth) {
        let cut = rest.length - 1;
        while (cut > 1 && width(rest.slice(0, cut)) > maxWidth) cut--;
        lines.push(rest.slice(0, cut));
        rest = rest.slice(cut);
      }
      line = rest;
    }
    lines.push(line);
  }
  return lines;
}

const when = (ms: number): string => new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "medium" }).format(new Date(ms));
const isHeading = (line: string): boolean => /^\d{1,2}\.\s+\p{Lu}[\p{Lu}\s()/,-]+$/u.test(line.trim());

export interface ConsentPdfInput {
  consent: WithId<Consent>;
  files: ConsentFiles;
  clinicName: string;
}

export async function buildConsentPdf({ consent, files, clinicName }: ConsentPdfInput): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.setTitle(pdfSafe(`Termo de consentimento - ${consent.clientName} - ${consent.procedureName}`));
  pdf.setAuthor(pdfSafe(clinicName));
  pdf.setSubject("Termo de consentimento livre e esclarecido assinado eletronicamente");
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const textWidth = PAGE.width - MARGIN * 2;

  let page: PDFPage = pdf.addPage([PAGE.width, PAGE.height]);
  let y = PAGE.height - MARGIN;
  const newPage = () => {
    page = pdf.addPage([PAGE.width, PAGE.height]);
    y = PAGE.height - MARGIN;
  };
  const ensure = (height: number) => {
    if (y - height < MARGIN + FOOTER_SPACE) newPage();
  };
  const line = (text: string, options: { size?: number; font?: PDFFont; color?: ReturnType<typeof rgb>; gap?: number } = {}) => {
    const size = options.size ?? BODY;
    ensure(LEADING);
    page.drawText(pdfSafe(text), { x: MARGIN, y: y - size, size, font: options.font ?? font, color: options.color ?? rgb(0.1, 0.1, 0.1) });
    y -= LEADING + (options.gap ?? 0);
  };

  // Cabecalho
  line(clinicName, { size: 15, font: bold, gap: 2 });
  line("Documento assinado eletronicamente", { size: 9, color: rgb(0.35, 0.35, 0.35), gap: 8 });
  if (consent.revoked) {
    line(`TERMO REVOGADO em ${when(consent.revoked.at)} por ${consent.revoked.byName}: ${consent.revoked.reason}`, { size: 10, font: bold, color: rgb(0.7, 0.1, 0.1), gap: 8 });
  }

  // Texto assinado: o titulo e os itens numerados em negrito.
  const rows = wrapText(pdfSafe(consent.text), font, BODY, textWidth);
  const boldRows = new Set(consent.text.split("\n").filter(isHeading).map((item) => pdfSafe(item.trim())));
  rows.forEach((row, index) => {
    const heading = index === 0 || boldRows.has(row.trim());
    if (heading && row) {
      ensure(LEADING * 2);
      y -= index === 0 ? 0 : 4;
    }
    line(row, { font: heading && row ? bold : font, size: index === 0 ? 12 : BODY });
  });

  // Assinatura
  ensure(190);
  y -= 14;
  line("Assinatura", { font: bold, size: 11, gap: 2 });
  let signatureHeight = 0;
  try {
    const image = await pdf.embedPng(files.signature);
    const scale = Math.min(230 / image.width, 80 / image.height);
    signatureHeight = image.height * scale;
    page.drawImage(image, { x: MARGIN, y: y - signatureHeight, width: image.width * scale, height: signatureHeight });
  } catch {
    line("(a imagem da assinatura não pôde ser incluída neste PDF)", { size: 9, color: rgb(0.6, 0.1, 0.1) });
  }
  y -= signatureHeight + 4;
  page.drawLine({ start: { x: MARGIN, y }, end: { x: MARGIN + 240, y }, thickness: 0.7, color: rgb(0.3, 0.3, 0.3) });
  y -= 4;
  line(`${consent.signerName}${consent.signerRole === "responsavel" ? " (responsável legal)" : ""}`, { font: bold });
  if (consent.signerDocument) line(`CPF: ${consent.signerDocument.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, "$1.$2.$3-$4")}`, { size: 9 });
  line(`Cliente: ${consent.clientName} · Procedimento: ${consent.procedureName}`, { size: 9 });
  line(`Assinado eletronicamente em ${when(consent.signedAt)} (horário de Brasília), colhido por ${consent.collectedByName}.`, { size: 9 });
  if (consent.device) line(`Aparelho: ${consent.device}`, { size: 9, color: rgb(0.35, 0.35, 0.35) });

  if (files.photo) {
    try {
      const photo = await pdf.embedJpg(files.photo);
      const scale = Math.min(170 / photo.width, 170 / photo.height);
      const height = photo.height * scale;
      ensure(height + 30);
      y -= 8;
      line("Foto registrada no ato da assinatura", { size: 9, font: bold, gap: 2 });
      page.drawImage(photo, { x: MARGIN, y: y - height, width: photo.width * scale, height });
      y -= height + 6;
    } catch {
      line("(a foto registrada não pôde ser incluída neste PDF)", { size: 9, color: rgb(0.6, 0.1, 0.1) });
    }
  }

  ensure(60);
  y -= 8;
  line("Prova de integridade (SHA-256 do texto, dos dados e das imagens):", { size: 8, color: rgb(0.35, 0.35, 0.35) });
  line(consent.digest, { size: 8, color: rgb(0.35, 0.35, 0.35) });

  // Rodape em todas as paginas
  const pages = pdf.getPages();
  pages.forEach((target, index) => {
    const footer = pdfSafe(`${clinicName} · termo ${consent.id} · ${consent.digest.slice(0, 16)}…${consent.digest.slice(-8)}`);
    target.drawText(footer, { x: MARGIN, y: MARGIN - 14, size: 7.5, font, color: rgb(0.45, 0.45, 0.45) });
    const label = `Página ${index + 1} de ${pages.length}`;
    target.drawText(label, { x: PAGE.width - MARGIN - font.widthOfTextAtSize(label, 7.5), y: MARGIN - 14, size: 7.5, font, color: rgb(0.45, 0.45, 0.45) });
  });
  return pdf.save();
}
