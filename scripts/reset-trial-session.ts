/**
 * Full wipe so trial can start again and re-import Excel:
 * - delete counts / tag_submissions / unknown_items / devices
 * - delete session_tags pin, snapshot_items, import_rows
 * - delete approvals for the session
 * - set session status back to draft
 *
 * Keeps: aisle tasks, tag assignments, petugas names (re-run apply-trial-assignments after).
 *
 *   npx tsx scripts/reset-trial-session.ts
 *   npx tsx scripts/reset-trial-session.ts ses-3
 */
import { prisma } from "@/lib/db";
import { runSessionScript } from "./session";

runSessionScript(async (session) => {
  const [counts, submissions, unknowns, devices, sessionTags, snapshot, importRows, assignments] =
    await Promise.all([
      prisma.count.count({ where: { sessionId: session.id } }),
      prisma.tagSubmission.count({ where: { sessionId: session.id } }),
      prisma.unknownItem.count({ where: { sessionId: session.id } }),
      prisma.userDevice.count({ where: { sessionId: session.id } }),
      prisma.sessionTag.count({ where: { sessionId: session.id } }),
      prisma.snapshotItem.count({ where: { sessionId: session.id } }),
      prisma.importRow.count({ where: { sessionId: session.id } }),
      prisma.tagAssignment.count({ where: { sessionId: session.id } }),
    ]);
  console.log(`Full reset: ${session.id} (${session.nama})`);
  console.log("before", {
    status: session.status,
    counts,
    submissions,
    unknowns,
    devices,
    sessionTags,
    snapshot,
    importRows,
    assignments,
  });

  const result = await prisma.$transaction(async (tx) => {
    // Counts reference snapshot_items — delete counts first.
    const deletedCounts = await tx.count.deleteMany({ where: { sessionId: session.id } });
    const deletedSubs = await tx.tagSubmission.deleteMany({ where: { sessionId: session.id } });
    const deletedUnknowns = await tx.unknownItem.deleteMany({ where: { sessionId: session.id } });
    const deletedDevices = await tx.userDevice.deleteMany({ where: { sessionId: session.id } });
    const deletedPins = await tx.sessionTag.deleteMany({ where: { sessionId: session.id } });
    const deletedSnapshot = await tx.snapshotItem.deleteMany({ where: { sessionId: session.id } });
    const deletedImports = await tx.importRow.deleteMany({ where: { sessionId: session.id } });
    const deletedApprovals = await tx.approval.deleteMany({ where: { sessionId: session.id } });
    await tx.opnameSession.update({
      where: { id: session.id },
      data: { status: "draft" },
    });
    return {
      counts: deletedCounts.count,
      submissions: deletedSubs.count,
      unknowns: deletedUnknowns.count,
      devices: deletedDevices.count,
      sessionTags: deletedPins.count,
      snapshot: deletedSnapshot.count,
      importRows: deletedImports.count,
      approvals: deletedApprovals.count,
    };
  });

  console.log("deleted", result);
  console.log("status → draft");
  console.log("kept tag assignments", assignments);
  console.log(
    "Selesai. Impor Excel stok terbaru di sesi draft, lalu buka sesi lagi. Petugas unduh ulang di HP.",
  );
});
