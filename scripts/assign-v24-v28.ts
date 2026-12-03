/**
 * Open V-24..V-28 place tags for the trial session (were left unassigned
 * by the earlier 1–23 split, so the denah showed them struck out).
 *
 *   npx tsx scripts/assign-v24-v28.ts
 *   npx tsx scripts/assign-v24-v28.ts ses-3
 */
import { prisma } from "@/lib/db";
import { applyTrialUvTagSplits } from "@/lib/trial-uv-splits";
import { runSessionScript } from "./session";

const NAMES = ["Ardian", "Natalia", "Dufi", "Mukcin"] as const;

runSessionScript(async (session) => {
  if (session.status !== "draft" && session.status !== "counting") {
    throw new Error(`Session ${session.id} status=${session.status}; need draft or counting.`);
  }

  const users = await prisma.user.findMany({
    where: { role: "counter", nama: { in: [...NAMES] }, retiredAt: null },
    select: { id: true, nama: true },
  });
  const ids = Object.fromEntries(users.map((row) => [row.nama, row.id])) as Record<
    (typeof NAMES)[number],
    string
  >;
  for (const nama of NAMES) {
    if (!ids[nama]) {
      throw new Error(`Counter missing: ${nama}`);
    }
  }

  const uv = await applyTrialUvTagSplits(session.id, ids);

  const labels = [
    "V-24-A",
    "V-24-B",
    "V-25-A",
    "V-25-B",
    "V-26-A",
    "V-26-B",
    "V-27-A",
    "V-28-A",
  ];
  const tags = await prisma.tag.findMany({
    where: { nomor: { in: labels }, retiredAt: null },
    select: { id: true, nomor: true },
  });
  const assigns = await prisma.tagAssignment.findMany({
    where: { sessionId: session.id, tagId: { in: tags.map((tag) => tag.id) } },
    include: { tag: { select: { nomor: true } }, user: { select: { nama: true } } },
    orderBy: [{ tag: { nomor: "asc" } }, { pass: "asc" }],
  });

  console.log(`session ${session.id} status=${session.status}`);
  console.log(`U ${uv.u} places; V assigned ${uv.vAssigned} places (1–14 Dufi, 15–28 Mukcin)`);
  for (const row of assigns) {
    console.log(`${row.tag.nomor} p${row.pass} ${row.user.nama}`);
  }
  console.log("Petugas: unduh ulang tugas di HP.");
});
