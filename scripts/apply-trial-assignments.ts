/**
 * Trial setup:
 * - keep/create only these counters: Dufi, Mukcin, Ardian, Natalia, There, Gina
 * - retire every other counter
 * - assign:
 *     U  = Dufi (1), Mukcin (2)
 *     V  = Ardian (1), Natalia (2)
 *     X+Y = There (1)
 *     Z  = Gina (1)
 * - mark all other lorong as crossed (di luar trial)
 *
 *   npx tsx scripts/apply-trial-assignments.ts
 */
import { prisma } from "@/lib/db";
import { floorAisles } from "@/lib/floor-plan";
import { saveAisles } from "@/lib/aisles";
import { loadEnv } from "./load-env";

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

async function main() {
  loadEnv();
  const session = await prisma.opnameSession.findFirst({ orderBy: { createdAt: "desc" } });
  if (!session) {
    throw new Error("Tidak ada sesi.");
  }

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
    "22:X": { pass1: ids.There, pass2: null },
    "22:Y": { pass1: ids.There, pass2: null },
    "22:Z": { pass1: ids.Gina, pass2: null },
  };

  const rows = floorAisles().map((aisle) => {
    const key = `${aisle.gudang}:${aisle.aisle}`;
    const trial = trialPass[key];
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

  const active = await prisma.user.findMany({
    where: { role: "counter", retiredAt: null },
    select: { nama: true },
    orderBy: { nama: "asc" },
  });
  const assignCount = await prisma.tagAssignment.count({ where: { sessionId: session.id } });

  console.log(`session ${session.id}`);
  console.log("retired counters", retired.count);
  console.log(
    "active counters",
    active.map((row) => row.nama).join(", "),
  );
  console.log("ids", ids);
  console.log("tag assignments", assignCount);
  if (result.missing.length > 0) {
    console.log("missing (pass2 kosong di X/Y/Z diharapkan)", result.missing.slice(0, 10));
  }
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
