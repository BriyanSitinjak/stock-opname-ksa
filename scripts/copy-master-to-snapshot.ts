/**
 * Copy master stock into the session snapshot so phone /prepare can unduh barang.
 *
 *   npx tsx scripts/copy-master-to-snapshot.ts
 *   npx tsx scripts/copy-master-to-snapshot.ts ses-3
 */
import { prisma } from "@/lib/db";
import { copyMasterToSnapshot } from "@/lib/master-stock";
import { runSessionScript } from "./session";

runSessionScript(async (session) => {
  const master = await prisma.masterItem.count();
  const before = await prisma.snapshotItem.count({ where: { sessionId: session.id } });
  console.log(`session ${session.id} status=${session.status}`);
  console.log({ master, snapshot_before: before });
  if (master === 0) {
    throw new Error("Master kosong. Impor Excel dulu.");
  }
  const written = await copyMasterToSnapshot(session.id);
  const after = await prisma.snapshotItem.count({ where: { sessionId: session.id } });
  console.log({ copy_raw_result: written, snapshot_after: after });
  console.log("Selesai. Petugas unduh ulang di HP.");
});
