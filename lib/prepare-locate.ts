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

/** Free-text slots (Gudang 16) from the counter's downloaded assignments. */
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

/** Free-text assignments grouped for the slot picker (Gudang 16 only). */
export function groupedFreeTextAssignments(
  prepare: PreparePayload | null | undefined,
): [string, FreeTextAssignment[]][] {
  const slots = freeTextAssignments(prepare);
  return slots.length > 0 ? [["Gudang 16", slots]] : [];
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
