/**
 * Inspect latest session (or ses-id arg): counts, devices, counters, G16, sample aisles.
 *
 *   npx tsx scripts/inspect-session.ts
 *   npx tsx scripts/inspect-session.ts ses-3
 */
import { prisma } from "@/lib/db";
import { floorAisles } from "@/lib/floor-plan";
import { loadEnv } from "./load-env";

async function main() {
  loadEnv();
  const argId = process.argv[2];
  const sessions = await prisma.opnameSession.findMany({
    orderBy: { createdAt: "desc" },
    select: { id: true, nama: true, periode: true, status: true },
  });
  console.log("sessions", sessions.length);
  const focus =
    (argId ? sessions.find((row) => row.id === argId) : null) ?? sessions[0] ?? null;
  if (!focus) {
    throw new Error("Tidak ada sesi.");
  }

  const [devices, liveDevices, assigns, counts, subs, unknowns] = await Promise.all([
    prisma.userDevice.count({ where: { sessionId: focus.id } }),
    prisma.userDevice.count({ where: { sessionId: focus.id, releasedAt: null } }),
    prisma.tagAssignment.count({ where: { sessionId: focus.id } }),
    prisma.count.count({ where: { sessionId: focus.id } }),
    prisma.tagSubmission.count({ where: { sessionId: focus.id } }),
    prisma.unknownItem.count({ where: { sessionId: focus.id } }),
  ]);
  console.log({
    id: focus.id,
    nama: focus.nama,
    status: focus.status,
    devices,
    liveDevices,
    assigns,
    counts,
    subs,
    unknowns,
  });

  const counters = await prisma.user.findMany({
    where: { role: "counter" },
    select: { id: true, nama: true, retiredAt: true },
    orderBy: { nama: "asc" },
  });
  console.log(
    "counters",
    counters.map((row) => `${row.nama}${row.retiredAt ? " (retired)" : ""}`),
  );

  const g16 = await prisma.tag.findMany({
    where: { nomor: { startsWith: "G16-" }, retiredAt: null },
    select: { nomor: true },
    orderBy: { nomor: "asc" },
  });
  const g16Assigns = await prisma.tagAssignment.findMany({
    where: { sessionId: focus.id, tag: { nomor: { startsWith: "G16-" } } },
    include: { tag: { select: { nomor: true } }, user: { select: { nama: true } } },
  });
  console.log("G16 tags", g16.map((row) => row.nomor).join(", ") || "(none)");
  console.log(
    "G16 assigns",
    g16Assigns.map((row) => `${row.tag.nomor} p${row.pass} ${row.user.nama}`),
  );

  for (const gudang of [21, 22]) {
    const aisles = floorAisles().filter((row) => row.gudang === gudang);
    console.log(
      `gudang ${gudang}`,
      aisles.map((row) => `${row.aisle}(${row.placeLabels.length})`).join(" "),
    );
  }
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
