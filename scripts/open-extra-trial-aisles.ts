/**
 * Mid-counting: open extra trial lorong without wiping U/V place splits.
 * - Gudang 22 gypsum: 18-A, 18-B, 19-A → Gina (1) / There (2)
 * - Gudang 16: next 5 closed slots → pass 1 only (rotating trial counters)
 *
 *   npx tsx scripts/open-extra-trial-aisles.ts
 *   npx tsx scripts/open-extra-trial-aisles.ts ses-3
 */
import { aisleBoard, saveAisles } from "@/lib/aisles";
import { prisma } from "@/lib/db";
import { applyTrialUvTagSplits } from "@/lib/trial-uv-splits";
import { runSessionScript } from "./session";

const GYPSUM = ["18-A", "18-B", "19-A"] as const;
const G16_OPEN_COUNT = 5;

async function counterId(nama: string) {
  const row = await prisma.user.findFirst({
    where: { role: "counter", nama, retiredAt: null },
    select: { id: true },
  });
  if (!row) {
    throw new Error(`Petugas ${nama} tidak ada.`);
  }
  return row.id;
}

runSessionScript(async (session) => {
  if (session.status !== "draft" && session.status !== "counting") {
    throw new Error(`Sesi ${session.status} tidak bisa diubah.`);
  }

  const ids = {
    Ardian: await counterId("Ardian"),
    Natalia: await counterId("Natalia"),
    Dufi: await counterId("Dufi"),
    Mukcin: await counterId("Mukcin"),
    Gina: await counterId("Gina"),
    There: await counterId("There"),
  };
  const g16Pass1 = [ids.Mukcin, ids.Dufi, ids.Ardian, ids.Natalia, ids.There];

  const board = await aisleBoard(session.id);
  const rows = board.aisles.map((aisle) => ({
    gudang: aisle.gudang,
    aisle: aisle.aisle,
    pass1: aisle.pass1,
    pass2: aisle.pass2,
    crossed: aisle.crossed,
    note: aisle.note,
  }));

  for (const label of GYPSUM) {
    const row = rows.find((item) => item.gudang === 22 && item.aisle === label);
    if (!row) {
      throw new Error(`Lorong ${label} tidak ada di Gudang 22.`);
    }
    row.crossed = false;
    row.pass1 = ids.Gina;
    row.pass2 = ids.There;
    row.note = "";
  }

  const g16Closed = rows
    .filter((row) => row.gudang === 16 && row.crossed)
    .sort((left, right) => left.aisle.localeCompare(right.aisle));
  const g16Open = g16Closed.slice(0, G16_OPEN_COUNT);
  if (g16Open.length < G16_OPEN_COUNT) {
    throw new Error(`Hanya ${g16Open.length} slot G16 tertutup; butuh ${G16_OPEN_COUNT}.`);
  }
  g16Open.forEach((row, index) => {
    row.crossed = false;
    row.pass1 = g16Pass1[index]!;
    row.pass2 = null;
    row.note = "";
  });

  const saved = await saveAisles(session.id, rows);
  if ("error" in saved) {
    throw new Error(saved.error);
  }

  // saveAisles expands U/V aisle-wide; restore trial place splits.
  const uv = await applyTrialUvTagSplits(session.id, ids);

  console.log(`session ${session.id} status=${session.status}`);
  console.log(
    "opened gypsum",
    GYPSUM.map((label) => `${label}: Gina/There`).join(", "),
  );
  console.log(
    "opened G16",
    g16Open.map((row, index) => {
      const nama = Object.entries(ids).find(([, id]) => id === g16Pass1[index])?.[0];
      return `${row.aisle}=${nama}`;
    }),
  );
  console.log("restored U/V splits", uv);
  console.log("Petugas: unduh ulang di HP.");
});
