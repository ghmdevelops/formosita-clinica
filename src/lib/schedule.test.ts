import assert from "node:assert/strict";
import { test } from "node:test";
import { addMinutes, availableStarts, availableStartsFine, gridTimes, lockKeys, mergeRanges, nearestStarts, overlaps } from "./schedule.ts";

test("addMinutes atravessa a hora", () => {
  assert.equal(addMinutes("09:45", 30), "10:15");
});

test("overlaps: intervalos que apenas se encostam nao conflitam", () => {
  assert.equal(overlaps({ start: "09:00", end: "10:00" }, { start: "10:00", end: "11:00" }), false);
  assert.equal(overlaps({ start: "09:00", end: "10:00" }, { start: "09:30", end: "10:30" }), true);
  assert.equal(overlaps({ start: "09:00", end: "12:00" }, { start: "10:00", end: "10:15" }), true);
});

test("lockKeys cobre o atendimento em passos de 15 minutos", () => {
  assert.deepEqual(lockKeys({ start: "09:00", end: "10:00" }), ["0900", "0915", "0930", "0945"]);
  assert.deepEqual(lockKeys({ start: "13:45", end: "14:15" }), ["1345", "1400"]);
});

test("gridTimes respeita abertura, fechamento e intervalo", () => {
  assert.deepEqual(gridTimes("08:00", "10:00", 30), ["08:00", "08:30", "09:00", "09:30"]);
});

test("availableStarts remove horarios ocupados e os que estouram o fechamento", () => {
  const starts = availableStarts({
    open: "08:00",
    close: "12:00",
    slotMinutes: 30,
    durationMin: 60,
    busy: [{ start: "09:00", end: "10:00" }],
  });
  assert.deepEqual(starts, ["08:00", "10:00", "10:30", "11:00"]);
});

test("availableStarts respeita notBefore", () => {
  const starts = availableStarts({
    open: "08:00",
    close: "10:00",
    slotMinutes: 30,
    durationMin: 30,
    busy: [],
    notBefore: "08:40",
  });
  assert.deepEqual(starts, ["09:00", "09:30"]);
});

test("availableStarts retorna vazio com o dia lotado", () => {
  const starts = availableStarts({
    open: "08:00",
    close: "10:00",
    slotMinutes: 30,
    durationMin: 30,
    busy: [{ start: "08:00", end: "10:00" }],
  });
  assert.deepEqual(starts, []);
});

test("mergeRanges une intervalos contiguos e ordena", () => {
  const merged = mergeRanges([
    { start: "14:00", end: "15:00" },
    { start: "09:00", end: "10:00" },
    { start: "10:00", end: "10:30" },
    { start: "09:15", end: "09:45" },
  ]);
  assert.deepEqual(merged, [
    { start: "09:00", end: "10:30" },
    { start: "14:00", end: "15:00" },
  ]);
});

test("availableStartsFine oferece horarios de 15 em 15 minutos alem da grade, sem conflito e sem estourar o fechamento", () => {
  const base = { open: "09:00", close: "12:00", durationMin: 60, busy: [{ start: "10:00", end: "10:30" }] };
  assert.deepEqual(availableStarts({ ...base, slotMinutes: 30 }), ["09:00", "10:30", "11:00"], "a grade de 30 min");
  assert.deepEqual(availableStartsFine(base), ["09:00", "10:30", "10:45", "11:00"], "de 15 em 15: 09:15 e 09:30 batem no atendimento das 10:00; 11:15 estoura as 12:00");
  assert.deepEqual(availableStartsFine({ ...base, busy: [], notBefore: "10:20" }), ["10:30", "10:45", "11:00"], "nao antes de agora");
  assert.ok(availableStartsFine({ ...base, open: "09:10" }).every((time) => Number(time.slice(3)) % 15 === 0), "abertura quebrada nao gera horario fora dos 15 minutos");
  assert.deepEqual(availableStartsFine({ ...base, busy: [{ start: "09:00", end: "12:00" }] }), [], "dia lotado");
});

test("nearestStarts sugere os horarios livres mais proximos do digitado", () => {
  const starts = ["09:00", "09:45", "10:30", "11:00", "11:15"];
  assert.deepEqual(nearestStarts("10:10", starts, 2), ["09:45", "10:30"]);
  assert.deepEqual(nearestStarts("08:00", starts, 1), ["09:00"]);
  assert.deepEqual(nearestStarts("abc", starts), []);
});
