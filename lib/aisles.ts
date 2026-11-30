import { prisma } from "@/lib/db";
import { whenRelationMissing } from "@/lib/db-errors";
import { aislePass2Optional, floorAisles, type FloorAisleRef } from "@/lib/floor-plan";
import {
  aisleKey,
  aislePassKey,
  missingAisleTasks,
  samePersonOnAisle,
  type AisleCross,
  type AisleSlot,
  type AisleTask,
} from "@/lib/aisle-rules";

/** Catalog slots for missing-assignment checks (Gudang 16 pass-2 optional). */
export function floorAisleSlots(): AisleSlot[] {
  return floorAisles().map((aisle) => ({
    gudang: aisle.gudang,
    aisle: aisle.aisle,
    label: aisle.label,
    pass2Optional: aislePass2Optional(aisle.gudang),
  }));
}

export type SavedAisle = FloorAisleRef & {
  pass1: string | null;
  pass2: string | null;
  crossed: boolean;
  note: string;
};

function blankAisles(catalog: FloorAisleRef[]): SavedAisle[] {
  return catalog.map((aisle) => ({ ...aisle, pass1: null, pass2: null, crossed: false, note: "" }));
}

export async function aisleBoard(sessionId: string): Promise<{ ready: boolean; aisles: SavedAisle[] }> {
  const catalog = floorAisles();
  return whenRelationMissing<{ ready: boolean; aisles: SavedAisle[] }>(async () => {
    const [tasks, marks] = await Promise.all([
      prisma.aisleAssignment.findMany({ where: { sessionId } }),
      prisma.aisleMark.findMany({ where: { sessionId } }),
    ]);
    const taskKey = new Map(tasks.map((row) => [aislePassKey(row.gudang, row.aisle, row.pass), row.userId]));
    const markKey = new Map(marks.map((row) => [aisleKey(row.gudang, row.aisle), row.note]));
    return {
      ready: true,
      aisles: catalog.map((aisle) => ({
        ...aisle,
        pass1: taskKey.get(aislePassKey(aisle.gudang, aisle.aisle, 1)) ?? null,
        pass2: taskKey.get(aislePassKey(aisle.gudang, aisle.aisle, 2)) ?? null,
        crossed: markKey.has(aisleKey(aisle.gudang, aisle.aisle)),
        note: markKey.get(aisleKey(aisle.gudang, aisle.aisle)) ?? "",
      })),
    };
  }, { ready: false, aisles: blankAisles(catalog) });
}

export async function saveAisles(
  sessionId: string,
  rows: Array<{ gudang: number; aisle: string; pass1: string | null; pass2: string | null; crossed: boolean; note: string }>,
): Promise<{ error: string } | { missing: string[] }> {
  const catalog = new Map(floorAisles().map((aisle) => [aisleKey(aisle.gudang, aisle.aisle), aisle]));
  const tasks: AisleTask[] = [];
  const crosses: AisleCross[] = [];
  for (const row of rows) {
    const known = catalog.get(aisleKey(row.gudang, row.aisle));
    if (!known) {
      return { error: "Ada lorong yang tidak ada di denah." };
    }
    if (row.crossed) {
      crosses.push({ gudang: row.gudang, aisle: row.aisle, note: row.note.trim() });
      continue;
    }
    if (row.pass1) {
      tasks.push({ gudang: row.gudang, aisle: row.aisle, pass: 1, userId: row.pass1 });
    }
    if (row.pass2) {
      tasks.push({ gudang: row.gudang, aisle: row.aisle, pass: 2, userId: row.pass2 });
    }
  }
  const same = samePersonOnAisle(tasks);
  if (same) {
    return { error: same };
  }
  const labels = new Map<string, string>();
  for (const aisle of catalog.values()) {
    for (const label of aisle.placeLabels) {
      labels.set(label, aisleKey(aisle.gudang, aisle.aisle));
    }
  }
  const saved = await whenRelationMissing(async () => {
    await prisma.$transaction(async (tx) => {
      await tx.aisleAssignment.deleteMany({ where: { sessionId } });
      await tx.aisleMark.deleteMany({ where: { sessionId } });
      if (tasks.length > 0) {
        await tx.aisleAssignment.createMany({
          data: tasks.map((task) => ({
            sessionId,
            gudang: task.gudang,
            aisle: task.aisle,
            pass: task.pass,
            userId: task.userId,
          })),
        });
      }
      if (crosses.length > 0) {
        await tx.aisleMark.createMany({
          data: crosses.map((mark) => ({
            sessionId,
            gudang: mark.gudang,
            aisle: mark.aisle,
            note: mark.note,
          })),
        });
      }
      const live = await tx.tag.findMany({
        where: { retiredAt: null, lokasi: { retiredAt: null, gudang: { retiredAt: null } } },
        select: { id: true, nomor: true },
      });
      const floorTagIds = live.filter((tag) => labels.has(tag.nomor)).map((tag) => tag.id);
      if (floorTagIds.length > 0) {
        await tx.tagAssignment.deleteMany({ where: { sessionId, tagId: { in: floorTagIds } } });
        const byNomor = new Map(live.map((tag) => [tag.nomor, tag.id]));
        const expanded: { sessionId: string; tagId: string; pass: number; userId: string }[] = [];
        for (const task of tasks) {
          const aisle = catalog.get(aisleKey(task.gudang, task.aisle));
          if (!aisle) {
            continue;
          }
          for (const label of aisle.placeLabels) {
            const tagId = byNomor.get(label);
            if (tagId) {
              expanded.push({ sessionId, tagId, pass: task.pass, userId: task.userId });
            }
          }
        }
        if (expanded.length > 0) {
          await tx.tagAssignment.createMany({ data: expanded });
        }
      }
    });
    return true;
  }, false);
  if (!saved) {
    return { error: "Tabel lorong belum ada di database." };
  }
  return { missing: missingAisleTasks(floorAisleSlots(), tasks, crosses) };
}

export async function aisleCrosses(sessionId: string): Promise<{ aisle: string; note: string }[]> {
  return whenRelationMissing(async () => {
    const marks = await prisma.aisleMark.findMany({ where: { sessionId } });
    const byAisle = new Map(floorAisles().map((aisle) => [aisleKey(aisle.gudang, aisle.aisle), aisle.label]));
    return marks.map((mark) => ({
      aisle: byAisle.get(aisleKey(mark.gudang, mark.aisle)) ?? mark.aisle,
      note: mark.note,
    }));
  }, []);
}
