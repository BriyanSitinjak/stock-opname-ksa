/**
 *   npx tsx scripts/sync-floor-tags.ts
 */
import { syncFloorTags } from "@/lib/sync-floor-tags";
import { runScript } from "./session";

runScript(async () => {
  console.log(await syncFloorTags());
});
