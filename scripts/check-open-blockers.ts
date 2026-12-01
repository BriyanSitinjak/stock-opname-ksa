import { missingAisleTasks } from "@/lib/aisle-rules";
import { aisleBoard, floorAisleSlots } from "@/lib/aisles";
import { prisma } from "@/lib/db";
import { missingAssignments } from "@/lib/setup";
import { runSessionScript } from "./session";

runSessionScript(async (session) => {
  console.log({ id: session.id, status: session.status });
  const missing = await missingAssignments(session.id);
  console.log("missingAssignments", missing.length);
  for (const row of missing.slice(0, 50)) {
    console.log("-", row);
  }

  const board = await aisleBoard(session.id);
  const openAisles = board.aisles.filter((a) => !a.crossed);
  console.log(
    "open aisles",
    openAisles.map((a) => `${a.gudang}:${a.aisle} p1=${Boolean(a.pass1)} p2=${Boolean(a.pass2)}`),
  );

  const tasks = board.aisles.flatMap((aisle) => {
    const out: { gudang: number; aisle: string; pass: 1 | 2; userId: string }[] = [];
    if (aisle.pass1) out.push({ gudang: aisle.gudang, aisle: aisle.aisle, pass: 1, userId: aisle.pass1 });
    if (aisle.pass2) out.push({ gudang: aisle.gudang, aisle: aisle.aisle, pass: 2, userId: aisle.pass2 });
    return out;
  });
  const crosses = board.aisles
    .filter((a) => a.crossed)
    .map((a) => ({ gudang: a.gudang, aisle: a.aisle, note: a.note }));
  console.log("aisleMissing", missingAisleTasks(floorAisleSlots(), tasks, crosses));

  const snapshot = await prisma.snapshotItem.count({ where: { sessionId: session.id } });
  const tags = await prisma.tag.count({ where: { retiredAt: null } });
  console.log({ snapshot, liveTags: tags, boardReady: board.ready });
});
