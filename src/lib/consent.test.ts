import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";
import { CONSENT_VALID_DAYS, CONSENT_VARIABLES, consentDigest, consentText, cpfDigits, DEFAULT_CONSENT_TEMPLATE, deviceSummary, formatCpf, isValidCpf, renderConsent, returnSentence, signerSentence, validConsent, type ConsentContext } from "./consent.ts";
import type { Consent, WithId } from "./types.ts";

const sha = async (text: string) => createHash("sha256").update(text).digest("hex");
const context: ConsentContext = {
  clinicName: "Clínica Formosita",
  clinicContact: "(11) 90000-0000",
  clientName: "Ana Souza",
  clientBirthDate: "1990-05-17",
  procedureName: "Toxina botulínica",
  professionalName: "Dra. Bia",
  date: "2026-12-14",
  risks: "Queda temporária da pálpebra.",
  returnPlan: { dueDate: "2026-12-29", limitDate: "2027-01-13", note: "Traga fotos de antes." },
  signerRole: "cliente",
  signerName: "Ana Souza",
  signerDocument: "52998224725",
  imageConsent: false,
};

test("o modelo padrao so usa variaveis conhecidas e todas aparecem preenchidas", () => {
  const known = new Set(CONSENT_VARIABLES.map(([name]) => name));
  const used = [...DEFAULT_CONSENT_TEMPLATE.matchAll(/\{\{\s*([a-z_]+)\s*\}\}/g)].map((match) => match[1]);
  assert.ok(used.length >= 8);
  for (const name of used) assert.ok(known.has(name), `variavel desconhecida no modelo: ${name}`);
  const text = consentText(DEFAULT_CONSENT_TEMPLATE, context);
  assert.ok(!text.includes("{{"), "nenhuma variavel ficou sem preencher");
  for (const expected of ["Clínica Formosita", "Toxina botulínica", "Dra. Bia", "14/12/2026", "Queda temporária da pálpebra.", "29/12/2026", "13/01/2027", "(11) 90000-0000"]) assert.ok(text.includes(expected), `faltou: ${expected}`);
  assert.ok(text.endsWith("Uso da minha imagem (fotos de antes e depois) para divulgação: NÃO AUTORIZO."));
  assert.ok(consentText(DEFAULT_CONSENT_TEMPLATE, { ...context, imageConsent: true }).endsWith("para divulgação: AUTORIZO."));
  // clausulas que o modelo precisa manter para nao ser abusivo
  assert.match(text, /não afasta a responsabilidade da clínica e do profissional/);
  assert.match(text, /Lei nº 13\.709\/2018/);
  assert.match(text, /Lei nº 14\.063\/2020/);
  assert.match(text, /Posso retirar este consentimento/);
});

test("preenche, enxuga linhas em branco e ignora variavel desconhecida", () => {
  assert.equal(renderConsent("Oi {{ cliente }}!\n\n\n\n{{nada}}\nFim  \n", { cliente: "Ana" }), "Oi Ana!\n\n\nFim".replace("\n\n\n", "\n\n"));
  assert.equal(renderConsent("{{CLIENTE}}", { cliente: "Ana" }), "Ana", "nome da variavel sem diferenciar maiusculas");
});

test("quem assina: cliente ou responsavel legal; sem riscos cadastrados e sem retorno", () => {
  const sentence = signerSentence({ role: "cliente", signerName: "Ana Souza", signerDocument: "52998224725", clientName: "Ana Souza", clientBirthDate: "1990-05-17", clinicName: "Formosita" });
  assert.match(sentence, /Eu, Ana Souza, CPF nº 529\.982\.247-25, nascido\(a\) em 17\/05\/1990, cliente da Formosita, declaro que sou maior de 18 anos/);
  const guardian = signerSentence({ role: "responsavel", signerName: "Maria Souza", clientName: "Lia Souza", clientBirthDate: "2015-01-02", clinicName: "Formosita" });
  assert.match(guardian, /Eu, Maria Souza, na qualidade de responsável legal de Lia Souza, nascido\(a\) em 02\/01\/2015/);
  assert.ok(!guardian.includes("maior de 18"));
  const text = consentText(DEFAULT_CONSENT_TEMPLATE, { ...context, risks: "", returnPlan: null, signerRole: "responsavel", signerName: "Maria Souza" });
  assert.match(text, /Nenhum risco específico foi cadastrado/);
  assert.match(text, /Não há retorno de rotina previsto/);
  assert.match(returnSentence({ dueDate: "2026-12-29", limitDate: "2027-01-13" }), /a partir de 29\/12\/2026, com prazo limite até 13\/01\/2027/);
});

test("CPF: valida os digitos verificadores e formata", () => {
  assert.equal(isValidCpf("529.982.247-25"), true);
  assert.equal(isValidCpf("52998224725"), true);
  assert.equal(isValidCpf("529.982.247-24"), false, "digito errado");
  assert.equal(isValidCpf("111.111.111-11"), false, "repetido");
  assert.equal(isValidCpf("123"), false);
  assert.equal(cpfDigits("529.982.247-25 abc"), "52998224725");
  assert.equal(formatCpf("52998224725"), "529.982.247-25");
  assert.equal(formatCpf("5299"), "529.9");
});

test("a impressao digital muda se qualquer parte do termo mudar", async () => {
  const base = { clientId: "c1", clientName: "Ana", procedureName: "Botox", appointmentId: "a1", text: "texto do termo", signerRole: "cliente" as const, signerName: "Ana", signerDocument: "52998224725", imageConsent: false, clientTime: 1_800_000_000_000 };
  const files = { signature: "data:image/png;base64,AAAA", photo: "data:image/jpeg;base64,BBBB" };
  const digest = await consentDigest(base, files, sha);
  assert.match(digest, /^[0-9a-f]{64}$/);
  assert.equal(await consentDigest(base, files, sha), digest, "mesma entrada, mesmo resultado");
  assert.notEqual(await consentDigest({ ...base, text: "texto do termo!" }, files, sha), digest, "texto");
  assert.notEqual(await consentDigest({ ...base, signerName: "Ana B" }, files, sha), digest, "quem assinou");
  assert.notEqual(await consentDigest({ ...base, imageConsent: true }, files, sha), digest, "uso de imagem");
  assert.notEqual(await consentDigest({ ...base, clientTime: base.clientTime + 1 }, files, sha), digest, "hora");
  assert.notEqual(await consentDigest(base, { ...files, signature: "data:image/png;base64,AAAB" }, sha), digest, "assinatura");
  assert.notEqual(await consentDigest(base, { signature: files.signature }, sha), digest, "foto removida");
});

test("termo vigente: do atendimento, ou do mesmo procedimento em ate 1 ano; revogado nao vale", () => {
  const now = 1_800_000_000_000;
  const day = 86_400_000;
  const consent = (id: string, over: Partial<Consent> = {}): WithId<Consent> => ({ id, clientId: "c1", clientName: "Ana", procedureId: "p1", procedureName: "Botox", text: "t", signerRole: "cliente", signerName: "Ana", imageConsent: false, hasPhoto: false, clientTime: now, signedAt: now - 10 * day, collectedBy: "u", collectedByName: "U", digest: "d".repeat(64), ...over });
  const query = { clientId: "c1", procedureId: "p1", now };
  assert.equal(validConsent([consent("a")], query)?.id, "a", "mesmo procedimento recente");
  assert.equal(validConsent([consent("a", { signedAt: now - (CONSENT_VALID_DAYS + 1) * day })], query), undefined, "vencido");
  assert.equal(validConsent([consent("a", { procedureId: "p2" })], query), undefined, "outro procedimento");
  assert.equal(validConsent([consent("a", { clientId: "c2" })], query), undefined, "outro cliente");
  assert.equal(validConsent([consent("a", { revoked: { at: now, by: "o", byName: "Dona", reason: "cliente desistiu" } })], query), undefined, "revogado");
  assert.equal(validConsent([consent("a", { procedureId: "p2", appointmentId: "ap9", signedAt: now - 400 * day })], { ...query, appointmentId: "ap9" })?.id, "a", "o termo do proprio atendimento vale");
  assert.equal(validConsent([consent("velho", { signedAt: now - 30 * day }), consent("novo", { signedAt: now - 2 * day })], query)?.id, "novo", "o mais recente");
});

test("resumo do aparelho", () => {
  assert.equal(deviceSummary("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36", "America/Sao_Paulo"), "Chrome 124 · Windows · America/Sao_Paulo");
  assert.equal(deviceSummary("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1", ""), "Safari · iOS");
});
