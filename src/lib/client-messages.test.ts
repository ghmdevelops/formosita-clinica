import assert from "node:assert/strict";
import { test } from "node:test";
import { bookedMessage, cancelledMessage, confirmedMessage, requestDeclinedMessage, rescheduledMessage, whatsappConfirmation, whenText } from "./client-messages.ts";

const info = { procedureName: "Limpeza de pele", date: "2026-12-11", start: "14:00", professionalName: "Dra. Ana" };

test("whenText mostra o dia da semana certo", () => {
  assert.equal(whenText(info), "sexta, 11/12 às 14:00");
  assert.equal(whenText({ date: "2026-12-12", start: "09:30" }), "sábado, 12/12 às 09:30");
});

test("mensagens da clinica ao cliente trazem o que mudou e quem atende", () => {
  assert.equal(bookedMessage("Maria da Silva", info), "Olá, Maria! Seu horário está agendado: Limpeza de pele, sexta, 11/12 às 14:00, com Dra. Ana. Se tiver qualquer dúvida, é só responder por aqui.");
  assert.match(confirmedMessage(info), /está confirmado/);
  assert.match(cancelledMessage(info), /foi cancelado/);
  assert.equal(
    rescheduledMessage({ ...info, date: "2026-12-14", start: "10:00" }, info),
    "Seu horário de Limpeza de pele foi remarcado: era sexta, 11/12 às 14:00 e agora é segunda, 14/12 às 10:00, com Dra. Ana. Qualquer dúvida, responda por aqui.",
  );
  assert.match(requestDeclinedMessage(info), /Não conseguimos atender o seu pedido de Limpeza de pele/);
});

test("confirmacao por WhatsApp convida a criar a conta", () => {
  const text = whatsappConfirmation("Formosita", "Maria Souza", info, "https://x.com/conta?c=abc");
  assert.match(text, /^Olá, Maria! Seu horário na Formosita está agendado/);
  assert.match(text, /crie sua conta: https:\/\/x\.com\/conta\?c=abc$/);
});
