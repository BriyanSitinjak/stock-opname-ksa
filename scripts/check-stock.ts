import { prisma } from "@/lib/db";
import { runScript } from "./session";

runScript(async () => {
  const session = await prisma.opnameSession.findFirst({ orderBy: { createdAt: "desc" } });
  const master = await prisma.masterItem.count();
  const snapshot = session
    ? await prisma.snapshotItem.count({ where: { sessionId: session.id } })
    : 0;
  console.log({
    session: session ? { id: session.id, status: session.status, scopeFilter: session.scopeFilter } : null,
    master,
    snapshot,
  });
});
