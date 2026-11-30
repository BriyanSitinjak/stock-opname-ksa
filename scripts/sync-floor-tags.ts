/**
 *   npx tsx scripts/sync-floor-tags.ts
 */
import { prisma } from "@/lib/db";
import { syncFloorTags } from "@/lib/sync-floor-tags";
import { loadEnv } from "./load-env";

async function main() {
  loadEnv();
  console.log(await syncFloorTags());
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
