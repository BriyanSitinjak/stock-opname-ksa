/**
 * Import Excel/CSV into master stock (Daftar Barang).
 *
 *   npx tsx scripts/import-master-stock.ts "/path/to/file.xlsx"
 */
import { readFileSync } from "node:fs";
import { basename, resolve } from "node:path";
import { prisma } from "@/lib/db";
import { commitMaster, readStockBuffer } from "@/lib/import";
import { runScript } from "./session";

runScript(async () => {
  const arg = process.argv[2];
  if (!arg) {
    throw new Error('Pakai: npx tsx scripts/import-master-stock.ts "/path/to/file.xlsx"');
  }
  const path = resolve(arg);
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
  console.log("Selesai. Cek menu Daftar Barang.");
});
