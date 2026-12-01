/**
 * Empty Daftar Barang (master_items) before a fresh Excel import.
 *
 *   npx tsx scripts/clear-master-stock.ts
 */
import { prisma } from "@/lib/db";
import { runScript } from "./session";

runScript(async () => {
  const before = await prisma.masterItem.count();
  const deleted = await prisma.masterItem.deleteMany();
  console.log({ before, deleted: deleted.count, after: before - deleted.count });
});
