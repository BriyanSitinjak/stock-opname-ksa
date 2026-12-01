/**
 * Import Excel/CSV into master stock (Daftar Barang), then copy into the
 * latest session snapshot so phone Unduh ("Daftar barang diunduh") sees it.
 *
 *   npx tsx scripts/import-master-stock.ts "/path/to/file.xlsx"
 *   npx tsx scripts/import-master-stock.ts "/path/to/file.xlsx" ses-3
 */
import { readFileSync } from "node:fs";
import { basename, resolve } from "node:path";
import { prisma } from "@/lib/db";
import { commitMaster, readStockBuffer } from "@/lib/import";
import { copyMasterToSnapshot } from "@/lib/master-stock";
import { resolveSession, runScript } from "./session";

runScript(async () => {
  const fileArg = process.argv[2];
  if (!fileArg) {
    throw new Error('Pakai: npx tsx scripts/import-master-stock.ts "/path/to/file.xlsx" [ses-id]');
  }
  const path = resolve(fileArg);
  const filename = basename(path);
  const bytes = readFileSync(path);
  console.log(`File: ${filename} (${bytes.length} bytes)`);

  const result = await readStockBuffer(filename, bytes, { brands: [], groups: [] });
  if ("error" in result) {
    throw new Error(`${result.error.code}: ${result.error.message}`);
  }

  console.log("preview", result.preview);
  console.log("master sebelum", await prisma.masterItem.count());
  await commitMaster(result.items);
  console.log("master sesudah", await prisma.masterItem.count());

  // /prepare reads snapshot_items, not master_items.
  const session = await resolveSession(process.argv[3]);
  await prisma.snapshotItem.deleteMany({ where: { sessionId: session.id } });
  await copyMasterToSnapshot(session.id);
  const snapshot = await prisma.snapshotItem.count({ where: { sessionId: session.id } });
  console.log(`snapshot ${session.id} (${session.status}): ${snapshot} item`);
  console.log("Selesai. Cek Daftar Barang; petugas unduh ulang di HP.");
});
