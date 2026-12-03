/**
 * Trial setup (counting or draft session ok):
 * - keep/create: Dufi, Mukcin, Ardian, Natalia, There, Gina
 * - retire every other counter
 * - U/V place splits via applyTrialUvTagSplits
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
import { applyTrialUvTagSplits } from "@/lib/trial-uv-splits";
import { runSessionScript } from "./session";

const KEEP = ["Dufi", "Mukcin", "Ardian", "Natalia", "There", "Gina"] as const;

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

  const uv = await applyTrialUvTagSplits(session.id, ids);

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
  console.log(`U ${uv.u} tempat (ganjil Ardian / genap Natalia)`);
  console.log(`V assigned ${uv.vAssigned} tempat (1–14 Dufi, 15–28 Mukcin)`);
  console.log("XY There(1)/Gina(2), Z Gina(1)/There(2)");
  if (result.missing.length > 0) {
    console.log("missing", result.missing.slice(0, 15));
  }
  console.log("Petugas: unduh ulang tugas di HP.");
});
