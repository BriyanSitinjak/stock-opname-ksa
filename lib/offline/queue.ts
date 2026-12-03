import { openDB, type DBSchema, type IDBPDatabase } from "idb";

export type Kondisi = "baik" | "rusak" | "kadaluarsa";

export type CountRow = {
  client_row_id: string;
  tag_id: string;
  pass: number;
  snapshot_item_id: string;
  qty: string;
  qty_note: string | null;
  nomor_kartu?: string | null;
  kondisi: Kondisi;
  client_created_at: string;
};

export type SubmissionRow = {
  client_row_id: string;
  tag_id: string;
  pass: number;
  is_empty: boolean;
  nomor_kartu?: string | null;
  client_created_at: string;
};

export type UnknownRow = {
  client_row_id: string;
  tag_id: string;
  pass: number;
  kode_input: string | null;
  nama_input: string | null;
  qty: string;
  kondisi: Kondisi;
  client_created_at: string;
  /** Set after successful sync so the row stays visible but leaves the pending queue. */
  synced?: boolean;
};

export type TagProgressRow = {
  tag_id: string;
  pass: number;
  user_id: string;
  user_nama: string;
  nomor_kartu: string | null;
  is_empty: boolean;
};

export type PreparePayload = {
  session: { id: string; nama: string; periode: string; status: string };
  counter: { id: string; nama: string };
  scope: { brands: string[]; groups: string[] };
  items: {
    id: string;
    kode_barang: string;
    barcode_4: string | null;
    nama_barang: string;
    nama_brand: string | null;
    nama_group: string | null;
    uom: string | null;
  }[];
  denah: { lokasi: string; tags: { id: string; nomor: string; weight: number }[] }[];
  crosses?: { aisle: string; note: string }[];
  /** Server-side lorong closures (after sync) for shared denah initials. */
  tag_progress?: TagProgressRow[];
  /** Unknown items for this counter's assigned tags (incl. pass-1 unknowns on pass-2 tags). */
  unknowns?: UnknownRow[];
  assignments: {
    tag_id: string;
    pass: number;
    /** Hitung ke-1 rows for this tag — Hitung ke-2 reviews these. */
    pass1?: {
      snapshot_item_id: string;
      barcode_4: string | null;
      nama_barang: string;
      qty_1: string;
    }[];
    pass1_nomor_kartu?: string | null;
    /** Nama petugas Hitung ke-1 for this tag — shown before Pass-2 adds stock. */
    pass1_counter_nama?: string;
    compare?: {
      snapshot_item_id: string;
      barcode_4: string | null;
      nama_barang: string;
      qty_1: string | null;
      qty_2: string | null;
    }[];
  }[];
};

export type LocalLine = {
  key: string;
  tag_id: string;
  pass: number;
  snapshot_item_id: string;
  barcode_4: string | null;
  nama_barang: string;
  qty: string;
  kondisi: Kondisi;
  qty_note: string | null;
  nomor_kartu?: string | null;
  /** Hitung ke-2 only: agreed with pass 1, or revised qty/nama. */
  review_status?: "sesuai" | "revisi";
  /** When pass 2 swaps catalog item, links back to the pass-1 row under review. */
  pass1_snapshot_item_id?: string | null;
};

interface QueueSchema extends DBSchema {
  counts: { key: string; value: CountRow };
  submissions: { key: string; value: SubmissionRow };
  unknowns: { key: string; value: UnknownRow };
  prepare: { key: string; value: PreparePayload };
  lines: { key: string; value: LocalLine };
}

let dbPromise: Promise<IDBPDatabase<QueueSchema>> | null = null;

function db() {
  if (!dbPromise) {
    dbPromise = openDB<QueueSchema>("stock-opname-queue", 2, {
      upgrade(database) {
        if (!database.objectStoreNames.contains("counts")) {
          database.createObjectStore("counts", { keyPath: "client_row_id" });
        }
        if (!database.objectStoreNames.contains("submissions")) {
          database.createObjectStore("submissions", { keyPath: "client_row_id" });
        }
        if (!database.objectStoreNames.contains("unknowns")) {
          database.createObjectStore("unknowns", { keyPath: "client_row_id" });
        }
        if (!database.objectStoreNames.contains("prepare")) {
          database.createObjectStore("prepare");
        }
        if (!database.objectStoreNames.contains("lines")) {
          database.createObjectStore("lines", { keyPath: "key" });
        }
      },
    });
  }
  return dbPromise;
}

export function newClientRowId(): string {
  return crypto.randomUUID();
}

export function newDeviceId(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export async function enqueueCount(row: CountRow): Promise<void> {
  await (await db()).put("counts", row);
}

export async function enqueueSubmission(row: SubmissionRow): Promise<void> {
  await (await db()).put("submissions", row);
}

export async function enqueueUnknown(row: UnknownRow): Promise<void> {
  await (await db()).put("unknowns", row);
}

export async function snapshotQueue() {
  const database = await db();
  return {
    counts: await database.getAll("counts"),
    submissions: await database.getAll("submissions"),
    unknowns: await database.getAll("unknowns"),
  };
}

type QueueSnapshot = Awaited<ReturnType<typeof snapshotQueue>>;

/** Unsynced barang + tidak dikenal. Lorong Selesai/Kosong counted separately. */
function itemsInQueue(queue: QueueSnapshot): number {
  return queue.counts.length + queue.unknowns.filter((row) => !row.synced).length;
}

export function queueSize(queue: QueueSnapshot): number {
  return itemsInQueue(queue) + queue.submissions.length;
}

/** Unknowns still waiting to upload (excludes rows already accepted by sync). */
export function pendingUnknowns(queue: QueueSnapshot): UnknownRow[] {
  return queue.unknowns.filter((row) => !row.synced);
}

export async function pendingBreakdown(): Promise<{
  items: number;
  closures: number;
  total: number;
}> {
  const database = await db();
  const unknowns = await database.getAll("unknowns");
  const items =
    (await database.count("counts")) + unknowns.filter((row) => !row.synced).length;
  const closures = await database.count("submissions");
  return { items, closures, total: items + closures };
}

export async function pendingCount(): Promise<number> {
  return (await pendingBreakdown()).total;
}

export async function removeAccepted(ids: string[]): Promise<void> {
  const database = await db();
  const tx = database.transaction(["counts", "submissions", "unknowns"], "readwrite");
  for (const id of ids) {
    await tx.objectStore("counts").delete(id);
    await tx.objectStore("submissions").delete(id);
    const unknown = await tx.objectStore("unknowns").get(id);
    if (unknown) {
      // Keep on device so the list still shows after kirim; do not count as pending.
      await tx.objectStore("unknowns").put({ ...unknown, synced: true });
    }
  }
  await tx.done;
}

/** Merge local queue + prepare unknowns for one tag/pass (local wins on same client_row_id). */
export function unknownsForTagPass(
  local: UnknownRow[],
  server: UnknownRow[] | undefined,
  tagId: string,
  pass: number,
): UnknownRow[] {
  const map = new Map<string, UnknownRow>();
  for (const row of server ?? []) {
    if (row.tag_id === tagId && row.pass === pass) {
      map.set(row.client_row_id, { ...row, synced: true });
    }
  }
  for (const row of local) {
    if (row.tag_id === tagId && row.pass === pass) {
      map.set(row.client_row_id, row);
    }
  }
  return [...map.values()].sort((left, right) =>
    left.client_created_at.localeCompare(right.client_created_at),
  );
}

export async function savePrepare(payload: PreparePayload): Promise<void> {
  await (await db()).put("prepare", payload, "current");
}

export async function loadPrepare(): Promise<PreparePayload | undefined> {
  return (await db()).get("prepare", "current");
}

export async function clearPrepare(): Promise<void> {
  await (await db()).delete("prepare", "current");
}

export function lineKey(tagId: string, pass: number, itemId: string, kondisi: Kondisi): string {
  return `${tagId}|${pass}|${itemId}|${kondisi}`;
}

export async function upsertLine(line: LocalLine): Promise<void> {
  await (await db()).put("lines", line);
}

export async function allLines(): Promise<LocalLine[]> {
  return (await db()).getAll("lines");
}

export async function linesForTag(tagId: string, pass: number): Promise<LocalLine[]> {
  const all = await (await db()).getAll("lines");
  return all.filter((line) => line.tag_id === tagId && line.pass === pass);
}

export async function getLine(key: string): Promise<LocalLine | undefined> {
  return (await db()).get("lines", key);
}
