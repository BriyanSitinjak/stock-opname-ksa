/**
 * Coordinator backfill from paper notes after the trial day.
 * Maps floor names to snapshot items and appends agreeing pass-1/pass-2 counts
 * so they enter v_agreed / selisih sistem. Does not delete prior unknown_items.
 *
 *   npx tsx scripts/backfill-manual-notes.ts
 *   npx tsx scripts/backfill-manual-notes.ts ses-3
 */
import { randomUUID } from "node:crypto";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { runSessionScript } from "./session";

type Line = {
  tagNomor: string;
  kodeBarang: string;
  qty: string;
  note: string;
};

/** Paper notes that match snapshot master under a different label. */
const LINES: Line[] = [
  {
    tagNomor: "V-11-A",
    kodeBarang: "CSRN0101PCA50IVJWIV",
    qty: "168",
    note: "catatan manual: XYA-50IV IVORY 168pcs",
  },
  {
    tagNomor: "V-11-A",
    kodeBarang: "CSRN0101PCXYA50CP",
    qty: "41",
    note: "catatan manual: ACE OLDFIELDS XYA-50CP 41 set",
  },
  {
    tagNomor: "V-11-B",
    kodeBarang: "CSRN0101PCXYA50WT",
    qty: "1",
    note: "catatan manual: XYA-50WT 1",
  },
  {
    tagNomor: "V-16-A",
    kodeBarang: "AOPMRCO01PA",
    qty: "580",
    note: "catatan manual: COVER ONLY ROLL KAPAL ALL PAINT 580 (binlok V-16-A)",
  },
  {
    tagNomor: "V-16-B",
    kodeBarang: "AOPMRCO01PM",
    qty: "708",
    note: "catatan manual: COVER ONLY ROLL KAPAL MOHAIR 708",
  },
];

runSessionScript(async (session) => {
  if (session.status !== "counting" && session.status !== "review") {
    throw new Error(`Session ${session.id} status=${session.status}; need counting or review.`);
  }

  const now = new Date();
  let inserted = 0;

  for (const line of LINES) {
    const tag = await prisma.tag.findFirst({
      where: { nomor: line.tagNomor, retiredAt: null },
      select: { id: true, nomor: true },
    });
    if (!tag) {
      throw new Error(`Tag missing: ${line.tagNomor}`);
    }

    const item = await prisma.snapshotItem.findFirst({
      where: { sessionId: session.id, kodeBarang: line.kodeBarang },
      select: { id: true, kodeBarang: true, namaBarang: true },
    });
    if (!item) {
      throw new Error(`Snapshot item missing: ${line.kodeBarang}`);
    }

    const subs = await prisma.tagSubmission.findMany({
      where: { sessionId: session.id, tagId: tag.id, pass: { in: [1, 2] } },
      orderBy: { clientCreatedAt: "desc" },
      select: {
        pass: true,
        submittedById: true,
        deviceId: true,
        nomorKartu: true,
      },
    });
    const latestByPass = new Map<number, (typeof subs)[number]>();
    for (const row of subs) {
      if (!latestByPass.has(row.pass)) {
        latestByPass.set(row.pass, row);
      }
    }
    for (const pass of [1, 2] as const) {
      if (!latestByPass.has(pass)) {
        throw new Error(`${tag.nomor} missing tag_submission pass ${pass}`);
      }
    }

    for (const pass of [1, 2] as const) {
      const sub = latestByPass.get(pass)!;
      const clientCreatedAt = new Date(now.getTime() + inserted);
      await prisma.count.create({
        data: {
          clientRowId: randomUUID(),
          sessionId: session.id,
          tagId: tag.id,
          pass,
          snapshotItemId: item.id,
          countedById: sub.submittedById,
          qty: new Prisma.Decimal(line.qty),
          qtyNote: line.note,
          kondisi: "baik",
          nomorKartu: sub.nomorKartu,
          deviceId: sub.deviceId,
          clientCreatedAt,
        },
      });
      inserted += 1;
      console.log(
        `+ ${tag.nomor} p${pass} ${item.kodeBarang} qty=${line.qty} (${item.namaBarang}) by ${sub.submittedById}`,
      );
    }
  }

  console.log(`session ${session.id}: inserted ${inserted} count rows`);
  console.log("Skipped (already in unknown_items, no snapshot match):");
  console.log("  X-03-A KH839R BOWL BODY WHITE 1 (tag 74255)");
  console.log("  X-02-A KH832 BOWL BODY IVORY 1 (tag 74253)");
  console.log("  U-08-A PAKU CAP KIWI 1 1/4 2 dus");
  console.log("Skipped conflict V-11-B XYA-50IV qty 50: current agreed count is 139 on RENOVO A-50IV JET WASHER IVORY.");
});
