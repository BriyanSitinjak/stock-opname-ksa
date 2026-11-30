/**
 * Trial setup (counting session ok):
 * - keep/create: Dufi, Mukcin, Ardian, Natalia, There, Gina
 * - retire every other counter
 * - U: places 1–14 → Dufi (1) / Mukcin (2); rest → Mukcin (1) / Dufi (2)
 * - V: ganjil → Ardian (1) / Natalia (2); genap → Natalia (1) / Ardian (2)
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
import { loadEnv } from "./load-env";
import { resolveSession } from "./session";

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

function vRow(label: string): number | null {
  const match = /^V-(\d{2})-[AB]$/.exec(label);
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

async function main() {
  loadEnv();
  const session = await resolveSession();
  const catalog = floorAisles();

  const ids: Record<(typeof KEEP)[number], string> = {
    Dufi: await ensureCounter("Dufi"),
    Mukcin: await ensureCounter("Mukcin"),
    Ardian: await ensureCounter("Ardian"),
    Natalia: await ensureCounter("Natalia"),
    There: await ensureCounter("There"),
    Gina: await ensureCounter("Gina"),
  };

  const retired = await prisma.user.updateMany({
    where: {
      role: "counter",
      retiredAt: null,
      nama: { notIn: [...KEEP] },
    },
    data: { retiredAt: new Date() },
  });

  const trialPass: Record<string, { pass1: string; pass2: string | null }> = {
    "21:U": { pass1: ids.Dufi, pass2: ids.Mukcin },
    "21:V": { pass1: ids.Ardian, pass2: ids.Natalia },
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

  // Place-level split for U/V (saveAisles assigns whole aisle; overwrite those tags).
  const u = catalog.find((aisle) => aisle.gudang === 21 && aisle.aisle === "U");
  const v = catalog.find((aisle) => aisle.gudang === 21 && aisle.aisle === "V");
  if (!u || !v) {
    throw new Error("Lorong U/V tidak ada di denah.");
  }

  const uWho = (index: number): PassPair =>
    index < 14
      ? { pass1: ids.Dufi, pass2: ids.Mukcin }
      : { pass1: ids.Mukcin, pass2: ids.Dufi };

  const vWho = (label: string): PassPair => {
    const row = vRow(label);
    if (row == null) {
      throw new Error(`Label V tidak dikenali: ${label}`);
    }
    return row % 2 === 1
      ? { pass1: ids.Ardian, pass2: ids.Natalia }
      : { pass1: ids.Natalia, pass2: ids.Ardian };
  };

  const splitLabels = [...u.placeLabels, ...v.placeLabels];
  const live = await prisma.tag.findMany({
    where: { nomor: { in: splitLabels }, retiredAt: null },
    select: { id: true, nomor: true },
  });
  const byNomor = new Map(live.map((tag) => [tag.nomor, tag.id]));

  const expanded = [
    ...u.placeLabels.flatMap((label, index) => {
      const tagId = byNomor.get(label);
      return tagId ? passRows(session.id, tagId, uWho(index)) : [];
    }),
    ...v.placeLabels.flatMap((label) => {
      const tagId = byNomor.get(label);
      return tagId ? passRows(session.id, tagId, vWho(label)) : [];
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

  console.log(`session ${session.id} status=${session.status}`);
  console.log("retired counters", retired.count);
  console.log(
    "active counters",
    active.map((row) => row.nama).join(", "),
  );
  console.log("tag assignments", assignCount);
  console.log(`U ${u.placeLabels.length} tempat · V ${v.placeLabels.length} tempat (ganjil/genap)`);
  console.log("XY There(1)/Gina(2), Z Gina(1)/There(2)");
  if (result.missing.length > 0) {
    console.log("missing", result.missing.slice(0, 10));
  }
  console.log("Petugas: unduh ulang tugas di HP.");
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
