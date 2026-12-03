import { prisma } from "@/lib/db";
import { floorAisles } from "@/lib/floor-plan";

type PassPair = { pass1: string; pass2: string };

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

/**
 * Trial place-level splits for U/V (overwrites aisle-wide expand from saveAisles):
 * U ganjil → Ardian/Natalia; U genap → Natalia/Ardian
 * V 1–14 → Dufi/Mukcin; V 15–28 → Mukcin/Dufi
 */
export async function applyTrialUvTagSplits(
  sessionId: string,
  ids: { Ardian: string; Natalia: string; Dufi: string; Mukcin: string },
) {
  const catalog = floorAisles();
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
    if (row >= 15 && row <= 28) {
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
      return tagId ? passRows(sessionId, tagId, uWho(label)) : [];
    }),
    ...v.placeLabels.flatMap((label) => {
      const tagId = byNomor.get(label);
      const who = vWho(label);
      return tagId && who ? passRows(sessionId, tagId, who) : [];
    }),
  ];

  await prisma.$transaction(async (tx) => {
    const tagIds = live.map((tag) => tag.id);
    if (tagIds.length > 0) {
      await tx.tagAssignment.deleteMany({ where: { sessionId, tagId: { in: tagIds } } });
    }
    if (expanded.length > 0) {
      await tx.tagAssignment.createMany({ data: expanded });
    }
  });

  return {
    u: u.placeLabels.length,
    vAssigned: v.placeLabels.filter((label) => vWho(label) != null).length,
  };
}
