import { isFreeTextTagNomor } from "@/lib/floor-plan";
import type { PreparePayload } from "@/lib/offline/queue";

export type LocatedPrepareTag = {
  id: string;
  nomor: string;
  weight: number;
  lokasi: string;
};

export type FreeTextAssignment = {
  id: string;
  nomor: string;
  lokasi: string;
  pass: number;
};

/** Free-text slots (G16 / training U / V) from the counter's downloaded assignments. */
export function freeTextAssignments(prepare: PreparePayload | null | undefined): FreeTextAssignment[] {
  if (!prepare) {
    return [];
  }
  return prepare.assignments.flatMap((assignment) => {
    const tag = locatePrepareTagById(prepare, assignment.tag_id);
    if (!tag || !isFreeTextTagNomor(tag.nomor)) {
      return [];
    }
    return [{ id: tag.id, nomor: tag.nomor, lokasi: tag.lokasi, pass: assignment.pass }];
  });
}

export function hasRackAssignments(prepare: PreparePayload | null | undefined): boolean {
  if (!prepare) {
    return false;
  }
  return prepare.assignments.some((assignment) => {
    const tag = locatePrepareTagById(prepare, assignment.tag_id);
    return Boolean(tag && !isFreeTextTagNomor(tag.nomor));
  });
}

export function freeTextGroupTitle(nomor: string): string {
  if (nomor.startsWith("Pretelan") || nomor.startsWith("U-")) {
    return "Lorong U";
  }
  if (nomor.startsWith("V-")) {
    return "Lorong V";
  }
  if (nomor.startsWith("G16-")) {
    return "Gudang 16";
  }
  return nomor.split("-")[0] ?? "Lain";
}

/** Free-text assignments grouped for the slot picker screen. */
export function groupedFreeTextAssignments(
  prepare: PreparePayload | null | undefined,
): [string, FreeTextAssignment[]][] {
  const groups = new Map<string, FreeTextAssignment[]>();
  for (const slot of freeTextAssignments(prepare)) {
    const title = freeTextGroupTitle(slot.nomor);
    const list = groups.get(title) ?? [];
    list.push(slot);
    groups.set(title, list);
  }
  return [...groups.entries()];
}

export function locatePrepareTag(
  prepare: PreparePayload,
  match: (tag: { id: string; nomor: string }) => boolean,
): LocatedPrepareTag | null {
  for (const lokasi of prepare.denah) {
    const tag = lokasi.tags.find(match);
    if (tag) {
      return { ...tag, lokasi: lokasi.lokasi };
    }
  }
  return null;
}

export function locatePrepareTagByNomor(prepare: PreparePayload, nomor: string) {
  return locatePrepareTag(prepare, (tag) => tag.nomor === nomor);
}

export function locatePrepareTagById(prepare: PreparePayload, tagId: string) {
  return locatePrepareTag(prepare, (tag) => tag.id === tagId);
}

export function latestAssignment(prepare: PreparePayload, tagId: string, pass?: number) {
  const mine = prepare.assignments.filter((row) => row.tag_id === tagId);
  if (pass != null) {
    return mine.find((row) => row.pass === pass) ?? null;
  }
  return [...mine].sort((left, right) => right.pass - left.pass)[0] ?? null;
}
