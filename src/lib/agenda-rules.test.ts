import assert from "node:assert/strict";
import { test } from "node:test";
import { WHOLE_CLINIC, resourceBusy, seriesDates, timeOffConflict, timeOffRanges, type TimeOff } from "./agenda-rules.ts";

const lunch: TimeOff = { professionalId: "ana", kind: "almoco", startDate: "2026-12-01", start: "12:00", end: "13:00", weekdays: [1, 2, 3, 4, 5] };
const holiday: TimeOff = { professionalId: WHOLE_CLINIC, kind: "folga", reason: "Natal", startDate: "2026-12-25", endDate: "2026-12-25" };

test("timeOffRanges aplica almoco so nos dias da semana e o bloqueio da clinica toda para todos", () => {
  // 2026-12-14 = segunda; 2026-12-13 = domingo; 2026-12-25 = sexta (feriado da clinica).
  assert.deepEqual(timeOffRanges([lunch, holiday], "ana", "2026-12-14"), [{ start: "12:00", end: "13:00", label: "Almoço / intervalo" }]);
  assert.deepEqual(timeOffRanges([lunch, holiday], "ana", "2026-12-13"), []);
  assert.equal(timeOffRanges([lunch, holiday], "bia", "2026-12-25")[0].label, "Natal");
  assert.equal(timeOffRanges([lunch], "ana", "2026-11-30").length, 0);
});

test("timeOffConflict detecta sobreposicao de horario", () => {
  assert.equal(timeOffConflict([lunch], "ana", "2026-12-14", { start: "11:30", end: "12:15" }), "Almoço / intervalo");
  assert.equal(timeOffConflict([lunch], "ana", "2026-12-14", { start: "13:00", end: "14:00" }), null);
});

test("resourceBusy considera so atendimentos ativos que usam o mesmo recurso", () => {
  const busy = resourceBusy(
    [
      { id: "a", start: "09:00", end: "10:00", status: "agendado", resourceIds: ["laser"] },
      { id: "b", start: "10:00", end: "11:00", status: "cancelado", resourceIds: ["laser"] },
      { id: "c", start: "11:00", end: "12:00", status: "confirmado", resourceIds: ["sala1"] },
      { id: "d", start: "14:00", end: "15:00", status: "agendado", resourceIds: ["laser"] },
    ],
    ["laser"],
    "d",
  );
  assert.deepEqual(busy, [{ start: "09:00", end: "10:00" }]);
});

test("seriesDates gera as proximas sessoes semanais e quinzenais", () => {
  assert.deepEqual(seriesDates("2026-12-28", 1, 3), ["2027-01-04", "2027-01-11"]);
  assert.deepEqual(seriesDates("2026-12-01", 2, 2), ["2026-12-15"]);
});
