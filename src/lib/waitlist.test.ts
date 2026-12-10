import assert from "node:assert/strict";
import { test } from "node:test";
import type { WaitlistEntry } from "./types.ts";
import { waitlistMatches } from "./waitlist.ts";

const entry = (id: string, over: Partial<WaitlistEntry>): WaitlistEntry & { id: string } => ({
  id,
  name: id,
  phone: "11999990000",
  procedureId: "limpeza",
  procedureName: "Limpeza",
  status: "aguardando",
  createdAt: 0,
  ...over,
});

test("waitlistMatches prioriza quem queria o dia, depois a ordem de chegada, e respeita o limite", () => {
  const matches = waitlistMatches(
    [
      entry("sem-dia", { createdAt: 1 }),
      entry("dia-certo", { desiredDate: "2026-12-20", createdAt: 5 }),
      entry("dia-depois", { desiredDate: "2026-12-21", createdAt: 0 }),
      entry("outro-procedimento", { procedureId: "drenagem", createdAt: 0 }),
      entry("ja-avisado", { status: "avisado", createdAt: 0 }),
      entry("dia-antes", { desiredDate: "2026-12-10", createdAt: 2 }),
      entry("tarde", { createdAt: 9 }),
    ],
    { procedureId: "limpeza", date: "2026-12-20" },
  );
  assert.deepEqual(
    matches.map((item) => item.id),
    ["dia-certo", "sem-dia", "dia-antes"],
  );
});
