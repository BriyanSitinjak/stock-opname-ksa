/**
 * Empty Daftar Barang (master_items) before a fresh Excel import.
 *
 *   npx tsx scripts/clear-master-stock.ts
 */
import { prisma } from "@/lib/db";
import { loadEnv } from "./load-env";

async function main() {
  loadEnv();
  const before = await prisma.masterItem.count();
  const deleted = await prisma.masterItem.deleteMany();
  const after = await prisma.masterItem.count();
  console.log({ before, deleted: deleted.count, after });
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
