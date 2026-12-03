/**
 * Backfill V-24..V-28 paper notes (binloks were unassigned on trial day).
 * Creates agreeing pass-1/pass-2 submissions + counts so rows enter selisih sistem.
 *
 *   npx tsx scripts/backfill-v24-v28-notes.ts
 *   npx tsx scripts/backfill-v24-v28-notes.ts ses-3
 */
import { randomUUID } from "node:crypto";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { runSessionScript } from "./session";

type Line = {
  tagNomor: string;
  nomorKartu: string;
  kodeBarang: string;
  qty: string;
  note: string;
};

const LINES: Line[] = [
  {
    tagNomor: "V-24-A",
    nomorKartu: "74070",
    kodeBarang: "SRRY0101PC00SB38",
    qty: "14",
    note: "catatan manual: SB38 qty 14",
  },
  {
    tagNomor: "V-24-B",
    nomorKartu: "74071",
    kodeBarang: "RNVXYBC01CH",
    qty: "494",
    note: "catatan manual: RNV REGIN 2-WAY BIBCOCK CHROME qty 494",
  },
  {
    tagNomor: "V-25-A",
    nomorKartu: "74072",
    kodeBarang: "RNVXYDST01CH",
    qty: "494",
    note: "catatan manual: RNV REGIN DECK SINK TAP FLEX CHROME qty 494",
  },
  {
    tagNomor: "V-25-B",
    nomorKartu: "74073",
    kodeBarang: "RNVXYLWT01CH",
    qty: "474",
    note: "catatan manual: RNV REGIN LONG WALL TAP CHROME qty 474",
  },
  {
    tagNomor: "V-26-A",
    nomorKartu: "74074",
    kodeBarang: "RNVXYPTRAPCH",
    qty: "493",
    note: "catatan manual: RNV LAVATORY P TRAP CHROME qty 493",
  },
  {
    tagNomor: "V-26-B",
    nomorKartu: "74075",
    kodeBarang: "RNVXYWST01CH",
    qty: "444",
    note: "catatan manual: RNV REGIN WALL SINK TAP CHROME qty 444 → WALL SINK TAP FLEX",
  },
  {
    tagNomor: "V-27-A",
    nomorKartu: "74076",
    kodeBarang: "RNVXYBT01CH",
    qty: "443",
    note: "catatan manual: RNV REGIN BASIN TAP CHROME qty 443",
  },
  {
    tagNomor: "V-28-A",
    nomorKartu: "74077",
    kodeBarang: "SRRY0101DSCON003",
    qty: "10",
    note: "catatan manual: NOVA CONTEMPO qty 10 → KITCHEN SINK CONTEMPO NOVA",
  },
];

/** Devices used by Mukcin (p1) / Dufi (p2) during the trial. */
const DEVICE_P1 = "fb6ef61f0767144efadefc31d55fa740";
const DEVICE_P2 = "9905a99cacefad671b87abacd8745c23";

runSessionScript(async (session) => {
  if (session.status !== "counting" && session.status !== "review") {
    throw new Error(`Session ${session.id} status=${session.status}; need counting or review.`);
  }

  const mukcin = await prisma.user.findFirst({
    where: { nama: "Mukcin", role: "counter", retiredAt: null },
    select: { id: true },
  });
  const dufi = await prisma.user.findFirst({
    where: { nama: "Dufi", role: "counter", retiredAt: null },
    select: { id: true },
  });
  if (!mukcin || !dufi) {
    throw new Error("Mukcin/Dufi counter missing.");
  }

  const base = Date.now();
  let n = 0;

  for (const line of LINES) {
    const tag = await prisma.tag.findFirst({
      where: { nomor: line.tagNomor, retiredAt: null },
      select: { id: true, nomor: true },
    });
    if (!tag) {
      throw new Error(`Tag missing: ${line.tagNomor}`);
    }

    const existingSub = await prisma.tagSubmission.count({
      where: { sessionId: session.id, tagId: tag.id },
    });
    if (existingSub > 0) {
      throw new Error(`${tag.nomor} already has submissions; refuse blind backfill.`);
    }

    const cardUsed = await prisma.tagSubmission.findFirst({
      where: { sessionId: session.id, nomorKartu: line.nomorKartu },
      select: { tagId: true },
    });
    if (cardUsed) {
      throw new Error(`Nomor kartu ${line.nomorKartu} already used.`);
    }

    const item = await prisma.snapshotItem.findFirst({
      where: { sessionId: session.id, kodeBarang: line.kodeBarang },
      select: { id: true, kodeBarang: true, namaBarang: true },
    });
    if (!item) {
      throw new Error(`Snapshot item missing: ${line.kodeBarang}`);
    }

    const passes: { pass: 1 | 2; userId: string; deviceId: string }[] = [
      { pass: 1, userId: mukcin.id, deviceId: DEVICE_P1 },
      { pass: 2, userId: dufi.id, deviceId: DEVICE_P2 },
    ];

    for (const who of passes) {
      const clientCreatedAt = new Date(base + n * 1000);
      n += 1;
      await prisma.tagSubmission.create({
        data: {
          clientRowId: randomUUID(),
          sessionId: session.id,
          tagId: tag.id,
          pass: who.pass,
          submittedById: who.userId,
          isEmpty: false,
          nomorKartu: line.nomorKartu,
          deviceId: who.deviceId,
          clientCreatedAt,
        },
      });
      await prisma.count.create({
        data: {
          clientRowId: randomUUID(),
          sessionId: session.id,
          tagId: tag.id,
          pass: who.pass,
          snapshotItemId: item.id,
          countedById: who.userId,
          qty: new Prisma.Decimal(line.qty),
          qtyNote: line.note,
          kondisi: "baik",
          nomorKartu: line.nomorKartu,
          deviceId: who.deviceId,
          clientCreatedAt: new Date(clientCreatedAt.getTime() + 10),
        },
      });
      console.log(
        `+ ${tag.nomor} p${who.pass} kartu ${line.nomorKartu} ${item.kodeBarang} qty=${line.qty} (${item.namaBarang})`,
      );
    }
  }

  console.log(`session ${session.id}: backfilled ${LINES.length} binloks (${n} submissions, ${n} counts)`);
});
