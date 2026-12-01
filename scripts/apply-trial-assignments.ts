/**
 * Trial setup (counting or draft session ok):
 * - keep/create: Dufi, Mukcin, Ardian, Natalia, There, Gina
 * - retire every other counter
 * - U: ganjil → Ardian (1) / Natalia (2); genap → Natalia (1) / Ardian (2)
 *   Pretelan (bekas U-07/U-09 ganjil) → Ardian (1) / Natalia (2)
 * - V: baris 1–14 → Dufi (1) / Mukcin (2); baris 15–23 → Mukcin (1) / Dufi (2)
 *   (baris 24–28 tidak ditugaskan)
 * - X+Y: There (1), Gina (2)
 * - Z: Gina (1), There (2)
 * - mark all other lorong as crossed (di luar trial)
 *
 *   npx tsx scripts/apply-trial-assignments.ts
 *   npx tsx scripts/apply-trial-assignments.ts ses-3
 */
import { prisma } from "@/lib/db";
import { floorAisles } from "@/lib/floor-plan";
import { saveAisles } from "@/lib/aisles";
import { runSessionScript } from "./session";

const KEEP = ["Dufi", "Mukcin", "Ardian", "Natalia", "There", "Gina"] as const;

type PassPair = { pass1: string; pass2: string };

async function ensureCounter(nama: string) {
  const existing = await prisma.user.findFirst({
    where: { role: "counter", nama },
    select: { id: true, retiredAt: true },
  });
  if (existing) {
    if (existing.retiredAt) {
      await prisma.user.update({ where: { id: existing.id }, data: { retiredAt: null } });
    }
    return existing.id;
  }
  const created = await prisma.user.create({
    data: { nama, role: "counter", passwordHash: null },
    select: { id: true },
  });
  return created.id;
}

/** Binlok from U-01-A / V-15-B; Pretelan counts as U-07 (ganjil). */
function rackBinlok(label: string): number | null {
  if (label.startsWith("Pretelan")) {
    return 7;
  }
  const match = /^[UV]-(\d{2})-[AB]$/.exec(label);
  return match ? Number(match[1]) : null;
}

function passRows(
  sessionId: string,
  tagId: string,
  who: PassPair,
): { sessionId: string; tagId: string; pass: number; userId: string }[] {
  return [
    { sessionId, tagId, pass: 1, userId: who.pass1 },
    { sessionId, tagId, pass: 2, userId: who.pass2 },
  ];
}

runSessionScript(async (session) => {
  const catalog = floorAisles();

  const ids = Object.fromEntries(
    await Promise.all(KEEP.map(async (nama) => [nama, await ensureCounter(nama)] as const)),
  ) as Record<(typeof KEEP)[number], string>;

  const retired = await prisma.user.updateMany({
    where: {
      role: "counter",
      retiredAt: null,
      nama: { notIn: [...KEEP] },
    },
    data: { retiredAt: new Date() },
  });

  const trialPass: Record<string, { pass1: string; pass2: string | null }> = {
    "21:U": { pass1: ids.Ardian, pass2: ids.Natalia },
    "21:V": { pass1: ids.Dufi, pass2: ids.Mukcin },
    "22:X": { pass1: ids.There, pass2: ids.Gina },
    "22:Y": { pass1: ids.There, pass2: ids.Gina },
    "22:Z": { pass1: ids.Gina, pass2: ids.There },
  };

  const rows = catalog.map((aisle) => {
    const trial = trialPass[`${aisle.gudang}:${aisle.aisle}`];
    if (trial) {
      return {
        gudang: aisle.gudang,
        aisle: aisle.aisle,
        pass1: trial.pass1,
        pass2: trial.pass2,
        crossed: false,
        note: "",
      };
    }
    return {
      gudang: aisle.gudang,
      aisle: aisle.aisle,
      pass1: null,
      pass2: null,
      crossed: true,
      note: "Di luar area trial",
    };
  });

  const result = await saveAisles(session.id, rows);
  if ("error" in result) {
    throw new Error(result.error);
  }

  const u = catalog.find((aisle) => aisle.gudang === 21 && aisle.aisle === "U");
  const v = catalog.find((aisle) => aisle.gudang === 21 && aisle.aisle === "V");
  if (!u || !v) {
    throw new Error("Lorong U/V tidak ada di denah.");
  }

  const uWho = (label: string): PassPair => {
    const n = rackBinlok(label);
    if (n == null) {
      throw new Error(`Label U tidak dikenali: ${label}`);
    }
    return n % 2 === 1
      ? { pass1: ids.Ardian, pass2: ids.Natalia }
      : { pass1: ids.Natalia, pass2: ids.Ardian };
  };

  const vWho = (label: string): PassPair | null => {
    const row = rackBinlok(label);
    if (row == null) {
      throw new Error(`Label V tidak dikenali: ${label}`);
    }
    if (row >= 1 && row <= 14) {
      return { pass1: ids.Dufi, pass2: ids.Mukcin };
    }
    if (row >= 15 && row <= 23) {
      return { pass1: ids.Mukcin, pass2: ids.Dufi };
    }
    return null;
  };

  const splitLabels = [...u.placeLabels, ...v.placeLabels];
  const live = await prisma.tag.findMany({
    where: { nomor: { in: splitLabels }, retiredAt: null },
    select: { id: true, nomor: true },
  });
  const byNomor = new Map(live.map((tag) => [tag.nomor, tag.id]));

  const expanded = [
    ...u.placeLabels.flatMap((label) => {
      const tagId = byNomor.get(label);
      return tagId ? passRows(session.id, tagId, uWho(label)) : [];
    }),
    ...v.placeLabels.flatMap((label) => {
      const tagId = byNomor.get(label);
      const who = vWho(label);
      return tagId && who ? passRows(session.id, tagId, who) : [];
    }),
  ];

  await prisma.$transaction(async (tx) => {
    const tagIds = live.map((tag) => tag.id);
    if (tagIds.length > 0) {
      await tx.tagAssignment.deleteMany({ where: { sessionId: session.id, tagId: { in: tagIds } } });
    }
    if (expanded.length > 0) {
      await tx.tagAssignment.createMany({ data: expanded });
    }
  });

  const active = await prisma.user.findMany({
    where: { role: "counter", retiredAt: null },
    select: { nama: true },
    orderBy: { nama: "asc" },
  });
  const assignCount = await prisma.tagAssignment.count({ where: { sessionId: session.id } });
  const vAssigned = v.placeLabels.filter((label) => vWho(label) != null).length;

  console.log(`session ${session.id} status=${session.status}`);
  console.log("retired counters", retired.count);
  console.log(
    "active counters",
    active.map((row) => row.nama).join(", "),
  );
  console.log("tag assignments", assignCount);
  console.log(`U ${u.placeLabels.length} tempat (ganjil Ardian / genap Natalia)`);
  console.log(
    `V assigned ${vAssigned} tempat (1–14 Dufi, 15–23 Mukcin); skipped ${v.placeLabels.length - vAssigned} (24–28)`,
  );
  console.log("XY There(1)/Gina(2), Z Gina(1)/There(2)");
  if (result.missing.length > 0) {
    console.log("missing", result.missing.slice(0, 15));
  }
  console.log("Petugas: unduh ulang tugas di HP.");
});
