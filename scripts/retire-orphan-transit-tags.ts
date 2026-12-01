/**
 * Retire legacy TRANSIT-* tags (wrong casing / padding) that are not floor places
 * and block Buka sesi because they sit outside aisle assignment.
 *
 *   npx tsx scripts/retire-orphan-transit-tags.ts
 */
import { prisma } from "@/lib/db";
import { isFloorPlace } from "@/lib/floor-plan";
import { runScript } from "./session";

runScript(async () => {
  const candidates = await prisma.tag.findMany({
    where: { nomor: { startsWith: "TRANSIT-" }, retiredAt: null },
    select: { id: true, nomor: true },
    orderBy: { nomor: "asc" },
  });
  const orphans = candidates.filter((tag) => !isFloorPlace(tag.nomor));
  console.log(
    "orphans",
    orphans.map((tag) => tag.nomor),
  );
  if (orphans.length === 0) {
    console.log("Tidak ada tag TRANSIT orphan.");
    return;
  }
  const result = await prisma.tag.updateMany({
    where: { id: { in: orphans.map((tag) => tag.id) } },
    data: { retiredAt: new Date() },
  });
  console.log("retired", result.count);
});
