/**
 * Trial wipe for one opname session:
 * - delete sent counts / tag_submissions / unknown_items
 * - remove all phone bindings
 *
 * Keeps: snapshot, session_tags, assignments, aisle tasks, petugas master names.
 *
 *   npx tsx scripts/reset-trial-session.ts
 *   npx tsx scripts/reset-trial-session.ts ses-3
 */
import { prisma } from "@/lib/db";
import { loadEnv } from "./load-env";

async function main() {
  loadEnv();
  const argId = process.argv[2];
  const session =
    (argId ? await prisma.opnameSession.findUnique({ where: { id: argId } }) : null) ??
    (await prisma.opnameSession.findFirst({ orderBy: { createdAt: "desc" } }));
  if (!session) {
    throw new Error("Tidak ada sesi.");
  }

  const before = {
    counts: await prisma.count.count({ where: { sessionId: session.id } }),
    submissions: await prisma.tagSubmission.count({ where: { sessionId: session.id } }),
    unknowns: await prisma.unknownItem.count({ where: { sessionId: session.id } }),
    devices: await prisma.userDevice.count({ where: { sessionId: session.id } }),
    assignments: await prisma.tagAssignment.count({ where: { sessionId: session.id } }),
  };
  console.log(`Reset trial: ${session.id} (${session.nama}, status=${session.status})`);
  console.log("before", before);

  const result = await prisma.$transaction(async (tx) => {
    const counts = await tx.count.deleteMany({ where: { sessionId: session.id } });
    const submissions = await tx.tagSubmission.deleteMany({ where: { sessionId: session.id } });
    const unknowns = await tx.unknownItem.deleteMany({ where: { sessionId: session.id } });
    const devices = await tx.userDevice.deleteMany({ where: { sessionId: session.id } });
    return {
      counts: counts.count,
      submissions: submissions.count,
      unknowns: unknowns.count,
      devices: devices.count,
    };
  });

  console.log("deleted", result);
  console.log("kept assignments", before.assignments);
  console.log(
    "Selesai. Di setiap HP petugas: buka ulang Layar Hitung, pilih nama lagi, lalu Unduh ulang.",
  );
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
