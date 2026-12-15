import assert from "node:assert/strict";
import { test } from "node:test";
import { appointmentIcs } from "./ics.ts";

test("appointmentIcs gera um evento com inicio, fim e alarme, escapando o texto", () => {
  const ics = appointmentIcs({ uid: "abc", title: "Limpeza, com Ana; sala 1", date: "2026-12-11", start: "14:00", end: "15:00", location: "Clinica X", description: "Chegue 10 min antes" });
  assert.match(ics, /^BEGIN:VCALENDAR\r\n/);
  assert.match(ics, /DTSTART:20261211T140000\r\n/);
  assert.match(ics, /DTEND:20261211T150000\r\n/);
  assert.match(ics, /SUMMARY:Limpeza\\, com Ana\\; sala 1\r\n/);
  assert.match(ics, /LOCATION:Clinica X\r\n/);
  assert.match(ics, /BEGIN:VALARM/);
  assert.match(ics, /END:VCALENDAR\r\n$/);
});
